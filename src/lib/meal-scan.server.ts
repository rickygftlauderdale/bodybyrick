import { z } from "zod";
import { parseFdc, searchMatches, usdaRequest } from "./usda.server";
import { confidentFood } from "./assistant-food.server";
import type { Food } from "./food-diary";
import { pickUnit, scanMessages, type ScanErrorCode, type ScanResult, type ScannedItem } from "./meal-scan";
const GATEWAY = "https://ai.gateway.lovable.dev/v1";
export const PARSE_MODEL = "google/gemini-3.1-flash-lite";
export const TRANSCRIBE_MODEL = "openai/gpt-transcribe";
const HINTS = "A person describing food they ate: eggs, toast, chicken breast, rice, oatmeal, banana, protein shake, salad, steak, ounces, grams, cups, tablespoons, slices.";
export class ScanError extends Error { constructor(public code: ScanErrorCode) { super(scanMessages[code]); } }
function gatewayError(status: number): ScanError { return new ScanError(status === 402 ? "credits" : status === 429 ? "rate" : status === 413 ? "too_large" : status === 400 ? "unsupported" : "ai"); }
const est = z.number().finite().min(0).max(100000).nullable();
export const foodsSchema = z.object({ foods: z.array(z.object({ name: z.string().trim().min(1).max(200), query: z.string().trim().min(1).max(200), amount: z.number().finite().positive().max(100000), unit: z.string().trim().min(1).max(60), calories: est, protein: est, carbs: est, fat: est })).max(12) });
const jsonSchema = { type: "object", additionalProperties: false, required: ["foods"], properties: { foods: { type: "array", items: { type: "object", additionalProperties: false, required: ["name", "query", "amount", "unit", "calories", "protein", "carbs", "fat"], properties: { name: { type: "string" }, query: { type: "string", description: "Short generic USDA search query, e.g. 'egg whole cooked'" }, amount: { type: "number" }, unit: { type: "string", description: "g, oz, cup, slice, large, tbsp, serving…" }, calories: { type: ["number", "null"] }, protein: { type: ["number", "null"] }, carbs: { type: ["number", "null"] }, fat: { type: ["number", "null"] } } } } } };
const SYSTEM = "Extract each distinct food or drink the person ate. Estimate a realistic amount and unit. Give per-item total calorie/protein/carbs/fat estimates for that amount, or null if unknown. Do not invent foods that are not mentioned or visible. Return an empty list if there is no food.";
export async function transcribe(audio: Uint8Array, mime: string, key: string, fetcher: typeof fetch = fetch): Promise<string> {
  const form = new FormData();
  const ext = mime.includes("webm") ? "webm" : mime.includes("wav") ? "wav" : mime.includes("mpeg") || mime.includes("mp3") ? "mp3" : mime.includes("ogg") ? "ogg" : "m4a";
  form.append("file", new Blob([audio as BlobPart], { type: mime.split(";")[0] ?? mime }), `meal.${ext}`);
  form.append("model", TRANSCRIBE_MODEL); form.append("language", "en"); form.append("prompt", HINTS); form.append("stream", "true");
  const res = await fetcher(`${GATEWAY}/audio/transcriptions`, { method: "POST", headers: { Authorization: `Bearer ${key}`, "X-Lovable-AIG-SDK": "fetch" }, body: form });
  if (!res.ok || !res.body) { console.error("transcription failed", res.status); throw gatewayError(res.status); }
  const text = await res.text();
  let done = "", deltas = "";
  for (const line of text.split("\n")) {
    if (!line.startsWith("data:")) continue; const raw = line.slice(5).trim(); if (!raw || raw === "[DONE]") continue;
    try { const e = JSON.parse(raw); if (e.type === "transcript.text.done") done = e.text ?? ""; else if (e.type === "transcript.text.delta") deltas += e.delta ?? ""; else if (typeof e.text === "string") done = e.text; } catch { /* partial frame */ }
  }
  return (done || deltas).trim();
}
export async function extractFoods(input: { transcript: string } | { image: string; mime: string }, key: string, fetcher: typeof fetch = fetch) {
  const content = "transcript" in input ? `What I ate: ${input.transcript}` : [{ type: "text", text: "Identify the foods visible in this meal photo and estimate portions." }, { type: "image_url", image_url: { url: `data:${input.mime};base64,${input.image}` } }];
  const res = await fetcher(`${GATEWAY}/chat/completions`, { method: "POST", headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", "X-Lovable-AIG-SDK": "fetch" }, body: JSON.stringify({ model: PARSE_MODEL, messages: [{ role: "system", content: SYSTEM }, { role: "user", content }], response_format: { type: "json_schema", json_schema: { name: "meal_foods", strict: true, schema: jsonSchema } } }) });
  if (!res.ok) { console.error("meal parse failed", res.status); throw gatewayError(res.status); }
  const body = await res.json() as { choices?: { message?: { content?: string } }[] };
  try { return foodsSchema.parse(JSON.parse(body.choices?.[0]?.message?.content ?? "")).foods; } catch { throw new ScanError("ai"); }
}
export async function matchItems(foods: z.infer<typeof foodsSchema>["foods"], usdaKey: string | undefined, provider: typeof usdaRequest = usdaRequest): Promise<ScannedItem[]> {
  return Promise.all(foods.map(async f => {
    const estimate = [f.calories, f.protein, f.carbs, f.fat].every(v => v === null) ? null : { calories: f.calories, protein: f.protein, carbs: f.carbs, fat: f.fat };
    const base = { name: f.name, query: f.query, amount: f.amount, unit: f.unit, estimate };
    const search = await provider(usdaKey, "foods/search", { query: f.query, pageSize: 20 });
    if ("error" in search) return { ...base, food: null, candidates: [] };
    const candidates = searchMatches(search.data);
    const hit = confidentFood(f.query, candidates) ?? confidentFood(f.name, candidates);
    if (hit) {
      const detail = await provider(usdaKey, `food/${hit.id}`);
      if (!("error" in detail)) { const food: Food = parseFdc(detail.data); const p = pickUnit(food, f.amount, f.unit); return { ...base, ...p, food, candidates: [] }; }
    }
    return { ...base, food: null, candidates: candidates.slice(0, 5) };
  }));
}
export type ScanDeps = { canRead: () => Promise<boolean>; consume: () => Promise<boolean>; aiKey?: string | undefined; usdaKey?: string | undefined; fetcher?: typeof fetch; usda?: typeof usdaRequest };
export async function runMealScan(input: { kind: "voice" | "photo"; mime: string; bytes: Uint8Array; base64: string }, deps: ScanDeps): Promise<ScanResult> {
  try {
    if (!(await deps.canRead())) throw new ScanError("access");
    if (!(await deps.consume())) throw new ScanError("cap");
    if (!deps.aiKey) throw new ScanError("ai");
    let transcript: string | null = null;
    if (input.kind === "voice") { transcript = await transcribe(input.bytes, input.mime, deps.aiKey, deps.fetcher); if (!transcript) throw new ScanError("nothing"); }
    const foods = await extractFoods(transcript !== null ? { transcript } : { image: input.base64, mime: input.mime }, deps.aiKey, deps.fetcher);
    if (!foods.length) return { ok: false, code: "nothing", message: scanMessages.nothing, ...(transcript ? { transcript } : {}) } as ScanResult;
    return { ok: true, transcript, items: await matchItems(foods, deps.usdaKey, deps.usda) };
  } catch (e) {
    const code = e instanceof ScanError ? e.code : "ai"; if (!(e instanceof ScanError)) console.error("meal scan failed");
    return { ok: false, code, message: scanMessages[code] };
  }
}

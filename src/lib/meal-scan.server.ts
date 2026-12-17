import { z } from "zod";
import { parseFdc, searchMatches, usdaRequest } from "./usda.server";
import { clarifyFor, pickBest, pickBranded, productWords, stapleFor } from "./meal-scan-match";
import type { Food } from "./food-diary";
import { pickUnit, scanMessages, type Clarify, type ScanErrorCode, type ScanResult, type ScannedItem } from "./meal-scan";
const GATEWAY = "https://ai.gateway.lovable.dev/v1";
export const PARSE_MODEL = "google/gemini-3.1-flash-lite";
export const TRANSCRIBE_MODEL = "openai/gpt-transcribe";
const HINTS = "A person describing food they ate: eggs, toast, chicken breast, rice, oatmeal, banana, protein shake, salad, steak, ounces, grams, cups, tablespoons, slices.";
export class ScanError extends Error { constructor(public code: ScanErrorCode) { super(scanMessages[code]); } }
function gatewayError(status: number): ScanError { return new ScanError(status === 402 ? "credits" : status === 429 ? "rate" : status === 413 ? "too_large" : status === 400 ? "unsupported" : "ai"); }
const est = z.number().finite().min(0).max(100000).nullable();
export const foodsSchema = z.object({ foods: z.array(z.object({ name: z.string().trim().min(1).max(200), query: z.string().trim().min(1).max(200), amount: z.number().finite().positive().max(100000), unit: z.string().trim().min(1).max(60), brand: z.string().trim().max(200).nullable().default(null), packaged: z.boolean().default(false), package_text: z.string().trim().max(100).nullable().default(null), calories: est, protein: est, carbs: est, fat: est })).max(12) });
const jsonSchema = { type: "object", additionalProperties: false, required: ["foods"], properties: { foods: { type: "array", items: { type: "object", additionalProperties: false, required: ["name", "query", "amount", "unit", "brand", "packaged", "package_text", "calories", "protein", "carbs", "fat"], properties: { name: { type: "string", description: "Short food name exactly as said or clearly visible, e.g. 'chicken' or 'chicken breast'. Never add a cut, cooking method or preparation that was not stated or visible." }, query: { type: "string", description: "Short generic USDA search query using only what was said or visible, e.g. 'chicken', 'chicken breast', 'white rice', 'broccoli'. No invented cut or cooking method." }, amount: { type: "number" }, unit: { type: "string", description: "g, oz, cup, slice, large, tbsp, serving…" }, brand: { type: ["string", "null"], description: "Brand printed on the package, e.g. 'Lean Body' or 'Mush'; null if not a packaged product or not readable/said." }, packaged: { type: "boolean", description: "True only for a branded/packaged retail product: bottle, cup, bar, bag, box, can, pouch." }, package_text: { type: ["string", "null"], description: "Size printed on the package, e.g. '17 fl oz' or '5 oz'; null if not visible/said." }, calories: { type: ["number", "null"] }, protein: { type: ["number", "null"] }, carbs: { type: ["number", "null"] }, fat: { type: ["number", "null"] } } } } } };
const SYSTEM = "Extract each distinct food or drink the person ate. Estimate a realistic amount and unit. Give per-item total calorie/protein/carbs/fat estimates for that amount, or null if unknown. Do not invent foods that are not mentioned or visible. Return an empty list if there is no food. Never assume a cut, type, cooking method or preparation that was not said or clearly visible: if the person said only \"chicken\", name and query are both \"chicken\" (not \"chicken breast\"); keep \"chicken breast\" as \"chicken breast\". Do not add fried, grilled, skinless, breaded, etc. unless stated or visible. Keep queries short and generic. Packaged/branded retail products (bottle, cup, bar, bag, box, can, pouch): set packaged true, read brand and product name from the label (or as spoken), set query to '<brand> <product name> <flavor>' using only what is printed or said, set amount 1 and unit 'serving' (one package) unless the speaker explicitly gives grams or ounces, and copy any printed size to package_text. For non-packaged foods set packaged false, brand null and package_text null.";
export async function transcribe(audio: Uint8Array, mime: string, key: string, fetcher: typeof fetch = fetch, hints: string = HINTS): Promise<string> {
  const form = new FormData();
  const ext = mime.includes("webm") ? "webm" : mime.includes("wav") ? "wav" : mime.includes("mpeg") || mime.includes("mp3") ? "mp3" : mime.includes("ogg") ? "ogg" : "m4a";
  form.append("file", new Blob([audio as BlobPart], { type: mime.split(";")[0] ?? mime }), `meal.${ext}`);
  form.append("model", TRANSCRIBE_MODEL); form.append("language", "en"); form.append("prompt", hints); form.append("stream", "true");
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
type Provider = typeof usdaRequest;
type Food0 = z.infer<typeof foodsSchema>["foods"][number];
async function resolvePackaged(f: Food0, explicit: boolean, usdaKey: string | undefined, provider: Provider, exact = false): Promise<{ food: Food; amount: number; unit: string } | "none" | "error"> {
  const search = async (query: string) => { const r = await provider(usdaKey, "foods/search", { query, dataType: ["Branded"], pageSize: 25 }); return "error" in r ? null : pickBranded(f.brand, f.query, searchMatches(r.data), f.package_text, exact); };
  let pick = await search(f.query);
  const fallback = productWords(f.brand, f.query);
  if (!pick && fallback && fallback !== f.query.toLowerCase()) pick = await search(fallback);
  if (!pick) return "none";
  const detail = await provider(usdaKey, `food/${pick.id}`);
  if ("error" in detail) return "error";
  const food: Food = parseFdc(detail.data);
  return { food, ...pickUnit(food, f.amount, f.unit, { packaged: true, explicit }) };
}
async function resolve(query: string, amount: number, unit: string, usdaKey: string | undefined, provider: Provider, exact = false): Promise<{ food: Food; amount: number; unit: string } | "none" | "error"> {
  const search = await provider(usdaKey, "foods/search", { query, pageSize: 20 });
  if ("error" in search) return "error";
  let candidates = searchMatches(search.data);
  let { pick, preferred } = pickBest(query, candidates, { exact });
  const staple = stapleFor(query);
  if (staple && !preferred && staple.followUp !== query) {
    const more = await provider(usdaKey, "foods/search", { query: staple.followUp, pageSize: 20 });
    if (!("error" in more)) { const seen = new Set(candidates.map(c => c.id)); candidates = [...candidates, ...searchMatches(more.data).filter(c => !seen.has(c.id))]; ({ pick } = pickBest(query, candidates, { exact })); }
  }
  if (!pick) return "none";
  const detail = await provider(usdaKey, `food/${pick.id}`);
  if ("error" in detail) return "error";
  const food: Food = parseFdc(detail.data);
  return { food, ...pickUnit(food, amount, unit) };
}
export async function matchItems(foods: z.input<typeof foodsSchema>["foods"], usdaKey: string | undefined, provider: Provider = usdaRequest, opts: { voice?: boolean; exact?: boolean } = {}): Promise<ScannedItem[]> {
  const exact = !!opts.exact;
  return Promise.all(foods.map(async (raw): Promise<ScannedItem> => {
    const f: Food0 = { ...raw, brand: raw.brand ?? null, packaged: raw.packaged ?? false, package_text: raw.package_text ?? null };
    const estimate = [f.calories, f.protein, f.carbs, f.fat].every(v => v === null) ? null : { calories: f.calories, protein: f.protein, carbs: f.carbs, fat: f.fat };
    const base = { name: f.name, query: f.query, amount: f.amount, unit: f.unit, estimate, ...(f.packaged ? { brand: f.brand, packaged: true } : {}) };
    if (f.packaged) {
      const r = await resolvePackaged(f, !!opts.voice, usdaKey, provider, exact);
      return typeof r === "object" ? { ...base, amount: r.amount, unit: r.unit, food: r.food, candidates: [] } : { ...base, food: null, candidates: [] };
    }
    const spec = clarifyFor(f.name, f.query);
    if (spec) {
      const options: Clarify["options"] = [];
      for (const o of spec.options.slice(0, 3)) { const r = await resolve(o.query, f.amount, f.unit, usdaKey, provider, exact); if (typeof r === "object") options.push({ label: o.label, name: o.name, ...r }); }
      if (options.length) return { ...base, food: null, candidates: [], clarify: { prompt: spec.prompt, options } };
    }
    let r = await resolve(f.query, f.amount, f.unit, usdaKey, provider, exact);
    if (r === "none" && f.name !== f.query) r = await resolve(f.name, f.amount, f.unit, usdaKey, provider, exact);
    if (typeof r === "object") return { ...base, amount: r.amount, unit: r.unit, food: r.food, candidates: [] };
    return { ...base, food: null, candidates: [] };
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
    return { ok: true, transcript, items: await matchItems(foods, deps.usdaKey, deps.usda, { voice: input.kind === "voice" }) };
  } catch (e) {
    const code = e instanceof ScanError ? e.code : "ai"; if (!(e instanceof ScanError)) console.error("meal scan failed");
    return { ok: false, code, message: scanMessages[code] };
  }
}

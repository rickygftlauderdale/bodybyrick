// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("@tanstack/react-start", () => ({ createServerFn: () => ({ middleware() { return this; }, inputValidator(schema: { parse: (v: unknown) => unknown }) { return { handler: (fn: (args: unknown) => unknown) => (args: { data: unknown; context: unknown }) => fn({ ...args, data: schema.parse(args.data) }) }; }, handler: (fn: unknown) => fn }) }));
vi.mock("@tanstack/react-start/server", () => ({ setResponseHeader: vi.fn() }));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
import { runCoachSpeech, runCoachVoice, spokenText } from "@/lib/coach-voice.server";
import { VOICE_NOTE_RULE, coachToolNames, runCoachChat, runCoachTool, type CoachCtx, type Generate } from "@/lib/coach-chat.server";
import { transcribeCoachVoice } from "@/lib/coach-chat.functions";
import { MAX_SPOKEN_CHARS, defaultProfile, voiceMessages, type CoachCard } from "@/lib/coach-chat";
import { MAX_AUDIO_BYTES } from "@/lib/meal-scan";
import { TRANSCRIBE_MODEL } from "@/lib/meal-scan.server";

const me = "00000000-0000-0000-0000-000000000002", other = "00000000-0000-0000-0000-000000000003";
type Row = Record<string, unknown>;
/** Records every table and routine the code touches, so a test can prove nothing was written. */
function db(gate: unknown, messages: Row[] = []) {
  const writes: string[] = [], tables: string[] = [];
  const from = (table: string) => {
    tables.push(table);
    const filters: [string, unknown][] = [];
    const q: Record<string, unknown> = {
      select: () => q, order: () => q, limit: () => q, is: () => q,
      eq: (c: string, v: unknown) => { filters.push([c, v]); return q; },
      insert: (v: Row) => { writes.push(`insert ${table}`); return { ...q, single: async () => ({ data: { id: crypto.randomUUID(), created_at: "", tool_calls: null, ...v }, error: null }) }; },
      update: () => { writes.push(`update ${table}`); return q; }, upsert: () => { writes.push(`upsert ${table}`); return q; }, delete: () => { writes.push(`delete ${table}`); return q; },
      maybeSingle: async () => ({ data: (table === "coach_messages" ? messages : []).find(r => filters.every(([c, v]) => r[c] === v)) ?? null, error: null }),
      single: async () => ({ data: { id: "t1" }, error: null }),
      then: (ok: (v: unknown) => unknown) => Promise.resolve({ data: [], error: null }).then(ok),
    };
    return q;
  };
  const storage = { from: vi.fn(() => { throw new Error("storage must not be used"); }) };
  const rpc = vi.fn(async (name: string) => name.startsWith("consume_coach_") ? { data: gate, error: null } : { data: null, error: {} });
  return { from, rpc, storage, writes, tables };
}
const allowed = { allowed: true, used: 3, limit: 40 };
const heard = (text: string) => vi.fn(async (..._a: unknown[]) => new Response(`data: {"type":"transcript.text.done","text":"${text}"}\n\n`));
const clip = { mime: "audio/mp4", bytes: new Uint8Array([1, 2, 3, 4]) };

describe("coach voice notes", () => {
  it("turns a clip into text with the meal scan's transcription model and stores no audio", async () => {
    const d = db(allowed), fetcher = heard("two eggs and toast for breakfast");
    const r = await runCoachVoice(clip, { db: d, aiKey: "k", fetcher: fetcher as never });
    expect(r).toEqual({ ok: true, transcript: "two eggs and toast for breakfast", voice: { used: 3, limit: 40 } });
    // The only database call is the usage counter: no table, no file storage, and no audio in the reply.
    expect(d.rpc.mock.calls).toEqual([["consume_coach_voice_note"]]);
    expect(d.tables).toEqual([]); expect(d.writes).toEqual([]); expect(d.storage.from).not.toHaveBeenCalled();
    expect(JSON.stringify(r)).not.toMatch(/audio|AQIDBA/);
    expect(fetcher).toHaveBeenCalledTimes(1);
    const [url, init] = fetcher.mock.calls[0] as unknown as [string, { body: FormData }];
    expect(url).toMatch(/\/audio\/transcriptions$/);
    expect(init.body.get("model")).toBe(TRANSCRIBE_MODEL);
  });
  it("refuses over the daily voice cap before any AI call", async () => {
    const fetcher = heard("x");
    const r = await runCoachVoice(clip, { db: db({ allowed: false, reason: "cap", used: 40, limit: 40 }), aiKey: "k", fetcher: fetcher as never });
    expect(r).toMatchObject({ ok: false, code: "cap", voice: { used: 40, limit: 40 } });
    expect(r.ok === false && r.message).toContain("40 voice notes");
    expect(fetcher).not.toHaveBeenCalled();
  });
  it("refuses members without an active plan or trial before any AI call", async () => {
    const fetcher = heard("x");
    expect(await runCoachVoice(clip, { db: db({ allowed: false, reason: "access", used: 0, limit: 40 }), aiKey: "k", fetcher: fetcher as never })).toMatchObject({ ok: false, code: "access", voice: null });
    expect(fetcher).not.toHaveBeenCalled();
  });
  it.each([[402, "credits"], [429, "rate"], [413, "too_large"], [400, "unsupported"], [500, "ai"]] as const)("a transcription failure (%s) shows a friendly message, never the raw error", async (status, code) => {
    const d = db(allowed);
    const r = await runCoachVoice(clip, { db: d, aiKey: "k", fetcher: vi.fn(async () => new Response("upstream exploded: secret-detail", { status })) as never });
    expect(r).toEqual({ ok: false, code, message: voiceMessages(40)[code], voice: { used: 3, limit: 40 } });
    expect(r.ok === false && r.message).not.toMatch(/upstream|secret|\d{3}/);
    expect(r.ok === false && r.message).toMatch(/type your message/i);
    expect(d.writes).toEqual([]);
  });
  it("a network failure or a silent clip also gets a friendly message", async () => {
    expect(await runCoachVoice(clip, { db: db(allowed), aiKey: "k", fetcher: vi.fn(async () => { throw new TypeError("fetch failed"); }) as never })).toMatchObject({ ok: false, code: "ai", message: voiceMessages(40).ai });
    expect(await runCoachVoice(clip, { db: db(allowed), aiKey: "k", fetcher: heard("") as never })).toMatchObject({ ok: false, code: "nothing" });
    expect(await runCoachVoice(clip, { db: db(allowed), fetcher: heard("x") as never })).toMatchObject({ ok: false, code: "ai" });
  });
});

describe("transcribeCoachVoice handler", () => {
  const invoke = transcribeCoachVoice as unknown as (a: { data: unknown; context: unknown }) => Promise<{ ok: boolean; code?: string }>;
  const d = db(allowed);
  beforeEach(() => { d.rpc.mockClear(); });
  it("rejects unsupported, empty and oversized clips without counting a voice note", async () => {
    const context = { userId: me, supabase: d };
    expect(await invoke({ data: { mime: "image/png", data: "AQID" }, context })).toMatchObject({ ok: false, code: "unsupported" });
    expect(await invoke({ data: { mime: "audio/mp4", data: "" }, context })).toMatchObject({ ok: false, code: "nothing" });
    await expect(Promise.resolve().then(() => invoke({ data: { mime: "audio/webm", data: "A".repeat(Math.ceil(MAX_AUDIO_BYTES * 4 / 3) + 100) }, context }))).rejects.toThrow();
    expect(d.rpc).not.toHaveBeenCalled(); expect(d.writes).toEqual([]);
  });
});

describe("dictated food uses the meal scan parser", () => {
  const usda = vi.fn(async (_k: unknown, path: string) => path === "foods/search"
    ? { data: { foods: [{ fdcId: 9, description: "Egg whole cooked", dataType: "Foundation" }] } }
    : { data: { fdcId: 9, description: "Egg, whole, cooked", dataType: "Foundation", foodNutrients: [{ nutrient: { id: 1008, unitName: "kcal" }, amount: 155 }, { nutrient: { id: 1003, unitName: "g" }, amount: 13 }, { nutrient: { id: 1005, unitName: "g" }, amount: 1.1 }, { nutrient: { id: 1004, unitName: "g" }, amount: 11 }], foodPortions: [{ gramWeight: 50, portionDescription: "1 large", modifier: "large", amount: 1 }] } });
  const parser = (foods: unknown[]) => vi.fn(async (..._a: unknown[]) => Response.json({ choices: [{ message: { content: JSON.stringify({ foods }) } }] }));
  const ctx = (fetcher: unknown): CoachCtx => ({ db: db(allowed), userId: me, now: new Date("2026-12-17T18:00:00Z"), profile: defaultProfile(), unit: "lb", cards: [], usdaKey: "k", usda: usda as never, aiKey: "k", fetcher: fetcher as never });
  it("proposes a confirm card with calories, protein, total carbs and fat, and saves nothing", async () => {
    const fetcher = parser([{ name: "eggs", query: "egg whole cooked", amount: 2, unit: "large", brand: null, packaged: false, package_text: null, calories: 999, protein: 99, carbs: 99, fat: 99 }]);
    const c = ctx(fetcher);
    const out = await runCoachTool(c, "log_voice_meal", { description: "I had two large eggs", meal: "breakfast", date: null, user_id: other }) as { status: string; items: Record<string, unknown>[] };
    expect(JSON.parse((fetcher.mock.calls[0] as unknown as [string, { body: string }])[1].body).model).toBe("google/gemini-3.1-flash-lite");
    expect(out.status).toBe("awaiting_member_confirmation");
    // Numbers come from the food database (2 large eggs = 100 g), not from the parser's own guess.
    expect(out.items[0]).toMatchObject({ calories: 155, protein_g: 13, total_carbs_g: 1.1, fat_g: 11 });
    const card = c.cards[0] as Extract<CoachCard, { kind: "food_log" }>;
    expect(card).toMatchObject({ kind: "food_log", status: "pending", meal: "breakfast", date: "2026-12-17" });
    expect(card.rows[0]).toMatchObject({ calories: 155, protein: 13, carbs: 1.1, fat: 11, memberEstimate: false });
    expect((c.db as ReturnType<typeof db>).writes).toEqual([]);
  });
  it("asks instead of guessing when the description has no food or can't be read", async () => {
    expect(await runCoachTool(ctx(parser([])), "log_voice_meal", { description: "felt great today", meal: "lunch", date: null })).toMatchObject({ status: "nothing_prepared" });
    const failed = ctx(vi.fn(async () => new Response("x", { status: 500 })));
    expect(await runCoachTool(failed, "log_voice_meal", { description: "two eggs", meal: "lunch", date: null })).toHaveProperty("error");
    expect(failed.cards).toEqual([]);
  });
  it("is offered to the coach only for dictated messages; typed chat keeps its original tools", async () => {
    const generate = vi.fn<Generate>(async () => ({ text: "ok", inputTokens: 1, outputTokens: 1 }));
    const chat = (voice: boolean) => runCoachChat({ db: db({ allowed: true, used: 1, limit: 60 }), userId: me, now: new Date("2026-12-17T18:00:00Z"), generate }, "two eggs", { voice });
    expect(coachToolNames).toHaveLength(10); expect(coachToolNames).not.toContain("log_voice_meal");
    await chat(false);
    expect(generate.mock.calls[0]![0].tools).toEqual(coachToolNames); expect(generate.mock.calls[0]![0].system).not.toContain(VOICE_NOTE_RULE);
    await chat(true);
    expect(generate.mock.calls[1]![0].tools).toEqual([...coachToolNames, "log_voice_meal"]); expect(generate.mock.calls[1]![0].system).toContain(VOICE_NOTE_RULE);
  });
});

describe("read replies aloud", () => {
  const reply = { id: "10000000-0000-0000-0000-000000000009", user_id: me, role: "assistant", content: "Nice work. You have **40 g** of protein left today." };
  const speak = vi.fn(async (_t: string) => ({ bytes: new Uint8Array([82, 73, 70, 70]), mime: "audio/wav" }));
  beforeEach(() => { speak.mockClear(); });
  it("speaks only the member's own saved coach reply and stores nothing", async () => {
    const d = db({ allowed: true, used: 1, limit: 60 }, [reply]);
    expect(await runCoachSpeech({ messageId: reply.id }, { db: d, userId: me, speak })).toEqual({ ok: true, mime: "audio/wav", audio: "UklGRg==" });
    expect(speak).toHaveBeenCalledWith("Nice work. You have 40 g of protein left today.");
    expect(d.writes).toEqual([]); expect(d.storage.from).not.toHaveBeenCalled();
  });
  it("refuses another member's reply, the member's own messages and the daily cap without generating audio", async () => {
    const d = db({ allowed: true, used: 1, limit: 60 }, [reply, { ...reply, id: "u1", role: "user" }]);
    expect(await runCoachSpeech({ messageId: reply.id }, { db: d, userId: other, speak })).toMatchObject({ ok: false });
    expect(await runCoachSpeech({ messageId: "u1" }, { db: d, userId: me, speak })).toMatchObject({ ok: false });
    expect(d.rpc).not.toHaveBeenCalled();
    const capped = await runCoachSpeech({ messageId: reply.id }, { db: db({ allowed: false, reason: "cap", used: 60, limit: 60 }, [reply]), userId: me, speak });
    expect(capped).toMatchObject({ ok: false }); expect(capped.ok === false && capped.message).toContain("60 read-aloud replies");
    expect(speak).not.toHaveBeenCalled();
  });
  it("a speech failure shows a friendly message and long replies are cut at a sentence", async () => {
    const r = await runCoachSpeech({ messageId: reply.id }, { db: db({ allowed: true, used: 1, limit: 60 }, [reply]), userId: me, speak: async () => { throw new Error("boom"); } });
    expect(r).toEqual({ ok: false, message: "That reply couldn't be read aloud just now. It is still shown as text." });
    const long = spokenText(`${"This is a sentence. ".repeat(60)}`);
    expect(long.length).toBeLessThanOrEqual(MAX_SPOKEN_CHARS); expect(long.endsWith(".")).toBe(true);
  });
});

// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { COACH_CHAT_MODEL, buildCoachPrompt, coachPortion, confirmCoachCard, runCoachChat, runCoachTool, type CoachCtx, type Generate } from "@/lib/coach-chat.server";
import { HISTORY_MESSAGES, coachDay, daySummary, defaultProfile, effectiveTargets, macrosForModel, type CoachCard } from "@/lib/coach-chat";
import type { Food } from "@/lib/food-diary";

const me = "00000000-0000-0000-0000-000000000002", other = "00000000-0000-0000-0000-000000000003";
type Row = Record<string, any>;
/** Tiny in-memory stand-in for the member's database client. */
function fakeDb(tables: Record<string, Row[]>, rpcs: Record<string, (args: any) => unknown> = {}) {
  const from = (table: string) => {
    const s = { op: "select", filters: [] as [string, string, any][], values: undefined as any, limit: Infinity };
    const rows = () => (tables[table] ??= []);
    const match = (r: Row) => s.filters.every(([k, c, v]) => k === "eq" ? r[c] === v : k === "is" ? (r[c] ?? null) === v : k === "gte" ? r[c] >= v : k === "lte" ? r[c] <= v
      : (JSON.parse(v) as Row[]).every(w => (r[c] as Row[] ?? []).some(x => Object.entries(w).every(([a, b]) => x[a] === b))));
    const run = (): Row[] => {
      if (s.op === "insert") { const added = ([] as Row[]).concat(s.values).map(v => ({ id: crypto.randomUUID(), created_at: new Date().toISOString(), ...v })); rows().push(...added); return added; }
      if (s.op === "upsert") { const hit = rows().find(r => r["user_id"] === s.values.user_id); if (hit) Object.assign(hit, s.values); else rows().push({ ...s.values }); return [s.values]; }
      const hits = rows().filter(match);
      if (s.op === "update") hits.forEach(r => Object.assign(r, s.values));
      if (s.op === "delete") tables[table] = rows().filter(r => !hits.includes(r));
      return hits.slice(0, s.limit);
    };
    const q: any = {
      select: () => q, order: () => q, limit: (n: number) => { s.limit = n; return q; },
      insert: (v: any) => { s.op = "insert"; s.values = v; return q; }, upsert: (v: any) => { s.op = "upsert"; s.values = v; return q; },
      update: (v: any) => { s.op = "update"; s.values = v; return q; }, delete: () => { s.op = "delete"; return q; },
      eq: (c: string, v: any) => { s.filters.push(["eq", c, v]); return q; }, is: (c: string, v: any) => { s.filters.push(["is", c, v]); return q; },
      gte: (c: string, v: any) => { s.filters.push(["gte", c, v]); return q; }, lte: (c: string, v: any) => { s.filters.push(["lte", c, v]); return q; },
      contains: (c: string, v: any) => { s.filters.push(["contains", c, v]); return q; },
      maybeSingle: async () => ({ data: run()[0] ?? null, error: null }),
      single: async () => { const r = run()[0]; return { data: r ?? null, error: r ? null : {} }; },
      then: (ok: (v: unknown) => unknown, bad: (e: unknown) => unknown) => Promise.resolve().then(() => ({ data: run(), error: null })).then(ok, bad),
    };
    return q;
  };
  return { from, tables, rpc: vi.fn(async (name: string, args: any) => rpcs[name] ? { data: await rpcs[name](args), error: null } : { data: null, error: {} }) };
}
const oats: Food = { id: 11, name: "Oatmeal", brand: "", source: "SR Legacy", basis: "100g", values: { calories: 70, protein: 2.5, carbs: 12, fat: 1.5 }, portions: [], servingGrams: null };
const entry = (client_id: string, id: string, carbs: number) => ({ id, client_id, diary_date: "2026-12-17", meal: "lunch", food: { ...oats, name: `Food ${id}` }, amount: 100, unit: "g", portion_quantity: 100, portion_unit: "g", portion_grams: 100, calories: 200, protein: 10, carbs, fat: 5 });
const noUsda = vi.fn(async () => ({ data: { foods: [] } }));
function setup(tables: Record<string, Row[]> = {}, rpcs: Record<string, (args: any) => unknown> = {}) {
  const db = fakeDb(tables, rpcs);
  const ctx: CoachCtx = { db, userId: me, now: new Date("2026-12-17T18:00:00Z"), profile: defaultProfile(), unit: "lb", cards: [], usdaKey: "k", usda: noUsda as never };
  return { db, ctx };
}
const customItem = { name: "Protein bar", brand: null, amount: 2, unit: "bar", barcode: null, calories: 200, protein: 20, carbs: 22, fat: 7, member_estimate: false };

describe("coach chat settings", () => {
  it("uses the member chat model, kept in one constant", () => { expect(COACH_CHAT_MODEL).toBe("openai/gpt-6-luna"); expect(COACH_CHAT_MODEL).not.toContain("astra"); });
  it("applies the day cutoff: food after midnight can count toward the previous day", () => {
    const lateNight = new Date("2026-12-18T06:30:00Z"); // 1:30 am in New York
    expect(coachDay(lateNight, "America/New_York", 0)).toBe("2026-12-18");
    expect(coachDay(lateNight, "America/New_York", 4)).toBe("2026-12-17");
    expect(coachDay(new Date("2026-12-18T09:30:00Z"), "America/New_York", 4)).toBe("2026-12-18"); // 4:30 am
    expect(coachDay(lateNight, "America/Los_Angeles", 0)).toBe("2026-12-17");
    expect(coachDay(lateNight, "Not/AZone", 0)).toBe("2026-12-18");
  });
  it("a member's own targets win over the coach's, and unset stays unset", () => {
    expect(effectiveTargets({ ...defaultProfile(), protein_target: 180 }, { calories: 2200, protein: 150, carbs: null, fat: 70 })).toEqual({ calories: 2200, protein: 180, carbs: null, fat: 70 });
  });
});

describe("totals use total carbs", () => {
  it("remaining is target minus eaten, on total carbs", () => {
    const s = daySummary("2026-12-17", [{ calories: 500, protein: 30, carbs: 60, fat: 10 }, { calories: 300, protein: 20, carbs: 45.5, fat: 5 }], { calories: 2200, protein: 150, carbs: 220, fat: null });
    expect(s.totals.carbs).toBe(105.5); expect(s.remaining).toEqual({ calories: 1400, protein: 100, carbs: 114.5, fat: null });
    expect(macrosForModel(s.totals)).toEqual({ calories: 800, protein_g: 50, total_carbs_g: 105.5, fat_g: 15 });
  });
  it("get_day_summary reports total carbs and never a net-carb figure", async () => {
    const { ctx } = setup({ food_diary_entries: [entry(me, "a", 40), entry(me, "b", 25), entry(other, "c", 999)], food_diary_targets: [{ client_id: me, calories: 2200, protein: 150, carbs: 220, fat: 70 }] });
    const out = await runCoachTool(ctx, "get_day_summary", { date: "2026-12-17" }) as Row;
    expect(out["eaten"].total_carbs_g).toBe(65); expect(out["remaining"].total_carbs_g).toBe(155);
    expect(out["entries"]).toHaveLength(2);
    expect(JSON.stringify(out)).not.toMatch(/net/i);
  });
  it("the system prompt carries the safety rules and today's total carbs", () => {
    const prompt = buildCoachPrompt({ name: "Viktor", profile: { ...defaultProfile(), day_cutoff_hour: 3 }, unit: "lb", memories: [{ id: "m1", category: "injury", content: "left knee", source: "member" }], summary: daySummary("2026-12-17", [{ calories: 500, protein: 30, carbs: 60, fat: 10 }], { calories: 2200, protein: 150, carbs: 220, fat: 70 }), now: new Date("2026-12-17T18:00:00Z") });
    expect(prompt).toContain('"total_carbs_g":60'); expect(prompt).toMatch(/TOTAL carbohydrates/); expect(prompt).toMatch(/Never calculate, report or mention net carbs/);
    expect(prompt).toContain("988"); expect(prompt).toMatch(/Confirm before deleting/); expect(prompt).toMatch(/Never invent calories or macros/); expect(prompt).toMatch(/not .*medical advice|medical advice/);
    expect(prompt).toContain("day ends at 3:00"); expect(prompt).toContain("m1 · injury · left knee");
  });
});

describe("tools always act for the signed-in member", () => {
  it("remember ignores a user_id from the model and logs the write", async () => {
    const { db, ctx } = setup();
    const out = await runCoachTool(ctx, "remember", { user_id: other, client_id: other, category: "food_rule", content: "No dairy", source: "member" }) as Row;
    expect(out["status"]).toBe("saved");
    expect(db.tables["coach_memories"]).toMatchObject([{ user_id: me, content: "No dairy" }]);
    expect(db.tables["coach_action_log"]).toMatchObject([{ user_id: me, tool: "remember" }]);
    expect(JSON.stringify(db.tables)).not.toContain(other);
  });
  it("log_food shows a confirm card first, then saves only to the member's own diary", async () => {
    const { db, ctx } = setup({ coach_messages: [] });
    const out = await runCoachTool(ctx, "log_food", { user_id: other, client_id: other, items: [{ ...customItem, client_id: other }], meal: "snacks", date: "2026-12-17" }) as Row;
    expect(out["status"]).toBe("awaiting_member_confirmation");
    expect(db.tables["food_diary_entries"] ?? []).toHaveLength(0); // nothing saved before Confirm
    const card = ctx.cards[0] as Extract<CoachCard, { kind: "food_log" }>;
    expect(card.rows[0]).toMatchObject({ calories: 400, carbs: 44, amount: 2, unit: "serving" });
    db.tables["coach_messages"] = [{ id: "msg", user_id: me, tool_calls: ctx.cards }];
    const base = { db, userId: me, now: ctx.now };
    const done = await confirmCoachCard(base, { messageId: "msg", cardId: card.id, accept: true });
    expect(done.cards[0]?.status).toBe("confirmed");
    expect(db.tables["food_diary_entries"]).toMatchObject([{ client_id: me, diary_date: "2026-12-17", meal: "snacks", calories: 400, carbs: 44 }]);
    // A second tap does not log it twice.
    await confirmCoachCard(base, { messageId: "msg", cardId: card.id, accept: true });
    expect(db.tables["food_diary_entries"]).toHaveLength(1);
    expect(db.tables["coach_action_log"]).toMatchObject([{ user_id: me, tool: "food_log" }]);
  });
  it("cancel saves nothing", async () => {
    const { db, ctx } = setup();
    await runCoachTool(ctx, "log_food", { items: [customItem], meal: "snacks", date: null });
    db.tables["coach_messages"] = [{ id: "msg", user_id: me, tool_calls: ctx.cards }];
    const done = await confirmCoachCard({ db, userId: me, now: ctx.now }, { messageId: "msg", cardId: ctx.cards[0]!.id, accept: false });
    expect(done.cards[0]?.status).toBe("cancelled"); expect(db.tables["food_diary_entries"] ?? []).toHaveLength(0);
  });
  it("cannot confirm a card on another member's message", async () => {
    const { db, ctx } = setup();
    await runCoachTool(ctx, "log_food", { items: [customItem], meal: "snacks", date: null });
    db.tables["coach_messages"] = [{ id: "msg", user_id: other, tool_calls: ctx.cards }];
    await expect(confirmCoachCard({ db, userId: me, now: ctx.now }, { messageId: "msg", cardId: ctx.cards[0]!.id, accept: true })).rejects.toThrow();
    expect(db.tables["food_diary_entries"] ?? []).toHaveLength(0);
  });
  it("edit and delete refuse another member's entry and need confirmation for the member's own", async () => {
    const { db, ctx } = setup({ food_diary_entries: [entry(me, "00000000-0000-0000-0000-00000000000a", 40), entry(other, "00000000-0000-0000-0000-00000000000b", 40)] });
    expect(await runCoachTool(ctx, "delete_food_entry", { entry_id: "00000000-0000-0000-0000-00000000000b" })).toMatchObject({ error: expect.any(String) });
    expect(await runCoachTool(ctx, "edit_food_entry", { entry_id: "00000000-0000-0000-0000-00000000000b", amount: 1, unit: "g" })).toMatchObject({ error: expect.any(String) });
    expect(ctx.cards).toHaveLength(0);
    expect(await runCoachTool(ctx, "delete_food_entry", { entry_id: "00000000-0000-0000-0000-00000000000a", user_id: other })).toMatchObject({ status: "awaiting_member_confirmation" });
    expect(db.tables["food_diary_entries"]).toHaveLength(2); // still there until the member confirms
    db.tables["coach_messages"] = [{ id: "msg", user_id: me, tool_calls: ctx.cards }];
    await confirmCoachCard({ db, userId: me, now: ctx.now }, { messageId: "msg", cardId: ctx.cards[0]!.id, accept: true });
    expect(db.tables["food_diary_entries"]!.map(r => r["client_id"])).toEqual([other]);
  });
  it("workout cards save through the member-scoped routines, weights converted to kg", async () => {
    const calls: Row[] = [];
    const { db, ctx } = setup({}, { coach_log_workout: a => { calls.push(a); return { ok: true }; } });
    await runCoachTool(ctx, "log_workout", { user_id: other, date: null, name: "Push", notes: null, exercises: [{ name: "Bench", sets: [{ reps: 10, weight_lb: 100 }, { reps: 8, weight_lb: null }] }] });
    expect(ctx.cards[0]).toMatchObject({ kind: "workout_log", status: "pending", date: "2026-12-17" });
    expect(calls).toHaveLength(0);
    db.tables["coach_messages"] = [{ id: "msg", user_id: me, tool_calls: ctx.cards }];
    await confirmCoachCard({ db, userId: me, now: ctx.now }, { messageId: "msg", cardId: ctx.cards[0]!.id, accept: true });
    expect(calls[0]!["_payload"].exercises[0].sets).toMatchObject([{ reps: 10, weight_kg: 45.359237 }, { reps: 8, weight_kg: null }]);
    expect(JSON.stringify(calls)).not.toContain(other);
  });
});

describe("never invents nutrition", () => {
  it("an unmatched food with no numbers prepares nothing", async () => {
    const { ctx } = setup();
    const out = await runCoachTool(ctx, "log_food", { items: [{ ...customItem, name: "Mystery stew", calories: null, protein: null, carbs: null, fat: null }], meal: "dinner", date: null }) as Row;
    expect(out["status"]).toBe("nothing_prepared"); expect(ctx.cards).toHaveLength(0);
  });
  it("partial numbers are not filled in", async () => {
    const { ctx } = setup();
    const out = await runCoachTool(ctx, "log_food", { items: [{ ...customItem, fat: null }], meal: "dinner", date: null }) as Row;
    expect(out["status"]).toBe("nothing_prepared");
  });
  it("uses the member's saved foods, and never swaps in a default amount for an unknown portion", async () => {
    const { ctx } = setup({ food_diary_favorites: [{ client_id: me, food: oats }] });
    const item = { ...customItem, name: "oatmeal", calories: null, protein: null, carbs: null, fat: null };
    const bowl = await runCoachTool(ctx, "log_food", { items: [{ ...item, amount: 1, unit: "bowl" }], meal: "breakfast", date: null }) as Row;
    expect(bowl["status"]).toBe("nothing_prepared"); expect(bowl["unresolved"][0].available_units).toContain("g");
    await runCoachTool(ctx, "log_food", { items: [{ ...item, amount: 50, unit: "grams" }], meal: "breakfast", date: null });
    expect((ctx.cards[0] as Extract<CoachCard, { kind: "food_log" }>).rows[0]).toMatchObject({ amount: 50, unit: "g", calories: 35, carbs: 6 });
    expect(coachPortion(oats, 1, "serving")).toBeNull();
  });
});

describe("daily cap and history", () => {
  const generate = vi.fn<Generate>(async () => ({ text: "Got it.", inputTokens: 100, outputTokens: 20 }));
  it("a capped member gets the limit message and no AI call", async () => {
    generate.mockClear();
    const { db } = setup({}, { consume_coach_message: () => ({ allowed: false, reason: "cap", used: 60, limit: 60 }) });
    const r = await runCoachChat({ db, userId: me, now: new Date(), generate }, "hi");
    expect(r).toMatchObject({ ok: false, code: "cap", usage: { used: 60, limit: 60 } });
    expect(r.ok ? "" : r.message).toContain("60");
    expect(generate).not.toHaveBeenCalled(); expect(db.tables["coach_messages"] ?? []).toHaveLength(0);
  });
  it("members without access are refused before any AI call", async () => {
    generate.mockClear();
    const { db } = setup({}, { consume_coach_message: () => ({ allowed: false, reason: "access", used: 0, limit: 60 }) });
    expect(await runCoachChat({ db, userId: me, now: new Date(), generate }, "hi")).toMatchObject({ ok: false, code: "access" });
    expect(generate).not.toHaveBeenCalled();
  });
  it("an allowed message is counted, answered, saved for the member and sends only recent history", async () => {
    generate.mockClear();
    const past = Array.from({ length: 30 }, (_, i) => ({ id: `p${i}`, thread_id: "t", user_id: me, role: i % 2 ? "assistant" : "user", content: `m${i}`, tool_calls: [], created_at: "2026-12-01T00:00:00Z" }));
    const tokens: number[] = [];
    const { db } = setup({ coach_threads: [{ id: "t", user_id: me }], coach_messages: past }, { consume_coach_message: () => ({ allowed: true, used: 3, limit: 60 }), add_coach_tokens: a => { tokens.push(a._tokens); return null; }, coach_daily_message_limit: () => 60 });
    const r = await runCoachChat({ db, userId: me, now: new Date("2026-12-17T18:00:00Z"), generate }, "what's left?");
    expect(r).toMatchObject({ ok: true, usage: { used: 3, limit: 60 } });
    const sent = generate.mock.calls[0]![0];
    expect(sent.messages).toHaveLength(HISTORY_MESSAGES + 1); expect(sent.messages.at(-1)).toEqual({ role: "user", content: "what's left?" });
    const saved = db.tables["coach_messages"]!.slice(-2);
    expect(saved).toMatchObject([{ user_id: me, role: "user", content: "what's left?" }, { user_id: me, role: "assistant", content: "Got it.", input_tokens: 100, output_tokens: 20 }]);
    expect(tokens).toEqual([120]);
  });
});

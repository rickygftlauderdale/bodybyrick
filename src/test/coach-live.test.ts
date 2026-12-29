// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import { confirmCoachCard, COACH_CHAT_MODEL } from "@/lib/coach-chat.server";
import { LIVE_MODEL, foodCardReply, liveInstructions, liveOpening, openCoachCall, type CoachInput, type LiveRespond, type RespondOutput } from "@/lib/coach-live.server";
import { bindLiveConnection, type LiveDeps, type LiveSocket } from "@/lib/live-relay.server";
import { LIVE_CALL_MAX_SECONDS, type ChatMessage, type CoachCard } from "@/lib/coach-chat";

const me = "00000000-0000-0000-0000-000000000002";
type Row = Record<string, any>;
/** Tiny in-memory stand-in for the member's database client. It has no file storage at all. */
function fakeDb(tables: Record<string, Row[]> = {}, live: (seconds: number) => unknown = () => ({ allowed: true, used: 0, limit: 900 })) {
  const from = (table: string) => {
    const s = { op: "select", filters: [] as [string, string, any][], values: undefined as any, limit: Infinity };
    const rows = () => (tables[table] ??= []);
    const match = (r: Row) => s.filters.every(([k, c, v]) => k === "eq" ? r[c] === v : k === "is" ? (r[c] ?? null) === v
      : (JSON.parse(v) as Row[]).every(w => (r[c] as Row[] ?? []).some(x => Object.entries(w).every(([a, b]) => x[a] === b))));
    const run = (): Row[] => {
      if (s.op === "insert") { const added = ([] as Row[]).concat(s.values).map(v => ({ id: crypto.randomUUID(), created_at: new Date().toISOString(), ...v })); rows().push(...added); return added; }
      const hits = rows().filter(match);
      if (s.op === "update") hits.forEach(r => Object.assign(r, s.values));
      return hits.slice(0, s.limit);
    };
    const q: any = {
      select: () => q, order: () => q, limit: (n: number) => { s.limit = n; return q; },
      insert: (v: any) => { s.op = "insert"; s.values = v; return q; }, update: (v: any) => { s.op = "update"; s.values = v; return q; },
      eq: (c: string, v: any) => { s.filters.push(["eq", c, v]); return q; }, is: (c: string, v: any) => { s.filters.push(["is", c, v]); return q; },
      contains: (c: string, v: any) => { s.filters.push(["contains", c, v]); return q; },
      maybeSingle: async () => ({ data: run()[0] ?? null, error: null }),
      single: async () => { const r = run()[0]; return { data: r ?? null, error: r ? null : {} }; },
      then: (ok: (v: unknown) => unknown, bad: (e: unknown) => unknown) => Promise.resolve().then(() => ({ data: run(), error: null })).then(ok, bad),
    };
    return q;
  };
  const rpc = vi.fn(async (name: string, args?: { _seconds?: number }) => name === "consume_coach_live_seconds" ? { data: live(args?._seconds ?? 0), error: null } : { data: null, error: null });
  return { from, tables, rpc };
}
const noUsda = vi.fn(async () => ({ data: { foods: [] } }));
const bar = { name: "Protein bar", brand: null, amount: 1, unit: "bar", barcode: null, calories: 200, protein: 20, carbs: 22, fat: 7, member_estimate: false };
const say = (text: string): RespondOutput => ({ tokens: 10, output: [{ type: "message", id: "m", role: "assistant", status: "completed", content: [{ type: "output_text", text, annotations: [] }] }] as never });
const useTool = (name: string, args: unknown): RespondOutput => ({ tokens: 10, output: [{ type: "function_call", id: "f", call_id: "call-1", name, arguments: JSON.stringify(args), status: "completed" }] as never });
/** Backend model stand-in: proposes a food log, then answers. */
const proposeBar = (): LiveRespond => vi.fn<LiveRespond>().mockResolvedValueOnce(useTool("log_food", { items: [bar], meal: "lunch", date: null })).mockResolvedValue(say("That's one protein bar, 200 calories and 20 grams of protein. Tap Confirm on the card to save it."));
const correlation = { runID: "run", sessionID: "sess", delegationID: "del" };

describe("starting a live call", () => {
  it("refuses a member without coaching access before preparing anything", async () => {
    const db = fakeDb({}, () => ({ allowed: false, reason: "access", used: 0, limit: 900 }));
    expect(await openCoachCall({ db, userId: me, now: new Date(), emit: vi.fn() })).toEqual({ ok: false, code: "access", usage: null });
    expect(db.rpc.mock.calls).toEqual([["consume_coach_live_seconds", { _seconds: 0 }]]);
    expect(Object.keys(db.tables)).toEqual([]);
  });
  it("refuses a call once today's 15 minutes are used", async () => {
    const db = fakeDb({}, () => ({ allowed: false, reason: "cap", used: 900, limit: 900 }));
    expect(await openCoachCall({ db, userId: me, now: new Date(), emit: vi.fn() })).toEqual({ ok: false, code: "daily_limit", usage: { used: 900, limit: 900 } });
  });
  it("uses the same chat model as the typed coach and a voice model for the call", () => {
    expect(COACH_CHAT_MODEL).toBe("openai/gpt-6-luna");
    expect(LIVE_MODEL).toBe("openai/gpt-live-1.1");
  });
  it("tells the voice never to invent numbers or claim a save, and keeps the opening short", () => {
    const text = liveInstructions("Rosa", null);
    for (const label of ["Backchannel policy", "Interruption policy", "Delegation policy", "Backend tools", "Delegate to the backend when", "Do not delegate to the backend when"]) expect(text).toContain(label);
    expect(text).toMatch(/Never invent or estimate those numbers/);
    expect(text).toMatch(/Never say something is logged, saved, scheduled, changed or deleted unless the backend result says it is saved/);
    expect(text).toMatch(/tap Confirm/);
    expect(new TextEncoder().encode(liveOpening("A member with quite a long first name")).length).toBeLessThanOrEqual(480);
  });
});

describe("keeping a call flowing", () => {
  it("tells the voice to acknowledge at once and answer simple questions from what it was given at the start", () => {
    const text = liveInstructions("Rosa", null, "TODAY AT CALL START (2026-12-17). Remaining: 500 calories.");
    expect(text).toMatch(/say one acknowledgment of three to six words/);
    expect(text).toMatch(/Never leave the member in silence/);
    expect(text).toMatch(/WHAT YOU KNOW:\nTODAY AT CALL START \(2026-12-17\)\. Remaining: 500 calories\./);
    // Numbers from the start of the call stop being trusted once anything changes.
    expect(text).toMatch(/delegate for totals from then on/);
  });
  it("gives the voice the member's real numbers for today when the call opens", async () => {
    const db = fakeDb({ food_diary_entries: [{ client_id: me, diary_date: "2026-12-17", meal: "lunch", food: { name: "Rice" }, amount: 1, unit: "cup", calories: 300, protein: 6, carbs: 60, fat: 1 }], food_diary_targets: [{ client_id: me, calories: 2000, protein: 150, carbs: 200, fat: 60 }] });
    const opened = await openCoachCall({ db, userId: me, now: new Date("2026-12-17T18:00:00Z"), emit: vi.fn(), respond: vi.fn<LiveRespond>(), usdaKey: "k", usda: noUsda as never });
    if (!opened.ok) throw new Error("call should open");
    expect(opened.call.instructions).toMatch(/Eaten: \{"calories":300,"protein_g":6,"total_carbs_g":60,"fat_g":1\}/);
    expect(opened.call.instructions).toMatch(/Remaining: \{"calories":1700,"protein_g":144,"total_carbs_g":140,"fat_g":59\}/);
  });
  it("reads a prepared food card out from the tool's own numbers without a second thinking step", async () => {
    const db = fakeDb(), respond = proposeBar();
    const opened = await openCoachCall({ db, userId: me, now: new Date("2026-12-17T18:00:00Z"), emit: vi.fn(), respond, usdaKey: "k", usda: noUsda as never });
    if (!opened.ok) throw new Error("call should open");
    const messages: CoachInput[] = [{ role: "user", content: "protein bar for lunch, 200 calories, 20 protein, 22 carbs, 7 fat" }];
    const answer = await opened.call.answer({ messages, correlation, signal: new AbortController().signal, consumeInput: () => {} });
    expect(respond).toHaveBeenCalledTimes(1);
    expect(answer).toMatch(/NOT saved until they tap Confirm/);
    expect(answer).toMatch(/200 calories, 20 g protein, 22 g total carbs, 7 g fat/);
    // The backend's own history keeps what was said, so a follow-up continues from it.
    expect(messages.at(-1)).toEqual({ role: "assistant", content: answer });
  });
  it("adds up several items and names anything that could not be matched", () => {
    const text = foodCardReply(["log_voice_meal"], [{ status: "awaiting_member_confirmation", meal: "breakfast", date: "2026-12-17", items: [
      { name: "Egg", portion: "2 large", calories: 140, protein_g: 12, total_carbs_g: 1, fat_g: 10 }, { name: "Banana", portion: "1 medium", calories: 105, protein_g: 1.3, total_carbs_g: 27, fat_g: 0.4, uncertain_match: true, member_said: "a banana" },
    ], unresolved: [{ name: "mystery shake", reason: "No confident match" }] }]);
    expect(text).toMatch(/Total: 245 calories, 13\.3 g protein, 28 g total carbs, 10\.4 g fat\./);
    expect(text).toMatch(/closest match, not exact; they said "a banana"/);
    expect(text).toMatch(/Not on the card, ask about these: mystery shake \(No confident match\)/);
  });
  it("leaves anything that is not a prepared food card to the backend model", () => {
    expect(foodCardReply(["log_food"], [{ status: "nothing_prepared", unresolved: [] }])).toBeNull();
    expect(foodCardReply(["log_food"], [{ error: "x" }])).toBeNull();
    expect(foodCardReply(["get_day_summary"], [{ status: "awaiting_member_confirmation", items: [{ name: "x" }] }])).toBeNull();
    expect(foodCardReply(["log_food", "get_day_summary"], [{ status: "awaiting_member_confirmation", items: [{ name: "x" }] }, {}])).toBeNull();
  });
});

describe("a food proposal during a call", () => {
  it("shows a confirm card and saves nothing until the member taps Confirm", async () => {
    const db = fakeDb(), emit = vi.fn(), respond = proposeBar();
    const opened = await openCoachCall({ db, userId: me, now: new Date("2026-12-17T18:00:00Z"), emit, respond, usdaKey: "k", usda: noUsda as never });
    if (!opened.ok) throw new Error("call should open");
    const messages: CoachInput[] = [{ role: "user", content: "I had a protein bar for lunch, the label says 200 calories, 20 protein, 22 carbs, 7 fat" }];
    const answer = await opened.call.answer({ messages, correlation, signal: new AbortController().signal, consumeInput: () => {} });
    await opened.call.flush();
    expect(answer).toMatch(/tap Confirm/i);
    // The backend was told this is a live call and what the tool returned was not saved.
    expect(vi.mocked(respond).mock.calls[0]?.[0].instructions).toMatch(/LIVE CALL/);
    expect(JSON.stringify(messages)).toMatch(/awaiting_member_confirmation/);
    // A pending card is in the chat history…
    const saved = (db.tables["coach_messages"] ?? []).filter(m => (m["tool_calls"] as CoachCard[]).length);
    expect(saved).toHaveLength(1);
    const card = (saved[0]?.["tool_calls"] as CoachCard[])[0]!;
    expect(card).toMatchObject({ kind: "food_log", status: "pending", meal: "lunch", date: "2026-12-17" });
    expect(card.kind === "food_log" && card.rows[0]).toMatchObject({ calories: 200, protein: 20, carbs: 22, fat: 7 });
    expect(saved[0]?.["content"]).toMatch(/Nothing is saved until you do/);
    // …the member's screen was sent it…
    const sent = emit.mock.calls.map(c => c[0] as { type: string; caption?: boolean; message?: ChatMessage }).find(e => e.type === "app.coach.message");
    expect(sent).toMatchObject({ caption: false, message: { id: saved[0]?.["id"], role: "assistant" } });
    // …and the diary is untouched.
    expect(db.tables["food_diary_entries"] ?? []).toEqual([]);
    expect(db.tables["coach_action_log"] ?? []).toEqual([]);
    const done = await confirmCoachCard({ db, userId: me, now: new Date() }, { messageId: saved[0]?.["id"], cardId: card.id, accept: true });
    expect(done.error).toBeNull();
    expect(db.tables["food_diary_entries"]).toHaveLength(1);
    expect(db.tables["food_diary_entries"]?.[0]).toMatchObject({ client_id: me, meal: "lunch", calories: 200 });
  });
  it("tells the backend when a card from the call was cancelled, so it is never reported as saved", async () => {
    const db = fakeDb(), respond = proposeBar();
    const opened = await openCoachCall({ db, userId: me, now: new Date("2026-12-17T18:00:00Z"), emit: vi.fn(), respond, usdaKey: "k", usda: noUsda as never });
    if (!opened.ok) throw new Error("call should open");
    const messages: CoachInput[] = [{ role: "user", content: "log my protein bar" }], run = { messages, correlation, signal: new AbortController().signal, consumeInput: () => {} };
    await opened.call.answer(run);
    await opened.call.flush();
    const row = (db.tables["coach_messages"] ?? [])[0]!;
    await confirmCoachCard({ db, userId: me, now: new Date() }, { messageId: row["id"], cardId: (row["tool_calls"] as CoachCard[])[0]!.id, accept: false });
    messages.push({ role: "user", content: "did that save?" });
    await opened.call.answer(run);
    expect(JSON.stringify(messages)).toMatch(/App note[^"]*cancelled by the member — not saved/);
    expect(db.tables["food_diary_entries"] ?? []).toEqual([]);
  });
});

/** A browser socket and a voice service the test drives by hand. */
function rig(live: (seconds: number) => unknown = () => ({ allowed: true, used: 15, limit: 900 }), respond: LiveRespond = vi.fn<LiveRespond>().mockResolvedValue(say("You have 500 calories left today."))) {
  const db = fakeDb({}, live);
  const out: Row[] = [], handlers: { message?: (d: unknown) => void; close?: () => void } = {};
  const browser: LiveSocket & { readyState: number } = { readyState: 1, send: d => { out.push(JSON.parse(d)); }, close: () => { browser.readyState = 3; }, onMessage: h => { handlers.message = h; }, onClose: h => { handlers.close = h; }, onError: () => {} };
  const queue: Row[] = []; let wake: (() => void) | undefined, ended = false;
  const push = (event: Row) => { queue.push(event); wake?.(); };
  const session = {
    created: {}, closed: Promise.resolve(), commands: [] as Row[],
    send: vi.fn(async (command: Row) => { session.commands.push(command); if (command["event_id"]) push({ type: `session.${String(command["type"]).split(".")[1]}.appended`, client_event_id: command["event_id"] }); }),
    close: vi.fn(async () => { if (!ended) { ended = true; push({ type: "session.closed", reason: "client_closed", usage: { seconds: 20 } }); } }),
    async *[Symbol.asyncIterator]() { for (;;) { while (queue.length) { const e = queue.shift()!; yield e; if (e["type"] === "session.closed") return; } await new Promise<void>(r => { wake = r; }); } },
  };
  const connect = vi.fn(async (..._a: unknown[]) => { push({ type: "gateway.session.created", session: { id: "sess-1" }, transport: { type: "webrtc", sdp: "answer" } }); return session; });
  const authorize = vi.fn(async (token: unknown) => token === "good-token" ? { db, userId: me } : null);
  const tasks: Promise<unknown>[] = [];
  const deps: LiveDeps = { connect: connect as never, authorize: authorize as never, open: d => openCoachCall({ ...d, respond, usda: noUsda as never }), now: () => Date.now() };
  bindLiveConnection(browser, { liveModel: LIVE_MODEL, usdaKey: "k", aiKey: "k" }, { waitUntil: t => { tasks.push(t.catch(() => {})); } }, deps);
  const client = (event: Row) => handlers.message?.(JSON.stringify(event));
  const errors = () => out.filter(e => e["type"] === "app.error").map(e => e["code"]);
  return { db, out, browser, session, connect, authorize, respond, client, push, errors, hangUp: () => handlers.close?.(), settle: async () => { for (let i = 0; i < 5; i++) await Promise.all(tasks.splice(0)); } };
}
afterEach(() => { vi.useRealTimers(); });

describe("the call connection", () => {
  it("a member without access cannot start a call: the voice service is never contacted", async () => {
    const r = rig(() => ({ allowed: false, reason: "access", used: 0, limit: 900 }));
    r.client({ type: "app.start", sdp: "offer", token: "good-token" });
    await r.settle();
    expect(r.errors()).toEqual(["access"]);
    expect(r.connect).not.toHaveBeenCalled();
    expect(r.browser.readyState).toBe(3);
    expect(Object.keys(r.db.tables)).toEqual([]);
  });
  it("a caller who is not signed in is refused before anything else happens", async () => {
    const r = rig();
    r.client({ type: "app.start", sdp: "offer", token: "someone-else" });
    await r.settle();
    expect(r.errors()).toEqual(["signed_out"]);
    expect(r.connect).not.toHaveBeenCalled();
    expect(r.db.rpc).not.toHaveBeenCalled();
  });
  it("a call past today's limit is refused with the member's usage", async () => {
    const r = rig(() => ({ allowed: false, reason: "cap", used: 900, limit: 900 }));
    r.client({ type: "app.start", sdp: "offer", token: "good-token" });
    await r.settle();
    expect(r.out.find(e => e["type"] === "app.error")).toMatchObject({ code: "daily_limit", live: { used: 900, limit: 900 } });
    expect(r.connect).not.toHaveBeenCalled();
  });
  it("runs a call: greets first, answers through the backend, saves captions as chat messages and stores no audio", async () => {
    const r = rig();
    r.client({ type: "app.start", sdp: "offer", token: "good-token" });
    await vi.waitFor(() => expect(r.connect).toHaveBeenCalledTimes(1));
    const [start] = r.connect.mock.calls[0] as unknown as [Row, Row];
    expect(start).toMatchObject({ type: "session.start", session: { model: "openai/gpt-live-1.1", delegation: { type: "client" } }, transport: { type: "webrtc", sdp: "offer" } });
    r.client({ type: "app.ready" });
    // The coach speaks first: opening instructions, then the cue to begin.
    await vi.waitFor(() => expect(r.session.commands.map(c => c["type"])).toEqual(["session.instructions.append", "session.commentary.append"]));
    expect(r.session.commands[0]?.["content"]).toMatch(/Greet .* opening question/);
    r.client({ type: "gateway.heartbeat" });
    for (const delta of ["Hey, ", "what did you eat today?"]) r.push({ type: "session.output_transcript.delta", delta, start_ms: 0, end_ms: 900 });
    for (const delta of ["How much ", "do I have left?"]) r.push({ type: "session.input_transcript.delta", delta, start_ms: 1000, end_ms: 2000 });
    r.push({ type: "session.delegation.created", delegation: { id: "del-1", target: "client" }, offset_ms: 2000 });
    await vi.waitFor(() => expect(r.session.commands.at(-1)).toMatchObject({ type: "session.commentary.append", delegation_id: "del-1", content: "You have 500 calories left today." }), { timeout: 3000 });
    expect(vi.mocked(r.respond).mock.calls[0]?.[0].correlation).toMatchObject({ sessionID: "sess-1", delegationID: "del-1" });
    r.push({ type: "session.output_transcript.delta", delta: "You have 500 calories left today.", start_ms: 3000, end_ms: 5000 });
    r.client({ type: "session.close" });
    await vi.waitFor(() => expect(r.browser.readyState).toBe(3));
    await r.settle();
    // The conversation is in the member's chat history as text.
    expect((r.db.tables["coach_messages"] ?? []).map(m => [m["role"], m["content"], m["user_id"]])).toEqual([
      ["assistant", "Hey, what did you eat today?", me], ["user", "How much do I have left?", me], ["assistant", "You have 500 calories left today.", me],
    ]);
    // Turns saved while the screen was connected were sent to it; the last words landed after hang-up and show on the next load.
    expect(r.out.filter(e => e["type"] === "app.coach.message").map(e => e["caption"])).toEqual([true, true]);
    // Call time was counted for the member, at least the opening minimum.
    expect(r.db.rpc.mock.calls.filter(c => c[0] === "consume_coach_live_seconds").map(c => c[1]?._seconds)).toEqual([0, 15]);
    // Nothing that was written or sent holds sound: only message text, and no file storage exists on this client.
    expect(Object.keys(r.db.tables).sort()).toEqual(["coach_memories", "coach_messages", "coach_profiles", "coach_threads", "food_diary_entries", "food_diary_targets", "profiles"]);
    expect("storage" in r.db).toBe(false);
    for (const row of r.db.tables["coach_messages"] ?? []) expect(Object.keys(row).sort()).toEqual(["content", "created_at", "id", "role", "thread_id", "tool_calls", "user_id"]);
    expect(JSON.stringify([r.db.tables["coach_messages"], r.session.commands])).not.toMatch(/audio|base64|bytes|blob/i);
  });
  it("ends the call with a spoken goodbye when today's time runs out mid-call", async () => {
    vi.useFakeTimers();
    const r = rig(seconds => seconds === 0 ? { allowed: true, used: 890, limit: 900 } : { allowed: false, reason: "cap", used: 900, limit: 900 });
    r.client({ type: "app.start", sdp: "offer", token: "good-token" });
    await vi.advanceTimersByTimeAsync(50);
    expect(r.out.find(e => e["type"] === "app.coach.ended")).toMatchObject({ reason: "daily_limit" });
    expect(r.out.find(e => e["type"] === "app.coach.usage")).toMatchObject({ live: { used: 900, limit: 900 } });
    expect(r.session.commands.at(-1)).toMatchObject({ type: "session.commentary.append", delegation_id: null });
    expect(r.session.commands.at(-1)?.["content"]).toMatch(/talk time is finished.*goodbye/);
    expect(r.session.close).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(7100);
    expect(r.session.close).toHaveBeenCalled();
    expect(r.browser.readyState).toBe(3);
  });
  it(`ends any single call after ${LIVE_CALL_MAX_SECONDS / 60} minutes`, async () => {
    vi.useFakeTimers();
    let used = 0;
    const r = rig(seconds => { used += seconds; return { allowed: true, used, limit: 100000 }; });
    r.client({ type: "app.start", sdp: "offer", token: "good-token" });
    await vi.advanceTimersByTimeAsync((LIVE_CALL_MAX_SECONDS - 10) * 1000);
    expect(r.out.some(e => e["type"] === "app.coach.ended")).toBe(false);
    await vi.advanceTimersByTimeAsync(15_000);
    expect(r.out.find(e => e["type"] === "app.coach.ended")).toMatchObject({ reason: "call_limit" });
    await vi.advanceTimersByTimeAsync(8000);
    expect(r.session.close).toHaveBeenCalled();
    // Every second of the call was counted, and no more.
    expect(used).toBeGreaterThanOrEqual(LIVE_CALL_MAX_SECONDS);
    expect(used).toBeLessThanOrEqual(LIVE_CALL_MAX_SECONDS + 15);
  });
  it("ends the paid session at once when the member's browser goes away", async () => {
    const r = rig();
    r.client({ type: "app.start", sdp: "offer", token: "good-token" });
    await vi.waitFor(() => expect(r.connect).toHaveBeenCalled());
    r.browser.readyState = 3;
    r.hangUp();
    await vi.waitFor(() => expect(r.session.close).toHaveBeenCalled());
  });
});

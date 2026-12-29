import { createClient } from "@supabase/supabase-js";
import { streamResponse, type ResponsesRequest, type ResponsesResponse } from "@lovable.dev/ai-gateway";
import type { Database } from "@/integrations/supabase/types";
import { cardNote, type CallErrorCode, type CoachCard, type CoachUsage } from "./coach-chat";
import { COACH_CHAT_MODEL, VOICE_TOOLS, coachToolNames, coachToolSpec, coachTurn, runCoachTool, toMessage, type CoachToolName } from "./coach-chat.server";

/** Voice model for live calls and its voice. Change them here only. */
export const LIVE_MODEL = "openai/gpt-live-1.1";
export const LIVE_VOICE = "marin";
/** Opening a call is billed as at least this many seconds, so it is counted that way for the member too. */
export const LIVE_MIN_SECONDS = 15;
const MAX_STEPS = 6;
const tools: CoachToolName[] = [...coachToolNames, ...VOICE_TOOLS];

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any;
export type LiveCaller = { db: Db; userId: string };
type Gate = { allowed?: boolean; reason?: string; used?: number; limit?: number } | null;
type CoachRequest = Extract<ResponsesRequest, { model: typeof COACH_CHAT_MODEL }>;
/** One item of the backend conversation, in the shape the coach's chat model accepts. */
export type CoachInput = Exclude<NonNullable<CoachRequest["input"]>, string>[number];
type CoachOutput = ResponsesResponse<typeof COACH_CHAT_MODEL>["output"];
export type Correlation = { runID: string; sessionID: string; delegationID: string };

/**
 * Who is calling. The browser cannot send a sign-in header on a WebSocket, so it sends the member's
 * session token in its first message. The token is verified here and every database call after that
 * runs as that member, under the same row-level rules as the rest of the app.
 */
export async function authorizeLiveCaller(token: unknown, backend: { url?: string | undefined; key?: string | undefined }): Promise<LiveCaller | null> {
  const { url, key } = backend;
  if (!url || !key || typeof token !== "string" || token.length > 8192 || token.split(".").length !== 3) return null;
  const db = createClient<Database>(url, key, {
    global: {
      headers: { Authorization: `Bearer ${token}` },
      fetch: (input, init) => { const headers = new Headers(init?.headers); headers.set("apikey", key); return fetch(input, { ...init, headers }); },
    },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  try {
    const { data, error } = await db.auth.getClaims(token);
    return error || !data?.claims?.sub ? null : { db, userId: data.claims.sub };
  } catch { return null; }
}

/** What the voice model is told. The detailed coaching rules and every tool stay in the backend request below. */
export function liveInstructions(name: string, style: string | null, snapshot = ""): string {
  return [
    `You are the Side Work AI coach on a live voice call with ${name || "a member"} of the Side Work fitness app. You are an AI assistant, not Rick, not a human coach and not a medical professional; say so if asked.`,
    `Speak naturally, warm and practical, in one to three short sentences.${style ? ` Coach them the way they asked: "${style}".` : ""} Ask one focused question when details are unclear.`,
    "Backchannel policy: Use light listening sounds without taking over.",
    "Interruption policy: Stop your answer and listen when the member interrupts.",
    "Delegation policy:",
    "Backend tools: The app backend reads the member's food diary, targets and workouts, looks foods up in the food database, prepares food logs, workout logs and workout plans as cards on the member's screen, and saves lasting facts to memory.",
    "Delegate to the backend when: The member says what they ate or trained, asks what is left today or about their diary, workouts, targets, plans or what you remember, wants something logged, changed, deleted, planned or remembered, or corrects a request already being worked on.",
    "Do not delegate to the backend when: Greeting, small talk, encouragement, clarifying what they mean, repeating a still-current answer, general training or eating advice that needs no personal records, or a question WHAT YOU KNOW below already answers. Answer those yourself straight away.",
    "Keep the call flowing: the moment you hand something to the backend, say one acknowledgment of three to six words, such as \"Got it, one sec\" or \"Let me pull that up\", with no numbers and no claims. Then give the result as soon as it arrives. Never leave the member in silence.",
    "State calories, protein, carbs, fat, diary totals or saved details only from WHAT YOU KNOW below or from a backend result. Never invent or estimate those numbers yourself.",
    "WHAT YOU KNOW is from the start of this call. Once anything has been proposed, logged, changed, confirmed or deleted during the call, its totals are out of date: delegate for totals from then on.",
    "You never save anything. The backend prepares a card in the chat on the member's screen: say what the card proposes and ask them to tap Confirm on it. Never say something is logged, saved, scheduled, changed or deleted unless the backend result says it is saved.",
    "Carbs are always total carbohydrates; never give net carbs. Do not set or suggest calorie or macro targets.",
    "Health, medication, supplement and injury topics: no diagnosis, doses or medical advice; suggest a doctor or their human coach.",
    "If the member mentions self-harm or suicide, respond with care, encourage them to reach someone they trust, and point them to 988 (call or text) or 911 if they are in immediate danger. Do not continue with logging in that reply.",
    ...(snapshot ? [`WHAT YOU KNOW:\n${snapshot}`] : []),
  ].join("\n");
}
const LIVE_CALL_RULE = "LIVE CALL: the member is talking to you on a live voice call. Their words arrive as rough transcripts that may be incomplete or slightly wrong: use the latest correction and ask rather than guess. Your answer is read aloud, so reply in at most 40 words of plain spoken sentences, with no lists, ids, symbols or markdown. If they describe food they ate, call log_voice_meal with their words exactly, unless they gave label numbers or a barcode (then use log_food). After a tool prepares a card, say briefly what it proposes, using only the calories, protein, total carbs and fat the tool returned, and ask them to tap Confirm on the card on their screen. It is NOT saved until an app note says it is saved. Continue from completed tool results and never prepare the same card twice.";
export const liveOpening = (name: string) => `Start the call now. Greet ${name || "the member"} in one short sentence as their Side Work AI coach, ask one opening question such as what they ate or trained today or what they want help with, then listen.`;
export const liveGoodbye: Record<"daily_limit" | "call_limit", string> = {
  daily_limit: "Today's live call time is now used up and this call is ending. In one short friendly sentence, tell the member that today's talk time is finished, that they can keep typing in the chat, and say goodbye.",
  call_limit: "This call has reached its time limit and is ending. In one short friendly sentence, tell the member they can start a new call or keep typing in the chat, and say goodbye.",
};

type CardItem = { name?: unknown; portion?: unknown; calories?: unknown; protein_g?: unknown; total_carbs_g?: unknown; fat_g?: unknown; member_estimate?: unknown; uncertain_match?: unknown; member_said?: unknown };
type CardResult = { status?: unknown; date?: unknown; meal?: unknown; items?: unknown; unresolved?: unknown };
const amount = (v: unknown) => typeof v === "number" && Number.isFinite(v) ? String(Math.round(v * 10) / 10) : "unknown";
/**
 * The words for the voice when a step only prepared food cards: the tool's own verified numbers, nothing added.
 * Returns null for anything else (nothing prepared, other tools, errors), which goes back to the backend model.
 */
export function foodCardReply(names: string[], results: unknown[]): string | null {
  if (!results.length || !names.every(n => n === "log_food" || n === "log_voice_meal")) return null;
  const parts: string[] = [];
  for (const raw of results) {
    const r = raw as CardResult | null;
    const items = Array.isArray(r?.items) ? r.items as CardItem[] : [];
    if (!r || r.status !== "awaiting_member_confirmation" || !items.length) return null;
    const lines = items.map(i => `${String(i.name ?? "item")}, ${String(i.portion ?? "")}: ${amount(i.calories)} calories, ${amount(i.protein_g)} g protein, ${amount(i.total_carbs_g)} g total carbs, ${amount(i.fat_g)} g fat${i.member_estimate ? " (the member's own estimate)" : ""}${i.uncertain_match ? ` (closest match, not exact; they said "${String(i.member_said ?? "")}", so ask them to check it)` : ""}`);
    const sum = (k: "calories" | "protein_g" | "total_carbs_g" | "fat_g") => items.every(i => typeof i[k] === "number") ? amount(items.reduce((t, i) => t + (i[k] as number), 0)) : null;
    const [cal, pro, carb, fat] = [sum("calories"), sum("protein_g"), sum("total_carbs_g"), sum("fat_g")];
    const total = items.length > 1 && cal && pro && carb && fat ? ` Total: ${cal} calories, ${pro} g protein, ${carb} g total carbs, ${fat} g fat.` : "";
    const missing = Array.isArray(r.unresolved) ? (r.unresolved as { name?: unknown; reason?: unknown }[]).map(u => `${String(u.name ?? "an item")} (${String(u.reason ?? "not matched")})`) : [];
    parts.push(`App result: a card for ${String(r.meal ?? "this meal")} on ${String(r.date ?? "today")} is on the member's screen. It is NOT saved until they tap Confirm. ${lines.join("; ")}.${total}${missing.length ? ` Not on the card, ask about these: ${missing.join("; ")}.` : ""}`);
  }
  return `${parts.join(" ")} Tell the member in one or two short sentences what the card proposes, using only these numbers, and ask them to tap Confirm on it.`;
}

export type RespondInput = { instructions: string; input: CoachInput[]; signal: AbortSignal; correlation: Correlation; apiKey?: string | undefined };
export type RespondOutput = { output: CoachOutput; tokens: number };
export type LiveRespond = (input: RespondInput) => Promise<RespondOutput>;
let toolList: Promise<{ type: "function"; name: string; description: string; parameters: Record<string, unknown>; strict: true }[]> | undefined;
const liveTools = () => toolList ??= (async () => {
  const { zodSchema } = await import("ai");
  return Promise.all(tools.map(async name => {
    const spec = coachToolSpec(name);
    const { $schema: _draft, ...parameters } = await zodSchema(spec.schema).jsonSchema as Record<string, unknown>;
    return { type: "function" as const, name, description: spec.description, parameters, strict: true as const };
  }));
})();
/** One backend step on the same model as the typed coach chat. Read to the end and accepted only when it completed. */
export const gatewayRespond: LiveRespond = async ({ instructions, input, signal, correlation, apiKey }) => {
  const stream = await streamResponse(
    { model: COACH_CHAT_MODEL, instructions, input, tools: await liveTools(), reasoning: { effort: "low" }, include: ["reasoning.encrypted_content"] },
    // The key is read when the call's connection is accepted and passed along, because this runs later, outside that request.
    { ...(apiKey ? { apiKey } : {}), signal, maxRetries: 0, runId: correlation.runID, metadata: { live_session_id: correlation.sessionID, delegation_id: correlation.delegationID } },
  );
  let completed: ResponsesResponse<typeof COACH_CHAT_MODEL> | undefined, incomplete = false;
  for await (const event of stream) {
    if (event.type === "response.completed") completed = event.response;
    if (event.type === "response.incomplete") incomplete = true;
  }
  signal.throwIfAborted();
  if (incomplete || !completed || completed.status !== "completed") throw new Error("The backend response did not complete");
  return { output: completed.output, tokens: (completed.usage?.input_tokens ?? 0) + (completed.usage?.output_tokens ?? 0) };
};

export type CoachCall = {
  instructions: string; opening: string; usage: CoachUsage;
  /** Counts call time for the member. `allowed` is false once today's limit is reached. */
  charge(seconds: number): Promise<{ allowed: boolean; usage: CoachUsage }>;
  /** One spoken fragment. Fragments by the same speaker are joined into one saved message. Text only: no audio ever reaches this code. */
  caption(role: "user" | "assistant", text: string): void;
  /** Saves whatever was said last and waits for every pending save. */
  flush(): Promise<void>;
  /** Works out the reply to speak, preparing confirm cards through the same member-scoped tools as typed chat. */
  answer(input: { messages: CoachInput[]; correlation: Correlation; signal: AbortSignal; consumeInput: () => void }): Promise<string>;
};
export type OpenCall = { ok: true; call: CoachCall } | { ok: false; code: CallErrorCode; usage: CoachUsage | null };
export type OpenDeps = LiveCaller & { now: Date; emit: (event: object) => void; respond?: LiveRespond; usdaKey?: string | undefined; aiKey?: string | undefined; usda?: Parameters<typeof coachTurn>[0]["usda"]; fetcher?: typeof fetch };

/**
 * Checks that this member may start a live call (coaching access and today's remaining call time, both decided
 * in the database) and prepares the coach for it. Nothing is opened with the voice service before this passes.
 */
export async function openCoachCall(deps: OpenDeps): Promise<OpenCall> {
  const { db, userId, emit } = deps, respond = deps.respond ?? gatewayRespond;
  const count = async (seconds: number) => {
    const r = await db.rpc("consume_coach_live_seconds", { _seconds: seconds });
    const g = r.data as Gate;
    return r.error || !g ? null : { allowed: g.allowed === true, reason: g.reason, usage: { used: g.used ?? 0, limit: g.limit ?? 900 } satisfies CoachUsage };
  };
  const gate = await count(0);
  if (!gate) return { ok: false, code: "start_failed", usage: null };
  if (!gate.allowed) return gate.reason === "cap" ? { ok: false, code: "daily_limit", usage: gate.usage } : { ok: false, code: "access", usage: null };
  let turn: Awaited<ReturnType<typeof coachTurn>>;
  try { turn = await coachTurn({ db, userId, now: deps.now, usdaKey: deps.usdaKey, aiKey: deps.aiKey, ...(deps.usda ? { usda: deps.usda } : {}), ...(deps.fetcher ? { fetcher: deps.fetcher } : {}) }); }
  catch { return { ok: false, code: "start_failed", usage: gate.usage }; }
  const { ctx, threadId } = turn;
  const columns = "id,role,content,tool_calls,created_at";

  // Saves run one after another so the chat history keeps the order things were said in.
  let line: { role: "user" | "assistant"; text: string } | undefined, queue: Promise<void> = Promise.resolve();
  const cardMessages: string[] = [];
  const save = (role: "user" | "assistant", content: string, cards: CoachCard[] = []) => {
    queue = queue.then(async () => {
      const r = await db.from("coach_messages").insert({ thread_id: threadId, user_id: userId, role, content, tool_calls: cards }).select(columns).single();
      if (r.error || !r.data) { console.error("coach call message not saved"); return; }
      if (cards.length) cardMessages.push(r.data.id);
      emit({ type: "app.coach.message", caption: !cards.length, message: toMessage(r.data) });
    }).catch(() => { console.error("coach call message not saved"); });
    return queue;
  };
  const flushLine = () => { const said = line; line = undefined; if (said?.text.trim()) void save(said.role, said.text.trim().slice(0, 20000)); };
  const postCards = async () => {
    const cards = ctx.cards.splice(0);
    if (!cards.length) return;
    flushLine();
    const waiting = cards.some(c => c.status === "pending");
    await save("assistant", waiting ? "From our call — check this and tap Confirm to save it. Nothing is saved until you do." : "Saved from our call.", cards);
  };
  // Tells the backend what the member did with cards from this call, so it never reports an unconfirmed card as saved.
  let lastNotes = "";
  const cardStatus = async (messages: CoachInput[]) => {
    if (!cardMessages.length) return;
    await queue;
    const rows = await db.from("coach_messages").select("id,tool_calls").eq("user_id", userId).eq("thread_id", threadId).order("created_at", { ascending: false }).limit(20);
    const notes = ((rows.data ?? []) as { id: string; tool_calls: unknown }[]).filter(r => cardMessages.includes(r.id)).reverse()
      .flatMap(r => Array.isArray(r.tool_calls) ? (r.tool_calls as CoachCard[]).map(c => `[card: ${cardNote(c)}]`) : []).join("\n");
    if (!notes || notes === lastNotes) return;
    lastNotes = notes;
    messages.push({ role: "developer", content: `App note (not said by the member). Cards from this call right now:\n${notes}` });
  };

  let seeded = false;
  return { ok: true, call: {
    instructions: liveInstructions(turn.name, ctx.profile.coaching_style, turn.snapshot), opening: liveOpening(turn.name), usage: gate.usage,
    async charge(seconds) {
      let last = { allowed: true, usage: gate.usage };
      for (let left = Math.max(0, Math.round(seconds)); left > 0; left -= 60) {
        const r = await count(Math.min(left, 60));
        // Fail closed: if time can't be counted the call must not keep running.
        if (!r) return { allowed: false, usage: last.usage };
        last = { allowed: r.allowed, usage: r.usage };
        emit({ type: "app.coach.usage", live: r.usage });
        if (!r.allowed) break;
      }
      return last;
    },
    caption(role, text) {
      if (line && line.role !== role) flushLine();
      line ??= { role, text: "" };
      line.text += text;
      if (line.text.length > 15000) flushLine();
    },
    flush() { flushLine(); return queue; },
    async answer({ messages, correlation, signal, consumeInput }) {
      if (!seeded) { seeded = true; messages.unshift(...turn.past.map(m => ({ role: m.role, content: m.content }))); }
      await cardStatus(messages);
      let tokens = 0;
      try {
        for (let step = 0; step < MAX_STEPS; step++) {
          signal.throwIfAborted();
          consumeInput();
          const { output, tokens: used } = await respond({ instructions: `${turn.system}\n${LIVE_CALL_RULE}`, input: messages, signal, correlation, apiKey: deps.aiKey });
          tokens += used;
          for (const item of output) {
            if (item.type !== "message" && item.type !== "reasoning" && item.type !== "function_call") throw new Error("Unsupported backend output");
            messages.push(item);
          }
          const calls = output.filter(item => item.type === "function_call");
          if (!calls.length) {
            const text = output.flatMap(item => item.type === "message" ? item.content.flatMap(part => part.type === "output_text" ? [part.text] : []) : []).join("\n").trim();
            if (!text) throw new Error("The backend response had no answer");
            return text;
          }
          signal.throwIfAborted();
          // Lookups asked for together run together; results go back in the order they were asked.
          const results = await Promise.all(calls.map(async call => {
            if (!(tools as string[]).includes(call.name)) return { error: "Unknown tool." } as unknown;
            let input: unknown;
            try { input = JSON.parse(call.arguments); } catch { input = undefined; }
            // Runs as the signed-in member; every write still waits for their Confirm tap on the card.
            return runCoachTool(ctx, call.name as CoachToolName, input);
          }));
          calls.forEach((call, i) => { messages.push({ type: "function_call_output", call_id: call.call_id, output: JSON.stringify(results[i]) }); });
          // The card is sent to the member's screen without holding up the spoken reply.
          void postCards().catch(() => {});
          // A prepared food card is read out straight from what the tool returned, skipping a second thinking step.
          const spoken = foodCardReply(calls.map(c => c.name), results);
          if (spoken) { messages.push({ role: "assistant", content: spoken }); return spoken; }
        }
        throw new Error("The backend task exceeded its step limit");
      } finally {
        // Bookkeeping never delays the answer the member is waiting to hear.
        void postCards().catch(() => {});
        if (tokens > 0) void db.rpc("add_coach_tokens", { _tokens: Math.round(tokens) }).then(() => {}, () => {});
      }
    },
  } };
}

import process from "node:process";

import { connectLive, GatewayError, type LiveCommand, type LiveEvent, type LiveModel } from "@lovable.dev/ai-gateway";
import { LIVE_CALL_MAX_SECONDS, type CallErrorCode } from "./coach-chat";
import { LIVE_MIN_SECONDS, LIVE_MODEL, LIVE_VOICE, authorizeLiveCaller, liveGoodbye, openCoachCall, type CoachCall, type CoachInput } from "./coach-live.server";

/**
 * Live "Talk to coach" calls. The browser keeps one WebSocket open to this relay for the whole call;
 * the relay holds the voice service's control connection, and sound travels straight between the
 * phone and the voice service. No audio passes through or is stored by this app: only the captions
 * are saved, as ordinary coach chat messages.
 */
/** Read once when the connection is accepted: later messages run outside that request, where settings may not be readable. */
export type LiveConfig = { liveModel: LiveModel; usdaKey?: string | undefined; aiKey?: string | undefined; supabaseUrl?: string | undefined; supabaseKey?: string | undefined };

export type LiveSocket = {
  readonly readyState: number;
  send(data: string): void;
  close(code?: number, reason?: string): void;
  onMessage(handler: (data: unknown) => void): void;
  onClose(handler: () => void): void;
  onError(handler: () => void): void;
};
export type LiveExecutionContext = { waitUntil(task: Promise<unknown>): void };
/** Swapped in tests; production uses the real voice service, sign-in check and coach. */
export type LiveDeps = { connect: typeof connectLive; authorize: typeof authorizeLiveCaller; open: typeof openCoachCall; now: () => number };
const realDeps: LiveDeps = { connect: connectLive, authorize: authorizeLiveCaller, open: openCoachCall, now: () => Date.now() };

type WorkerSocket = WebSocket & { accept(): void };
declare const WebSocketPair: { new (): { 0: WorkerSocket; 1: WorkerSocket } };
type Transcript = { role: "user" | "assistant"; text: string; start_ms: number; end_ms: number; listeningSound: boolean };
type ProviderEvent = LiveEvent<LiveConfig["liveModel"]>;
type DelegationEvent = Extract<ProviderEvent, { type: "session.delegation.created" }>;
type VoiceSession = Awaited<ReturnType<typeof connectLive>>;

export function getLiveConfig(): LiveConfig {
  const key = process.env["LOVABLE_API_KEY"];
  if (!key) throw new Error("Missing Live relay configuration");
  return { liveModel: LIVE_MODEL, usdaKey: process.env["USDA_API_KEY"], aiKey: key, supabaseUrl: process.env["SUPABASE_URL"], supabaseKey: process.env["SUPABASE_PUBLISHABLE_KEY"] };
}

export function validateLiveUpgrade(request: Request, options: { allowMissingOrigin?: boolean } = {}): Response | null {
  const origin = request.headers.get("origin");
  if (origin === null ? !options.allowMissingOrigin : origin !== new URL(request.url).origin) {
    return new Response("Voice connection origin rejected", { status: 403 });
  }
  if (request.method !== "GET" || request.headers.get("upgrade")?.toLowerCase() !== "websocket") {
    return new Response("WebSocket required", { status: 426 });
  }
  return null;
}

function workerSocket(socket: WorkerSocket): LiveSocket {
  return {
    get readyState() { return socket.readyState; },
    send: (data) => socket.send(data),
    close: (code, reason) => socket.close(code, reason),
    onMessage: (handler) => socket.addEventListener("message", (event) => handler(event.data)),
    onClose: (handler) => socket.addEventListener("close", handler),
    onError: (handler) => socket.addEventListener("error", handler),
  };
}

export function handleLiveRequest(request: Request): Response {
  const waitUntil = (request as Request & Partial<LiveExecutionContext>).waitUntil;
  if (!waitUntil) return new Response("Live runtime unavailable", { status: 503 });
  const config = getLiveConfig();
  const rejected = validateLiveUpgrade(request);
  if (rejected) return rejected;
  const pair = new WebSocketPair();
  pair[1].accept();
  bindLiveConnection(workerSocket(pair[1]), config, { waitUntil });
  const response: ResponseInit & { webSocket: WebSocket } = { status: 101, webSocket: pair[0] };
  return new Response(null, response);
}

function isListeningSound(text: string) {
  const normalized = text.toLowerCase().replace(/[\s\p{Pd}]/gu, "");
  return /^(?:m+hm+|uhhuh)[.,!]*$/.test(normalized);
}

function* commentaryChunks(content: string) {
  const encoder = new TextEncoder();
  let chunk = "";
  let bytes = 0;
  for (const [word] of content.matchAll(/\S+\s*|\s+/gu)) {
    // Chunks stay well inside the provider's per-append size limit.
    if (chunk && bytes + encoder.encode(word).length > 480) {
      yield chunk;
      chunk = "";
      bytes = 0;
    }
    for (const character of word) {
      const size = encoder.encode(character).length;
      if (bytes + size > 480) {
        yield chunk;
        chunk = "";
        bytes = 0;
      }
      chunk += character;
      bytes += size;
    }
  }
  if (chunk) yield chunk;
}

export function bindLiveConnection(browser: LiveSocket, configuration: LiveConfig, execution: LiveExecutionContext, deps: LiveDeps = realDeps): void {
  const config = { ...configuration };
  const runID = crypto.randomUUID();
  const setupAbort = new AbortController();
  let gateway: VoiceSession | undefined;
  let coach: CoachCall | undefined;
  let sessionID: string | undefined;
  let starting = false;
  let closing = false;
  let finished = false;
  let revision = 0;
  let task: AbortController | undefined;
  const pendingDelegations: Array<{ event: DelegationEvent }> = [];
  let completedDelegation: (typeof pendingDelegations)[number] | undefined;
  const backendMessages: CoachInput[] = [];
  let transcriptCursor = 0;
  let restartTimer: ReturnType<typeof setTimeout> | undefined;
  let browserReady = false;
  let greetingRequested = false;
  let greetingCommand: { id: string; type: "instructions" | "commentary" } | undefined;
  let greetingTimer: ReturnType<typeof setTimeout> | undefined;
  // Call time: counted from the moment the voice session exists, in the database, every few seconds.
  let startedAt: number | undefined, endedAt: number | undefined, charged = 0, counting = false;
  let meter: ReturnType<typeof setInterval> | undefined, goodbyeTimer: ReturnType<typeof setTimeout> | undefined, ending = false;
  const startTimer = setTimeout(() => { fail("start_failed"); }, 5000);
  const transcripts: Transcript[] = [];
  const delegations = new Set<string>();

  function emit(event: object) {
    if (browser.readyState !== 1) return;
    try { browser.send(JSON.stringify(event)); } catch { stop(); }
  }
  /** Members only ever get a code, which the app turns into its own friendly wording. */
  function fail(code: CallErrorCode, extra: object = {}) {
    emit({ type: "app.error", code, ...extra });
    stop();
  }

  function close(socket?: LiveSocket) {
    if (!socket || socket.readyState === 3) return;
    try { socket.close(1000, "Call ended"); } catch { return; }
  }

  function clearGreeting() {
    clearTimeout(greetingTimer);
    greetingCommand = undefined;
  }

  function requestGreeting() {
    const content = (coach?.opening ?? "").trim();
    if (!content || !browserReady || !sessionID || greetingRequested || closing) return;
    greetingRequested = true;
    if (new TextEncoder().encode(content).length > 480) {
      emit({ type: "app.greeting.error" });
      return;
    }
    greetingCommand = { id: crypto.randomUUID(), type: "instructions" };
    greetingTimer = setTimeout(() => { clearGreeting(); emit({ type: "app.greeting.error" }); }, 10_000);
    sendGateway({ type: "session.instructions.append", event_id: greetingCommand.id, delegation_id: null, content });
  }

  function discardPendingWork() {
    pendingDelegations.length = 0;
    completedDelegation = undefined;
    clearTimeout(restartTimer);
    task?.abort();
  }

  /** Counts any call time not yet counted. Returns false once today's limit is reached. */
  async function count(): Promise<boolean> {
    if (!coach || startedAt === undefined || counting) return true;
    const elapsed = Math.floor(((endedAt ?? deps.now()) - startedAt) / 1000);
    const due = Math.max(elapsed, LIVE_MIN_SECONDS) - charged;
    if (due <= 0) return true;
    counting = true;
    charged += due;
    try { return (await coach.charge(due)).allowed; } catch { return false; } finally { counting = false; }
  }
  function tick() {
    if (closing || ending || startedAt === undefined) return;
    if (deps.now() - startedAt >= LIVE_CALL_MAX_SECONDS * 1000) return endWithGoodbye("call_limit");
    void count().then((allowed) => { if (!allowed) endWithGoodbye("daily_limit"); });
  }
  /** Time is up: tell the member on screen, let the coach say a short goodbye, then hang up. */
  function endWithGoodbye(reason: "daily_limit" | "call_limit") {
    if (closing || ending) return;
    ending = true;
    discardPendingWork();
    emit({ type: "app.coach.ended", reason });
    sendGateway({ type: "session.commentary.append", event_id: crypto.randomUUID(), delegation_id: null, content: liveGoodbye[reason] });
    goodbyeTimer = setTimeout(stop, 7000);
  }
  /** Runs once when the call is over: the last seconds are counted and the last words saved. */
  function settle() {
    clearInterval(meter);
    clearTimeout(goodbyeTimer);
    endedAt ??= deps.now();
    const call = coach;
    if (call) execution.waitUntil((async () => { while (counting) await new Promise((r) => setTimeout(r, 50)); await count(); await call.flush(); })().catch(() => {}));
  }

  function finish() {
    if (finished) return;
    finished = closing = true;
    clearTimeout(startTimer);
    clearTimeout(restartTimer);
    clearGreeting();
    discardPendingWork();
    setupAbort.abort();
    settle();
    if (gateway) execution.waitUntil(gateway.close());
    close(browser);
  }

  function stop() {
    if (closing) return;
    closing = true;
    endedAt ??= deps.now();
    discardPendingWork();
    // Save what was said so far now, while the member's screen can still be told about it.
    if (coach) execution.waitUntil(coach.flush());
    clearTimeout(startTimer);
    clearInterval(meter);
    clearTimeout(goodbyeTimer);
    clearGreeting();
    if (gateway) execution.waitUntil(gateway.close());
    else finish();
  }

  function sendGateway(event: LiveCommand<LiveConfig["liveModel"]>) {
    if (!gateway || closing) return;
    execution.waitUntil(gateway.send(event).catch(() => { fail("lost"); }));
  }

  function scheduleDelegation() {
    clearTimeout(restartTimer);
    if (closing || ending || task || pendingDelegations.length === 0) return;
    restartTimer = setTimeout(() => void runDelegation(), 300);
  }

  function deliverResult(delegationID: string, answer: string) {
    if (closing || ending) return;
    if (!gateway) return stop();
    try {
      for (const content of commentaryChunks(answer)) {
        sendGateway({ type: "session.commentary.append", event_id: crypto.randomUUID(), delegation_id: delegationID, content });
      }
      completedDelegation = pendingDelegations.shift();
    } catch { stop(); }
  }

  async function runDelegation() {
    const pending = pendingDelegations[0];
    const event = pending?.event;
    const id = event?.delegation?.id;
    if (!pending || !event || !id || !sessionID || !coach || closing || ending || task) return;
    if (!transcripts.some(({ role, text }) => role === "user" && text.trim())) return;
    const controller = new AbortController();
    task = controller;
    let taskRevision = revision;
    emit({ type: "app.delegation.pending", delegation_id: id });
    try {
      const answer = await coach.answer({
        messages: backendMessages,
        correlation: { runID, sessionID, delegationID: id },
        signal: controller.signal,
        consumeInput: () => {
          const updates = transcripts.slice(transcriptCursor);
          backendMessages.push(...updates.map(({ role, text }) => ({ role, content: text })));
          transcriptCursor = transcripts.length;
          taskRevision = revision;
        },
      });
      if (closing || controller.signal.aborted) return;
      if (taskRevision !== revision) return;
      deliverResult(id, answer.trim());
    } catch {
      if (closing || controller.signal.aborted) return;
      backendMessages.push({ role: "assistant", content: "The backend attempt failed. Completed tool results remain valid; nothing else was prepared or saved." });
      if (taskRevision !== revision) return;
      deliverResult(id, "The app could not finish that just now and nothing was saved. Tell the member, and ask whether they want to try again.");
    } finally {
      if (task === controller) task = undefined;
      emit({ type: "app.delegation.done", delegation_id: id });
      scheduleDelegation();
    }
  }

  function queueDelegation(event: DelegationEvent) {
    pendingDelegations.push({ event });
    scheduleDelegation();
  }

  function receiveGateway(event: ProviderEvent) {
    try {
      if (browser.readyState === 1) browser.send(JSON.stringify(event));
      // Captions become chat history, including words that arrive while the call is hanging up.
      // This is text from the voice service; the relay never receives audio.
      if ((event.type === "session.input_transcript.delta" || event.type === "session.output_transcript.delta") && event.delta?.trim()) {
        coach?.caption(event.type === "session.input_transcript.delta" ? "user" : "assistant", event.delta);
      }
      if (event.type === "session.closed") return finish();
      if (event.type === "gateway.session.closing" || event.type === "gateway.error") return stop();
      if (closing) return;
      if (event.type === "gateway.session.created") {
        sessionID = event.session?.id;
        startedAt = deps.now();
        meter = setInterval(tick, 5000);
        tick();
        requestGreeting();
      }
      if (greetingCommand && event.type === `session.${greetingCommand.type}.appended` && "client_event_id" in event && event.client_event_id === greetingCommand.id) {
        if (greetingCommand.type === "instructions") {
          greetingCommand = { id: crypto.randomUUID(), type: "commentary" };
          sendGateway({ type: "session.commentary.append", event_id: greetingCommand.id, delegation_id: null, content: "Begin the conversation now, following the instructions provided." });
        } else {
          clearGreeting();
          emit({ type: "app.greeting.accepted" });
        }
      } else if (greetingCommand && event.type === "error" && event.error?.client_event_id === greetingCommand.id) {
        clearGreeting();
        emit({ type: "app.greeting.error" });
      }
      if (event.type === "session.input_transcript.delta" || event.type === "session.output_transcript.delta") {
        const role = event.type === "session.input_transcript.delta" ? "user" : "assistant";
        if (!event.delta?.trim()) return;
        if (ending) return;
        const listeningSound = role === "user" && Boolean(task) && isListeningSound(event.delta);
        transcripts.push({ role, text: event.delta, start_ms: event.start_ms ?? 0, end_ms: event.end_ms ?? 0, listeningSound });
        if (listeningSound) return;
        if (role === "user") {
          revision++;
          const offset = completedDelegation?.event.offset_ms;
          // Live has no transcript watermark; completed handoffs can receive late context.
          if (
            pendingDelegations.length === 0 && completedDelegation &&
            typeof offset === "number" && Number.isFinite(offset) && offset >= 0 &&
            typeof event.start_ms === "number" && Number.isFinite(event.start_ms) && event.start_ms >= 0 && event.start_ms <= offset
          ) {
            pendingDelegations.push(completedDelegation);
            completedDelegation = undefined;
          }
        }
        scheduleDelegation();
      } else if (event.type === "session.delegation.created") {
        const id = event.delegation?.id;
        if (id && event.delegation?.target === "client" && !delegations.has(id)) {
          delegations.add(id);
          queueDelegation(event);
        }
      }
    } catch { fail("lost"); }
  }

  async function startSession(sdp: string, token: unknown) {
    if (closing || browser.readyState !== 1) return;
    clearTimeout(startTimer);
    // Sign-in, coaching access and today's remaining call time are all checked before the voice service is contacted.
    const caller = await deps.authorize(token, { url: config.supabaseUrl, key: config.supabaseKey });
    if (!caller) return fail("signed_out");
    const opened = await deps.open({ ...caller, now: new Date(deps.now()), emit, usdaKey: config.usdaKey, aiKey: config.aiKey });
    if (!opened.ok) return fail(opened.code, opened.usage ? { live: opened.usage } : {});
    if (closing || browser.readyState !== 1) return;
    coach = opened.call;
    const accepted = await deps.connect(
      {
        type: "session.start",
        session: { model: config.liveModel, instructions: coach.instructions, audio: { output: { voice: LIVE_VOICE } }, delegation: { type: "client" } },
        transport: { type: "webrtc", sdp },
      },
      { ...(config.aiKey ? { apiKey: config.aiKey } : {}), signal: setupAbort.signal, runId: runID },
    );
    if (closing || browser.readyState !== 1) {
      execution.waitUntil(accepted.close());
      return;
    }
    gateway = accepted;
    execution.waitUntil(
      (async () => {
        try {
          for await (const event of accepted) receiveGateway(event);
        } catch {
          if (!closing) emit({ type: "app.error", code: "lost" });
        } finally {
          finish();
        }
      })(),
    );
  }

  browser.onMessage((data) => {
    try {
      if (typeof data !== "string" || data.length > 64 * 1024) throw new Error("Invalid client message");
      const event = JSON.parse(data);
      if (event.type === "session.close") return stop();
      if (closing) return;
      if (!gateway) {
        if (starting || event.type !== "app.start" || typeof event.sdp !== "string" || !event.sdp.trim()) throw new Error("Voice startup message required");
        starting = true;
        execution.waitUntil(
          startSession(event.sdp, event.token).catch((error) => {
            if (!closing) console.error("live call could not start", error instanceof GatewayError ? error.code : "error");
            fail(error instanceof GatewayError && error.httpStatus === 402 ? "credits" : "start_failed");
          }),
        );
        return;
      }
      if (event.type === "app.ready") {
        browserReady = true;
        requestGreeting();
        return;
      }
      if (event.type !== "gateway.heartbeat") throw new Error("Unsupported client event");
      sendGateway({ type: "gateway.heartbeat" });
    } catch { fail(gateway ? "lost" : "start_failed"); }
  });
  browser.onClose(stop);
  browser.onError(stop);
}

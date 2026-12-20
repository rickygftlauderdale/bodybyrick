import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const { api, auth } = vi.hoisted(() => ({
  api: { getCoachChat: vi.fn(), coachChat: vi.fn(), confirmCoachAction: vi.fn(), transcribeCoachVoice: vi.fn(), speakCoachReply: vi.fn() },
  auth: { getSession: vi.fn(), refreshSession: vi.fn() },
}));
vi.mock("@tanstack/react-router", () => ({ Link: ({ children, to }: { children: React.ReactNode; to: string }) => <a href={to}>{children}</a> }));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/lib/coach-chat.functions", () => api);
vi.mock("@/integrations/supabase/client", () => ({ supabase: { auth } }));
vi.mock("@/components/AppShell", () => ({ Loading: () => null }));
vi.mock("@/lib/me", () => ({ useMe: () => ({ data: { id: "m1", name: "Rosa Test", unit: "lb" } }), fmtDate: (d: string) => d }));
import { CoachChat } from "@/components/CoachChat";
import { MIC_DENIED, callMessages } from "@/lib/coach-chat";

const zero = { calories: 0, protein: 0, carbs: 0, fat: 0 }, none = { calories: null, protein: null, carbs: null, fat: null };
const state = (live = { used: 120, limit: 900 }) => ({ messages: [], today: { date: "2026-12-17", totals: zero, targets: none, remaining: none, incomplete: false }, usage: { used: 2, limit: 60 }, voice: { used: 0, limit: 40 }, live });
const say = callMessages(15);

const track = { stop: vi.fn(), enabled: true, addEventListener: vi.fn() };
class FakeChannel extends EventTarget { readyState = "connecting"; close = vi.fn(); }
class FakePeer extends EventTarget {
  static made: FakePeer[] = [];
  connectionState = "new"; iceGatheringState = "complete"; localDescription = { sdp: "offer-sdp" }; channel = new FakeChannel();
  addTrack = vi.fn(); close = vi.fn(); setRemoteDescription = vi.fn(async () => {}); setLocalDescription = vi.fn(async () => {});
  constructor() { super(); FakePeer.made.push(this); }
  createDataChannel() { return this.channel; }
  async createOffer() { return { type: "offer", sdp: "offer-sdp" }; }
}
class FakeSocket {
  static OPEN = 1; static made: FakeSocket[] = [];
  readyState = 0; sent: Record<string, unknown>[] = [];
  onopen: (() => void) | null = null; onmessage: ((e: { data: string }) => void) | null = null; onerror: (() => void) | null = null; onclose: (() => void) | null = null;
  constructor(readonly url: string) { FakeSocket.made.push(this); }
  send(data: string) {
    const event = JSON.parse(data) as Record<string, unknown>; this.sent.push(event);
    // The server confirms a hang-up with the final usage, as the real one does.
    if (event["type"] === "session.close") queueMicrotask(() => this.receive({ type: "session.closed", reason: "client_closed", usage: { seconds: 20 } }));
  }
  close() { if (this.readyState === 3) return; this.readyState = 3; this.onclose?.(); }
  open() { this.readyState = 1; this.onopen?.(); }
  receive(event: object) { this.onmessage?.({ data: JSON.stringify(event) }); }
}
let getUserMedia: ReturnType<typeof vi.fn>;
function device(impl: () => Promise<unknown> = async () => ({ getTracks: () => [track], getAudioTracks: () => [track] })) {
  getUserMedia = vi.fn(impl);
  Object.defineProperty(window, "isSecureContext", { value: true, configurable: true });
  Object.defineProperty(navigator, "mediaDevices", { value: { getUserMedia }, configurable: true });
  Object.assign(globalThis, { RTCPeerConnection: FakePeer, WebSocket: FakeSocket, MediaStream: class {} });
}
const setVisibility = (v: "hidden" | "visible") => { Object.defineProperty(document, "visibilityState", { value: v, configurable: true }); document.dispatchEvent(new Event("visibilitychange")); };
const open = async (live?: { used: number; limit: number }) => {
  api.getCoachChat.mockResolvedValue(state(live));
  const view = render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><CoachChat /></QueryClientProvider>);
  return { view, button: await screen.findByRole("button", { name: /Talk to coach/ }) };
};
/** Tap Talk to coach and let the fake phone, server and voice service connect. */
async function connect() {
  const { view, button } = await open();
  fireEvent.click(button);
  await waitFor(() => expect(FakeSocket.made).toHaveLength(1));
  const socket = FakeSocket.made[0]!, peer = FakePeer.made[0]!;
  await act(async () => {
    socket.open();
    socket.receive({ type: "gateway.session.created", session: { id: "s1" }, transport: { type: "webrtc", sdp: "answer-sdp" } });
    await Promise.resolve();
    peer.connectionState = "connected"; peer.channel.readyState = "open";
    peer.dispatchEvent(new Event("connectionstatechange"));
  });
  await screen.findByText(/On a call/);
  return { view, socket, peer };
}
const bar = () => screen.getByRole("region", { name: "Live call with your coach" });
afterEach(() => { cleanup(); setVisibility("visible"); });
beforeEach(() => {
  vi.clearAllMocks(); FakePeer.made = []; FakeSocket.made = []; device(); window.scrollTo = vi.fn();
  HTMLMediaElement.prototype.play = vi.fn(async () => {}); HTMLMediaElement.prototype.pause = vi.fn();
  auth.getSession.mockResolvedValue({ data: { session: { access_token: "member-token", expires_at: Date.now() / 1000 + 3600 } } });
});

describe("Talk to coach", () => {
  it("starts from the tap, signs the member in to the call, and shows a timer, captions and End call", async () => {
    const { button } = await open();
    fireEvent.click(button);
    // The microphone is asked for inside the tap itself, as iPhone requires.
    expect(getUserMedia).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("status")).toHaveTextContent("Calling your coach…");
    cleanup(); FakePeer.made = []; FakeSocket.made = [];
    const { socket } = await connect();
    expect(socket.url).toMatch(/\/api\/live$/);
    expect(socket.sent[0]).toEqual({ type: "app.start", sdp: "offer-sdp", token: "member-token" });
    expect(socket.sent.some(e => e["type"] === "app.ready")).toBe(true);
    expect(within(bar()).getByRole("status")).toHaveTextContent(/On a call · 0:0\d/);
    act(() => { socket.receive({ type: "session.output_transcript.delta", delta: "Hey Rosa, " }); socket.receive({ type: "session.output_transcript.delta", delta: "what did you eat?" }); socket.receive({ type: "session.input_transcript.delta", delta: "Two eggs." }); });
    const captions = within(bar()).getByLabelText("Live captions");
    expect(captions).toHaveTextContent("Coach: Hey Rosa, what did you eat?");
    expect(captions).toHaveTextContent("You: Two eggs.");
    expect(within(bar()).getByRole("button", { name: /End call/ })).toBeEnabled();
    // The voice-note microphone waits while a call is on; typing still works.
    expect(screen.getByRole("button", { name: "Record a voice note" })).toBeDisabled();
    expect(screen.getByLabelText("Message your AI coach")).toBeEnabled();
  });
  it("a spoken turn moves into the chat history, and a proposal shows a card that waits for Confirm", async () => {
    const { socket } = await connect();
    act(() => { socket.receive({ type: "session.input_transcript.delta", delta: "Log my protein bar." }); });
    const food = { id: null, name: "Protein bar", brand: "", source: "Custom", basis: "serving", values: { calories: 200, protein: 20, carbs: 22, fat: 7 }, portions: [], servingGrams: null, servingDescription: "bar" };
    act(() => {
      socket.receive({ type: "app.coach.message", caption: true, message: { id: "u1", role: "user", content: "Log my protein bar.", cards: [], created_at: "" } });
      socket.receive({ type: "app.coach.message", caption: false, message: { id: "a1", role: "assistant", content: "From our call — check this and tap Confirm to save it.", created_at: "", cards: [{ id: "c1", kind: "food_log", status: "pending", date: "2026-12-17", meal: "lunch", unresolved: [], rows: [{ food, amount: 1, unit: "serving", label: "Protein bar", calories: 200, protein: 20, carbs: 22, fat: 7, memberEstimate: false }] }] } });
    });
    const history = screen.getByRole("list", { name: "Conversation" });
    expect(history).toHaveTextContent("Log my protein bar.");
    expect(within(bar()).getByLabelText("Live captions")).not.toHaveTextContent("Log my protein bar.");
    const card = within(history).getByRole("article", { name: /Log to lunch/ });
    expect(card).toHaveTextContent("200 cal · 20g protein · 22g total carbs · 7g fat");
    expect(api.confirmCoachAction).not.toHaveBeenCalled();
    api.confirmCoachAction.mockResolvedValue({ cards: [], error: null, today: state().today });
    fireEvent.click(within(card).getByRole("button", { name: /Confirm/ }));
    await waitFor(() => expect(api.confirmCoachAction).toHaveBeenCalledWith({ data: { messageId: "a1", cardId: "c1", accept: true } }));
  });
  it("End call hangs up and frees the microphone", async () => {
    const { socket, peer } = await connect();
    fireEvent.click(within(bar()).getByRole("button", { name: /End call/ }));
    await screen.findByRole("button", { name: /Talk to coach/ });
    expect(socket.sent.at(-1)).toEqual({ type: "session.close" });
    expect(track.stop).toHaveBeenCalled(); expect(peer.close).toHaveBeenCalled();
    expect(screen.queryByRole("alert")).toBeNull();
  });
  it.each([
    ["locking the phone or switching apps", () => setVisibility("hidden")],
    ["leaving the page", () => window.dispatchEvent(new Event("pagehide"))],
  ])("%s ends the call and stops the microphone at once", async (_name, leave) => {
    const { socket, peer } = await connect();
    expect(track.stop).not.toHaveBeenCalled();
    act(() => { leave(); });
    // Both happen in the same instant the phone reports it, before any waiting.
    expect(track.stop).toHaveBeenCalled();
    expect(socket.sent.at(-1)).toEqual({ type: "session.close" });
    expect((await screen.findByRole("alert")).textContent).toBe(say.left);
    await screen.findByRole("button", { name: /Talk to coach/ });
    expect(peer.close).toHaveBeenCalled();
    // Coming back does not call again by itself: the member taps to start a new call.
    act(() => { setVisibility("visible"); });
    expect(FakeSocket.made).toHaveLength(1); expect(getUserMedia).toHaveBeenCalledTimes(1);
  });
  it("navigating to another screen ends the call and stops the microphone", async () => {
    const { view, socket } = await connect();
    view.unmount();
    expect(track.stop).toHaveBeenCalled();
    expect(socket.sent.at(-1)).toEqual({ type: "session.close" });
  });
  it("explains how to allow the microphone when access is blocked, without contacting the server", async () => {
    device(async () => { throw new DOMException("denied", "NotAllowedError"); });
    fireEvent.click((await open()).button);
    expect((await screen.findByRole("alert")).textContent).toBe(MIC_DENIED);
    expect(MIC_DENIED).toMatch(/Settings → Safari/);
    expect(FakeSocket.made).toHaveLength(0);
    expect(await screen.findByRole("button", { name: /Talk to coach/ })).toBeEnabled();
  });
  it("says so when there is no microphone or the browser can't make calls", async () => {
    device(async () => { throw new DOMException("none", "NotFoundError"); });
    fireEvent.click((await open()).button);
    expect((await screen.findByRole("alert")).textContent).toBe(say.no_mic);
    cleanup();
    (globalThis as { RTCPeerConnection?: unknown }).RTCPeerConnection = undefined;
    fireEvent.click((await open()).button);
    expect((await screen.findByRole("alert")).textContent).toBe(say.unsupported);
    expect(FakeSocket.made).toHaveLength(0);
  });
  it("a call that can't connect shows a friendly message and is never retried by itself", async () => {
    fireEvent.click((await open()).button);
    await waitFor(() => expect(FakeSocket.made).toHaveLength(1));
    act(() => { FakeSocket.made[0]!.onerror?.(); });
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe(say.start_failed);
    expect(alert.textContent).not.toMatch(/socket|webrtc|error|\d{3}/i);
    expect(track.stop).toHaveBeenCalled();
    await screen.findByRole("button", { name: /Talk to coach/ });
    await new Promise(r => setTimeout(r, 300));
    expect(FakeSocket.made).toHaveLength(1); expect(getUserMedia).toHaveBeenCalledTimes(1);
  });
  it("a connection lost mid-call says so and waits for a new tap", async () => {
    const { socket } = await connect();
    act(() => { socket.close(); });
    expect((await screen.findByRole("alert")).textContent).toBe(say.lost);
    expect(track.stop).toHaveBeenCalled();
    expect(FakeSocket.made).toHaveLength(1);
  });
  it("shows the server's reason in plain words when the member has no access", async () => {
    fireEvent.click((await open()).button);
    await waitFor(() => expect(FakeSocket.made).toHaveLength(1));
    act(() => { FakeSocket.made[0]!.open(); FakeSocket.made[0]!.receive({ type: "app.error", code: "access", error: { message: "raw detail 403" } }); });
    expect((await screen.findByRole("alert")).textContent).toBe(say.access);
  });
  it("when today's time runs out mid-call the message says so and the button is off for the day, while typing still works", async () => {
    const { socket } = await connect();
    act(() => { socket.receive({ type: "app.coach.usage", live: { used: 900, limit: 900 } }); socket.receive({ type: "app.coach.ended", reason: "daily_limit" }); });
    expect((await screen.findByRole("alert")).textContent).toBe(say.daily_limit);
    expect(say.daily_limit).toContain("15 minutes");
    api.getCoachChat.mockResolvedValue(state({ used: 900, limit: 900 }));
    act(() => { socket.receive({ type: "session.closed", reason: "client_closed", usage: { seconds: 30 } }); });
    const button = await screen.findByRole("button", { name: /Talk to coach/ });
    expect(button).toBeDisabled(); expect(button).toHaveTextContent("today's call time is used");
    expect(screen.getByLabelText("Message your AI coach")).toBeEnabled();
    expect(screen.getByRole("alert").textContent).toBe(say.daily_limit);
  });
  it("opens with the button off when the day's call time is already used", async () => {
    const { button } = await open({ used: 900, limit: 900 });
    expect(button).toBeDisabled();
    expect(screen.getByText(/0 of 15 call min left/)).toBeTruthy();
    expect(screen.getByLabelText("Message your AI coach")).toBeEnabled();
  });
});

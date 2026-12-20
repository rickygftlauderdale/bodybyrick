import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const { api } = vi.hoisted(() => ({ api: { getCoachChat: vi.fn(), coachChat: vi.fn(), confirmCoachAction: vi.fn(), transcribeCoachVoice: vi.fn(), speakCoachReply: vi.fn() } }));
vi.mock("@tanstack/react-router", () => ({ Link: ({ children, to }: { children: React.ReactNode; to: string }) => <a href={to}>{children}</a> }));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/lib/coach-chat.functions", () => api);
vi.mock("@/components/AppShell", () => ({ Loading: () => null }));
vi.mock("@/lib/me", () => ({ useMe: () => ({ data: { id: "m1", name: "Rosa Test", unit: "lb" } }), fmtDate: (d: string) => d }));
import { CoachChat } from "@/components/CoachChat";
import { VOICE_NETWORK_ERROR, voiceMessages } from "@/lib/coach-chat";

const zero = { calories: 0, protein: 0, carbs: 0, fat: 0 }, none = { calories: null, protein: null, carbs: null, fat: null };
const state = (voice = { used: 0, limit: 40 }) => ({ messages: [], today: { date: "2026-12-17", totals: zero, targets: none, remaining: none, incomplete: false }, usage: { used: 2, limit: 60 }, voice, live: { used: 0, limit: 900 } });
const tracks = [{ stop: vi.fn() }];
let recorded: Blob[] = [];
class FakeRecorder {
  static isTypeSupported = () => true; state = "inactive"; mimeType = "audio/mp4";
  ondataavailable: ((e: { data: Blob }) => void) | null = null; onstop: (() => void) | null = null;
  start() { this.state = "recording"; }
  stop() { this.state = "inactive"; const data = new Blob([new Uint8Array(2048)], { type: "audio/mp4" }); recorded.push(data); this.ondataavailable?.({ data }); this.onstop?.(); }
}
function mic(impl: () => Promise<unknown> = async () => ({ getTracks: () => tracks })) {
  Object.defineProperty(window, "isSecureContext", { value: true, configurable: true });
  Object.defineProperty(navigator, "mediaDevices", { value: { getUserMedia: vi.fn(impl) }, configurable: true });
  (globalThis as { MediaRecorder?: unknown }).MediaRecorder = FakeRecorder;
}
const open = async (voice?: { used: number; limit: number }) => {
  api.getCoachChat.mockResolvedValue(state(voice));
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><CoachChat /></QueryClientProvider>);
  return screen.findByRole("button", { name: "Record a voice note" });
};
const record = async () => { fireEvent.click(await open()); fireEvent.click(await screen.findByRole("button", { name: "Stop recording" })); };
const box = () => screen.getByLabelText("Message your AI coach") as HTMLTextAreaElement;
afterEach(cleanup);
beforeEach(() => { vi.clearAllMocks(); recorded = []; mic(); window.scrollTo = vi.fn(); });

describe("coach chat voice notes", () => {
  it("puts the transcript in the input box to edit, and sends nothing until the member taps Send", async () => {
    api.transcribeCoachVoice.mockResolvedValue({ ok: true, transcript: "two eggs and toast", voice: { used: 1, limit: 40 } });
    api.coachChat.mockResolvedValue({ ok: true, messages: [], today: state().today, usage: { used: 3, limit: 60 } });
    await record();
    await waitFor(() => expect(box().value).toBe("two eggs and toast"));
    expect(api.transcribeCoachVoice).toHaveBeenCalledWith({ data: { mime: "audio/mp4", data: expect.any(String) } });
    expect(api.coachChat).not.toHaveBeenCalled();
    expect(screen.getByText(/1 of 40 voice notes/)).toBeTruthy();
    expect(tracks[0]!.stop).toHaveBeenCalled(); // microphone released
    fireEvent.change(box(), { target: { value: "two eggs and one slice of toast" } });
    fireEvent.click(screen.getByRole("button", { name: "Send message" }));
    await waitFor(() => expect(api.coachChat).toHaveBeenCalledWith({ data: { message: "two eggs and one slice of toast", voice: true } }));
  });
  it("a typed message is sent exactly as before, without the voice flag", async () => {
    api.coachChat.mockResolvedValue({ ok: true, messages: [], today: state().today, usage: { used: 3, limit: 60 } });
    await open();
    fireEvent.change(box(), { target: { value: "what's left today?" } });
    fireEvent.click(screen.getByRole("button", { name: "Send message" }));
    await waitFor(() => expect(api.coachChat).toHaveBeenCalledWith({ data: { message: "what's left today?" } }));
  });
  it("shows a friendly message when transcription fails and keeps what was typed", async () => {
    api.transcribeCoachVoice.mockResolvedValue({ ok: false, code: "ai", message: voiceMessages(40).ai, voice: { used: 1, limit: 40 } });
    fireEvent.click(await open());
    fireEvent.click(await screen.findByRole("button", { name: "Stop recording" }));
    expect((await screen.findByRole("alert")).textContent).toBe("I couldn't turn that recording into text just now. Try again, or type your message.");
    expect(box().value).toBe(""); expect(api.coachChat).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Record a voice note" })).toBeEnabled();
  });
  it("shows a friendly message when the voice note can't reach the server", async () => {
    api.transcribeCoachVoice.mockRejectedValue(new Error("Failed to fetch: 500 internal"));
    await record();
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe(VOICE_NETWORK_ERROR); expect(alert.textContent).not.toMatch(/500|fetch/i);
  });
  it("explains how to allow the microphone when access is blocked", async () => {
    mic(async () => { throw new DOMException("denied", "NotAllowedError"); });
    fireEvent.click(await open());
    expect((await screen.findByRole("alert")).textContent).toMatch(/Microphone access is off/);
    expect(api.transcribeCoachVoice).not.toHaveBeenCalled();
  });
  it("says so when the phone has no microphone, and when the browser can't record at all", async () => {
    mic(async () => { throw new DOMException("none", "NotFoundError"); });
    fireEvent.click(await open());
    expect((await screen.findByRole("alert")).textContent).toMatch(/No microphone was found/);
    cleanup();
    (globalThis as { MediaRecorder?: unknown }).MediaRecorder = undefined;
    fireEvent.click(await open());
    expect((await screen.findByRole("alert")).textContent).toMatch(/aren't supported in this browser/);
    expect(api.transcribeCoachVoice).not.toHaveBeenCalled();
  });
  it("recovers when the phone cuts the recording off mid-take", async () => {
    let made: FakeRecorder | undefined;
    (globalThis as { MediaRecorder?: unknown }).MediaRecorder = class extends FakeRecorder { constructor() { super(); made = this; } };
    fireEvent.click(await open());
    await screen.findByRole("button", { name: "Stop recording" });
    (made as unknown as { onerror: () => void }).onerror();
    expect((await screen.findByRole("alert")).textContent).toMatch(/stopped unexpectedly/);
    expect(screen.getByRole("button", { name: "Record a voice note" })).toBeEnabled();
    expect(tracks[0]!.stop).toHaveBeenCalled(); expect(api.transcribeCoachVoice).not.toHaveBeenCalled();
  });
  it("read-aloud is off by default, plays a reply once switched on, and explains a blocked playback", async () => {
    const play = vi.fn().mockResolvedValue(undefined);
    (globalThis as { Audio?: unknown }).Audio = class { src = ""; onended: (() => void) | null = null; play = play; pause = vi.fn(); };
    URL.createObjectURL = vi.fn(() => "blob:reply"); URL.revokeObjectURL = vi.fn();
    localStorage.removeItem("coach-read-aloud");
    const reply = (id: string) => ({ ok: true, messages: [{ id, role: "assistant", content: "Nice work.", cards: [], created_at: "2026-12-17T10:00:00Z" }], today: state().today, usage: { used: 3, limit: 60 } });
    api.coachChat.mockResolvedValueOnce(reply("a1")).mockResolvedValueOnce(reply("a2")).mockResolvedValueOnce(reply("a3"));
    api.speakCoachReply.mockResolvedValue({ ok: true, mime: "audio/wav", audio: btoa("RIFF") });
    await open();
    const say = async (t: string) => { fireEvent.change(box(), { target: { value: t } }); fireEvent.click(screen.getByRole("button", { name: "Send message" })); await waitFor(() => expect(box()).toBeEnabled()); };
    await say("hi"); await waitFor(() => expect(api.coachChat).toHaveBeenCalledTimes(1));
    expect(api.speakCoachReply).not.toHaveBeenCalled(); expect(play).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("switch"));
    expect(play).toHaveBeenCalledTimes(1); // unlocked inside the tap, as iPhone requires
    await say("again");
    await waitFor(() => expect(api.speakCoachReply).toHaveBeenCalledWith({ data: { messageId: "a2" } }));
    play.mockRejectedValue(new DOMException("blocked", "NotAllowedError"));
    await say("once more");
    expect((await screen.findByRole("alert")).textContent).toMatch(/couldn't be played out loud/);
  });
  it("stops recording the moment the member leaves the app, and keeps what was said", async () => {
    api.transcribeCoachVoice.mockResolvedValue({ ok: true, transcript: "chicken and rice", voice: { used: 1, limit: 40 } });
    fireEvent.click(await open());
    await screen.findByRole("button", { name: "Stop recording" });
    Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
    Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true });
    await waitFor(() => expect(box().value).toBe("chicken and rice"));
    expect(tracks[0]!.stop).toHaveBeenCalled(); // microphone released
    expect(screen.queryByRole("button", { name: "Stop recording" })).toBeNull();
    expect(api.coachChat).not.toHaveBeenCalled();
  });
  it("Cancel throws the recording away without sending it", async () => {
    fireEvent.click(await open());
    fireEvent.click(await screen.findByRole("button", { name: "Cancel" }));
    await screen.findByRole("button", { name: "Record a voice note" });
    expect(api.transcribeCoachVoice).not.toHaveBeenCalled();
  });
  it("turns the microphone off at the daily voice limit but still lets the member type", async () => {
    expect(await open({ used: 40, limit: 40 })).toBeDisabled();
    expect(screen.getByText(/voice notes used up for today/)).toBeTruthy();
    expect(box()).toBeEnabled();
  });
});

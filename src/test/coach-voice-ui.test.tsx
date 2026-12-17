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
const state = (voice = { used: 0, limit: 40 }) => ({ messages: [], today: { date: "2026-12-17", totals: zero, targets: none, remaining: none, incomplete: false }, usage: { used: 2, limit: 60 }, voice });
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

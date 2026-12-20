import { useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { speakCoachReply, transcribeCoachVoice } from "@/lib/coach-chat.functions";
import { VOICE_NETWORK_ERROR, type CoachUsage } from "@/lib/coach-chat";
import { MAX_AUDIO_BYTES, MAX_RECORD_SECONDS, blobToBase64, pickAudioType } from "@/lib/meal-scan";

const MIC_DENIED = "Microphone access is off. On iPhone: Settings → Safari (or this app) → Microphone → Allow, then reload this page.";
export type VoiceStage = "idle" | "recording" | "transcribing";
type Recording = { r: MediaRecorder; stream: MediaStream; timer: ReturnType<typeof setInterval>; auto: ReturnType<typeof setTimeout> };

/**
 * Records one voice note (same MediaRecorder flow as the meal scan) and turns it into text.
 * The clip is held only until it is sent; it is never kept in the browser or on the server.
 */
export function useVoiceNote(opts: { onTranscript: (text: string) => void; onError: (message: string) => void; onUsage: (voice: CoachUsage) => void }) {
  const transcribe = useServerFn(transcribeCoachVoice);
  const [stage, setStage] = useState<VoiceStage>("idle");
  const [seconds, setSeconds] = useState(0);
  const rec = useRef<Recording | null>(null);
  const release = () => { const c = rec.current; if (c) { clearInterval(c.timer); clearTimeout(c.auto); c.stream.getTracks().forEach(t => t.stop()); } rec.current = null; };
  useEffect(() => () => { const c = rec.current; if (c) { c.r.onstop = null; release(); } }, []);
  // Leaving the app (home screen, another app, locking the phone) ends the take: the microphone never stays on in the background.
  // What was already said is kept and turned into text, so nothing is lost.
  useEffect(() => {
    const leave = () => { const c = rec.current; if (c && c.r.state === "recording") c.r.stop(); };
    const hidden = () => { if (document.visibilityState === "hidden") leave(); };
    document.addEventListener("visibilitychange", hidden); window.addEventListener("pagehide", leave);
    return () => { document.removeEventListener("visibilitychange", hidden); window.removeEventListener("pagehide", leave); };
  }, []);
  async function send(blob: Blob) {
    setStage("transcribing");
    try {
      const r = await transcribe({ data: { mime: blob.type || "audio/mp4", data: await blobToBase64(blob) } });
      if (r.voice) opts.onUsage(r.voice);
      if (r.ok) opts.onTranscript(r.transcript); else opts.onError(r.message);
    } catch { opts.onError(VOICE_NETWORK_ERROR); }
    finally { setStage("idle"); }
  }
  async function start() {
    if (stage !== "idle") return;
    if (typeof window === "undefined" || !window.isSecureContext || !navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") { opts.onError("Voice notes aren't supported in this browser. Update Safari or Chrome, or type your message."); return; }
    let stream: MediaStream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); }
    catch (e) { opts.onError(e instanceof DOMException && (e.name === "NotAllowedError" || e.name === "SecurityError") ? MIC_DENIED : "No microphone was found. You can still type your message."); return; }
    const type = pickAudioType(); const chunks: Blob[] = [];
    const r = new MediaRecorder(stream, type ? { mimeType: type } : undefined);
    r.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
    r.onstop = () => {
      release();
      const blob = new Blob(chunks, { type: (r.mimeType || type || "audio/mp4").split(";")[0] ?? "audio/mp4" });
      chunks.length = 0;
      if (blob.size > MAX_AUDIO_BYTES) { opts.onError(`That recording is too long. Keep it under ${MAX_RECORD_SECONDS} seconds.`); setStage("idle"); return; }
      // Under 1 KB is an empty or instant take the transcriber can't read.
      if (blob.size < 1024) { opts.onError("I didn't catch that. Hold on a little longer and try again, or type your message."); setStage("idle"); return; }
      void send(blob);
    };
    // iPhone can cut the microphone mid-take (a call, Siri, switching apps): never leave the chat stuck on "Recording".
    r.onerror = () => { r.onstop = null; release(); chunks.length = 0; setStage("idle"); opts.onError("The recording stopped unexpectedly. Tap the microphone to try again, or type your message."); };
    stream.getTracks().forEach(t => { t.onended = () => { if (r.state === "recording") r.stop(); }; });
    try { r.start(); } catch { r.onstop = null; release(); opts.onError("The recording couldn't start. Close other apps using the microphone and try again, or type your message."); return; }
    setSeconds(0); setStage("recording");
    rec.current = { r, stream, timer: setInterval(() => setSeconds(s => s + 1), 1000), auto: setTimeout(() => { if (r.state === "recording") r.stop(); }, MAX_RECORD_SECONDS * 1000) };
  }
  function stop() { const c = rec.current; if (c && c.r.state === "recording") c.r.stop(); }
  function cancel() { const c = rec.current; if (c) { c.r.onstop = null; if (c.r.state === "recording") c.r.stop(); release(); } setStage("idle"); }
  return { stage, seconds, start, stop, cancel };
}

const KEY = "coach-read-aloud";
const SILENCE = "data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=";
/** "Read replies aloud": plays each new coach reply with the app's AI voice. Off by default; remembered on this device. */
export function useReadAloud(onError: (message: string) => void) {
  const speak = useServerFn(speakCoachReply);
  const [on, setOn] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const live = useRef(false), audio = useRef<HTMLAudioElement | null>(null), url = useRef<string | null>(null);
  const stop = () => { audio.current?.pause(); if (url.current) { URL.revokeObjectURL(url.current); url.current = null; } setSpeaking(false); };
  useEffect(() => { try { const saved = localStorage.getItem(KEY) === "1"; live.current = saved; setOn(saved); } catch { /* private mode */ } return () => { audio.current?.pause(); if (url.current) URL.revokeObjectURL(url.current); }; }, []);
  /** Call inside a tap: phones only let audio start later if it was first started by the member. */
  function prime() { if (!live.current) return; try { const a = audio.current ??= new Audio(); a.src = SILENCE; void a.play()?.catch(() => {}); } catch { /* no audio support */ } }
  function toggle() {
    const next = !live.current; live.current = next; setOn(next);
    try { localStorage.setItem(KEY, next ? "1" : "0"); } catch { /* private mode */ }
    if (next) prime(); else stop();
  }
  async function read(messageId: string) {
    if (!live.current) return;
    try {
      const r = await speak({ data: { messageId } });
      if (!live.current) return;
      if (!r.ok) { onError(r.message); return; }
      stop();
      const a = audio.current ??= new Audio();
      url.current = URL.createObjectURL(new Blob([Uint8Array.from(atob(r.audio), c => c.charCodeAt(0))], { type: r.mime }));
      a.onended = () => setSpeaking(false);
      a.src = url.current;
      await a.play(); setSpeaking(true);
    } catch { onError("That reply couldn't be played out loud. Switch Read replies aloud off and on, then send again."); }
  }
  return { on, speaking, toggle, prime, read, stop };
}

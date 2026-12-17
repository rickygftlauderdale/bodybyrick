import { generateSpeech, GatewayError } from "@lovable.dev/ai-gateway";
import { ScanError, transcribe } from "./meal-scan.server";
import { MAX_MESSAGE_CHARS, MAX_SPOKEN_CHARS, speechMessages, voiceMessages, type CoachUsage, type SpeechResult, type VoiceErrorCode, type VoiceNoteResult } from "./coach-chat";

/** Read-aloud model. Change it here only. */
export const COACH_SPEECH_MODEL = "google/gemini-3.1-flash-tts-preview";
const SPEECH_VOICE = "Kore";
const VOICE_HINTS = "A person talking to their fitness coach about food they ate, workouts, sets, reps, pounds, protein, calories, grams, ounces, cups, how they feel, and their plans.";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any;
type Gate = { allowed?: boolean; reason?: string; used?: number; limit?: number } | null;
const codes: readonly VoiceErrorCode[] = ["cap", "access", "nothing", "too_large", "unsupported", "credits", "rate", "ai"];

/**
 * One voice note to text. The clip lives only in this request's memory: it is sent to the
 * transcription model and dropped. Nothing about the audio is written to the database or storage.
 * The daily voice cap is counted in the database before any AI call.
 */
export async function runCoachVoice(input: { mime: string; bytes: Uint8Array }, deps: { db: Db; aiKey?: string | undefined; fetcher?: typeof fetch }): Promise<VoiceNoteResult> {
  const gate = await deps.db.rpc("consume_coach_voice_note");
  const g = gate.data as Gate;
  if (gate.error || !g) return { ok: false, code: "ai", message: voiceMessages(40).ai, voice: null };
  const voice: CoachUsage = { used: g.used ?? 0, limit: g.limit ?? 40 };
  const fail = (code: VoiceErrorCode): VoiceNoteResult => ({ ok: false, code, message: voiceMessages(voice.limit)[code], voice: code === "access" ? null : voice });
  if (!g.allowed) return fail(g.reason === "cap" ? "cap" : "access");
  if (!deps.aiKey) return fail("ai");
  try {
    const transcript = (await transcribe(input.bytes, input.mime, deps.aiKey, deps.fetcher, VOICE_HINTS)).slice(0, MAX_MESSAGE_CHARS).trim();
    return transcript ? { ok: true, transcript, voice } : fail("nothing");
  } catch (e) {
    const code = e instanceof ScanError ? e.code : "ai";
    if (!(e instanceof ScanError)) console.error("coach voice note failed");
    return fail((codes as readonly string[]).includes(code) ? code as VoiceErrorCode : "ai");
  }
}

/** Plain text a voice can read: no card notes, links or list symbols, cut at a sentence when long. */
export function spokenText(content: string): string {
  const clean = content.replace(/https?:\/\/\S+/g, "").replace(/[*_#`>|]+/g, "").replace(/\s+/g, " ").trim();
  if (clean.length <= MAX_SPOKEN_CHARS) return clean;
  const cut = clean.slice(0, MAX_SPOKEN_CHARS), end = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("? "), cut.lastIndexOf("! "));
  return (end > 200 ? cut.slice(0, end + 1) : cut).trim();
}
export type Speak = (text: string) => Promise<{ bytes: Uint8Array; mime: string }>;
/** Lovable AI Gateway text-to-speech. Server-only; the SDK reads the project's key itself. */
export const gatewaySpeak: Speak = async text => {
  const audio = await generateSpeech({
    model: COACH_SPEECH_MODEL,
    contents: [{ role: "user", parts: [{ text: `Read this aloud in a warm, encouraging coach's voice, exactly as written: ${text}` }] }],
    generationConfig: { responseModalities: ["AUDIO"], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: SPEECH_VOICE } } } },
  });
  return { bytes: new Uint8Array(await (await audio.blob()).arrayBuffer()), mime: audio.contentType.split(";")[0] || "audio/wav" };
};
function toBase64(bytes: Uint8Array): string {
  let out = "";
  for (let i = 0; i < bytes.length; i += 0x8000) out += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(out);
}
/**
 * Reads one of the member's own coach replies aloud. Only a reply already saved for this member can be spoken,
 * so the function can't be used to voice arbitrary text. The audio is returned to the browser and not stored.
 */
export async function runCoachSpeech(input: { messageId: string }, deps: { db: Db; userId: string; speak: Speak }): Promise<SpeechResult> {
  const row = await deps.db.from("coach_messages").select("content,role").eq("id", input.messageId).eq("user_id", deps.userId).eq("role", "assistant").maybeSingle();
  const text = row.data?.role === "assistant" && typeof row.data.content === "string" ? spokenText(row.data.content) : "";
  if (row.error || !text) return { ok: false, message: speechMessages.ai };
  const gate = await deps.db.rpc("consume_coach_speech");
  const g = gate.data as Gate;
  if (gate.error || !g) return { ok: false, message: speechMessages.ai };
  if (!g.allowed) return { ok: false, message: g.reason === "cap" ? speechMessages.cap(g.limit ?? 60) : speechMessages.access };
  try {
    const { bytes, mime } = await deps.speak(text);
    if (!bytes.length) return { ok: false, message: speechMessages.ai };
    return { ok: true, mime, audio: toBase64(bytes) };
  } catch (e) {
    console.error("coach speech failed", e instanceof GatewayError ? e.code : "error");
    return { ok: false, message: speechMessages.ai };
  }
}

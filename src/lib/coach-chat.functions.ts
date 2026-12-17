import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { MAX_MESSAGE_CHARS, voiceMessages, type SpeechResult, type VoiceNoteResult } from "./coach-chat";
import { AUDIO_TYPES, MAX_AUDIO_BYTES } from "./meal-scan";

/** Conversation, today's strip and usage for the signed-in member. */
export const getCoachChat = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  setResponseHeader("Cache-Control", "no-store");
  const { loadCoachChat } = await import("./coach-chat.server");
  return loadCoachChat({ db: context.supabase, userId: context.userId, now: new Date() });
});
/** One member message to the AI coach. The member is always the signed-in user. */
export const coachChat = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator(z.object({ message: z.string().trim().min(1).max(MAX_MESSAGE_CHARS), voice: z.boolean().optional() })).handler(async ({ data, context }) => {
  setResponseHeader("Cache-Control", "no-store");
  const { runCoachChat, gatewayGenerate } = await import("./coach-chat.server");
  return runCoachChat({ db: context.supabase, userId: context.userId, now: new Date(), generate: gatewayGenerate(process.env["LOVABLE_API_KEY"]), usdaKey: process.env["USDA_API_KEY"], aiKey: process.env["LOVABLE_API_KEY"] }, data.message, { voice: data.voice === true });
});
/** Member confirms or cancels a card the coach prepared. */
export const confirmCoachAction = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator(z.object({ messageId: z.string().uuid(), cardId: z.string().uuid(), accept: z.boolean() })).handler(async ({ data, context }) => {
  setResponseHeader("Cache-Control", "no-store");
  const { confirmCoachCard, loadCoachChat } = await import("./coach-chat.server");
  const base = { db: context.supabase, userId: context.userId, now: new Date() };
  const result = await confirmCoachCard(base, data);
  return { ...result, today: (await loadCoachChat(base)).today };
});
/** One voice note to text, for the member to edit before sending. Transcribed in memory only: the audio is never stored. */
export const transcribeCoachVoice = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator(z.object({ mime: z.string().max(100), data: z.string().max(Math.ceil(MAX_AUDIO_BYTES * 4 / 3) + 8) })).handler(async ({ data, context }): Promise<VoiceNoteResult> => {
  setResponseHeader("Cache-Control", "no-store");
  const say = voiceMessages(40), reject = (code: "unsupported" | "nothing" | "too_large"): VoiceNoteResult => ({ ok: false, code, message: say[code], voice: null });
  const mime = (data.mime.split(";")[0] ?? "").trim().toLowerCase();
  if (!AUDIO_TYPES.includes(mime)) return reject("unsupported");
  let bytes: Uint8Array;
  try { bytes = Uint8Array.from(atob(data.data), c => c.charCodeAt(0)); } catch { return reject("unsupported"); }
  if (!bytes.length) return reject("nothing");
  if (bytes.length > MAX_AUDIO_BYTES) return reject("too_large");
  const { runCoachVoice } = await import("./coach-voice.server");
  return runCoachVoice({ mime, bytes }, { db: context.supabase, aiKey: process.env["LOVABLE_API_KEY"] });
});
/** Reads one of the member's own coach replies aloud. The audio is generated on request and not stored. */
export const speakCoachReply = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator(z.object({ messageId: z.string().uuid() })).handler(async ({ data, context }): Promise<SpeechResult> => {
  setResponseHeader("Cache-Control", "no-store");
  const { runCoachSpeech, gatewaySpeak } = await import("./coach-voice.server");
  return runCoachSpeech(data, { db: context.supabase, userId: context.userId, speak: gatewaySpeak });
});

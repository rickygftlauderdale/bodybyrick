import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { MAX_MESSAGE_CHARS } from "./coach-chat";

/** Conversation, today's strip and usage for the signed-in member. */
export const getCoachChat = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  setResponseHeader("Cache-Control", "no-store");
  const { loadCoachChat } = await import("./coach-chat.server");
  return loadCoachChat({ db: context.supabase, userId: context.userId, now: new Date() });
});
/** One member message to the AI coach. The member is always the signed-in user. */
export const coachChat = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator(z.object({ message: z.string().trim().min(1).max(MAX_MESSAGE_CHARS) })).handler(async ({ data, context }) => {
  setResponseHeader("Cache-Control", "no-store");
  const { runCoachChat, gatewayGenerate } = await import("./coach-chat.server");
  return runCoachChat({ db: context.supabase, userId: context.userId, now: new Date(), generate: gatewayGenerate(process.env["LOVABLE_API_KEY"]), usdaKey: process.env["USDA_API_KEY"] }, data.message);
});
/** Member confirms or cancels a card the coach prepared. */
export const confirmCoachAction = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator(z.object({ messageId: z.string().uuid(), cardId: z.string().uuid(), accept: z.boolean() })).handler(async ({ data, context }) => {
  setResponseHeader("Cache-Control", "no-store");
  const { confirmCoachCard, loadCoachChat } = await import("./coach-chat.server");
  const base = { db: context.supabase, userId: context.userId, now: new Date() };
  const result = await confirmCoachCard(base, data);
  return { ...result, today: (await loadCoachChat(base)).today };
});

import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { AUDIO_TYPES, IMAGE_TYPES, MAX_AUDIO_BYTES, MAX_IMAGE_BYTES, scanMessages, type ScanResult } from "./meal-scan";
const input = z.object({ clientId: z.string().uuid(), kind: z.enum(["voice", "photo"]), mime: z.string().max(100), data: z.string().max(Math.ceil(MAX_AUDIO_BYTES * 4 / 3) + 8) });
/** Analyze a voice note or meal photo in memory only. Never stores media or writes diary rows. */
export const scanMeal = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator(input).handler(async ({ data, context }): Promise<ScanResult> => {
  setResponseHeader("Cache-Control", "no-store");
  if (data.clientId !== context.userId) return { ok: false, code: "access", message: "You can only log your own foods." };
  const mime = data.mime.split(";")[0]!.trim().toLowerCase();
  if (!(data.kind === "voice" ? AUDIO_TYPES : IMAGE_TYPES).includes(mime)) return { ok: false, code: "unsupported", message: scanMessages.unsupported };
  let bytes: Uint8Array;
  try { bytes = Uint8Array.from(atob(data.data), c => c.charCodeAt(0)); } catch { return { ok: false, code: "unsupported", message: scanMessages.unsupported }; }
  if (!bytes.length) return { ok: false, code: "nothing", message: scanMessages.nothing };
  if (bytes.length > (data.kind === "voice" ? MAX_AUDIO_BYTES : MAX_IMAGE_BYTES)) return { ok: false, code: "too_large", message: scanMessages.too_large };
  const { runMealScan } = await import("./meal-scan.server");
  return runMealScan({ kind: data.kind, mime, bytes, base64: data.data }, {
    canRead: async () => { const r = await context.supabase.rpc("diary_can_read", { _client: context.userId }); return !r.error && !!r.data; },
    consume: async () => { const r = await context.supabase.rpc("consume_food_ai_scan"); return !r.error && r.data === true; },
    aiKey: process.env["LOVABLE_API_KEY"], usdaKey: process.env["USDA_API_KEY"],
  });
});

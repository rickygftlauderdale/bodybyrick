import type { Food, Meal } from "./food-diary";
/** Client + server shared limits and shapes for voice/photo meal scans. Nothing is stored. */
export const MAX_AUDIO_BYTES = 7 * 1024 * 1024;
export const MAX_IMAGE_BYTES = 4 * 1024 * 1024;
export const MAX_RECORD_SECONDS = 30;
export const DAILY_SCAN_LIMIT = 30;
export const AUDIO_TYPES = ["audio/mp4", "audio/m4a", "audio/x-m4a", "audio/webm", "audio/mpeg", "audio/mp3", "audio/wav", "audio/x-wav", "audio/ogg"];
export const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];
/** Best audio container this browser's MediaRecorder supports (mp4 first for iPhone). */
export function pickAudioType(): string { const MR = (globalThis as { MediaRecorder?: { isTypeSupported?: (t: string) => boolean } }).MediaRecorder; for (const t of ["audio/mp4;codecs=mp4a.40.2", "audio/mp4", "audio/webm;codecs=opus", "audio/webm"]) if (MR?.isTypeSupported?.(t)) return t; return ""; }
export function blobToBase64(b: Blob): Promise<string> { return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(",")[1] ?? ""); r.onerror = rej; r.readAsDataURL(b); }); }
export type Estimate = { calories: number | null; protein: number | null; carbs: number | null; fat: number | null };
export type Candidate = { id: number; name: string; brand: string; source: string };
export type ScannedItem = { name: string; brand?: string | null; packaged?: boolean; query: string; amount: number; unit: string; estimate: Estimate | null; food: Food | null; candidates: Candidate[]; clarify?: Clarify };
export type Clarify = { prompt: string; options: { label: string; name: string; food: Food; amount: number; unit: string }[] };
export type ScanResult = { ok: true; transcript: string | null; items: ScannedItem[] } | { ok: false; code: ScanErrorCode; message: string };
export type ScanErrorCode = "cap" | "credits" | "rate" | "too_large" | "unsupported" | "nothing" | "access" | "ai" | "usda";
export const scanMessages: Record<ScanErrorCode, string> = {
  cap: `You've reached today's ${DAILY_SCAN_LIMIT} meal scans. You can still search or add a food.`,
  credits: "AI credits are used up. Try search or a custom food, or try again later.",
  rate: "Too many AI requests. Wait a minute and try again.",
  too_large: "That file is too large. Try a shorter recording or a smaller photo.",
  unsupported: "This format isn't supported. Try a new recording, or a JPEG or PNG photo.",
  nothing: "We didn't catch a meal. Try again, or search / add a food.",
  access: "The food diary isn't available to your account.",
  ai: "Meal scanning isn't available right now. Try search or add a custom food.",
  usda: "USDA food search is unavailable right now. You can still add a custom food.",
};
/** Default meal from America/New_York time of day. */
export function mealForTime(now = new Date()): Meal {
  const hour = Number(new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "numeric", hourCycle: "h23" }).format(now));
  return hour < 11 ? "breakfast" : hour < 15 ? "lunch" : hour < 21 ? "dinner" : "snacks";
}
/** Pick a valid diary unit for a matched food from a spoken/estimated unit. */
export function pickUnit(food: Food, amount: number, unit: string, opts: { packaged?: boolean; explicit?: boolean } = {}): { amount: number; unit: string } {
  const u = unit.trim().toLowerCase();
  if (opts.packaged && (food.basis === "serving" || food.servingGrams)) {
    // A label can't show what was eaten by weight: default to one package serving.
    if (opts.explicit && food.servingGrams && /^(g|gram|grams|oz|ounce|ounces)$/.test(u)) return { amount, unit: u.startsWith("g") ? "g" : "oz" };
    return { amount: 1, unit: food.basis === "serving" ? "serving" : "label serving" };
  }
  if (/^(g|gram|grams)$/.test(u)) return { amount, unit: "g" };
  if (/^(oz|ounce|ounces)$/.test(u)) return { amount, unit: "oz" };
  const word = u.replace(/s$/, "");
  const portion = word && !/^(serving|piece|item|portion)$/.test(word) ? food.portions.find(p => p.grams > 0 && p.label.toLowerCase().includes(word)) : undefined;
  if (portion) return { amount, unit: portion.label };
  if (food.basis === "serving") return { amount, unit: "serving" };
  return { amount: 100, unit: "g" };
}

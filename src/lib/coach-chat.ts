import { nutrients, totalNutrients, type Food, type Meal, type Nutrients } from "./food-diary";

export const MEMORY_CATEGORIES = ["goal", "routine", "injury", "preference", "food_rule", "schedule", "other"] as const;
export type MemoryCategory = typeof MEMORY_CATEGORIES[number];
export const memoryLabels: Record<MemoryCategory, string> = { goal: "Goal", routine: "Routine", injury: "Injury", preference: "Preference", food_rule: "Food rule", schedule: "Schedule", other: "Other" };
/** How many earlier messages the coach reads on each reply. */
export const HISTORY_MESSAGES = 12;
export const MAX_MESSAGE_CHARS = 2000;
export const DEFAULT_TIMEZONE = "America/New_York";

export type CoachProfile = {
  goals: string; calories_target: number | null; protein_target: number | null; carbs_target: number | null; fat_target: number | null;
  diet_prefs: string; injuries: string; equipment: string; coaching_style: string | null; timezone: string; day_cutoff_hour: number; units: "lb" | "kg" | null;
};
export const defaultProfile = (): CoachProfile => ({ goals: "", calories_target: null, protein_target: null, carbs_target: null, fat_target: null, diet_prefs: "", injuries: "", equipment: "", coaching_style: null, timezone: DEFAULT_TIMEZONE, day_cutoff_hour: 0, units: null });
export type CoachMemory = { id: string; category: MemoryCategory; content: string; source: "member" | "inferred" };

export function validTimezone(tz: string): boolean {
  try { new Intl.DateTimeFormat("en-US", { timeZone: tz }); return true; } catch { return false; }
}
const localParts = (now: Date, timezone: string) => {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: validTimezone(timezone) ? timezone : DEFAULT_TIMEZONE, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(now);
  const v = (type: string) => parts.find(p => p.type === type)?.value ?? "";
  return { date: `${v("year")}-${v("month")}-${v("day")}`, time: `${v("hour")}:${v("minute")}` };
};
/**
 * The member's diary day: the local date in their timezone, with the first `cutoffHour`
 * hours after midnight still counting toward the previous day.
 */
export function coachDay(now: Date, timezone: string, cutoffHour: number): string {
  const hours = Number.isFinite(cutoffHour) ? Math.min(12, Math.max(0, Math.trunc(cutoffHour))) : 0;
  return localParts(new Date(now.getTime() - hours * 3600000), timezone).date;
}
export const localTime = (now: Date, timezone: string) => localParts(now, timezone).time;

/** Member's own numbers win; otherwise the targets their coach set; otherwise unset. */
export function effectiveTargets(profile: CoachProfile, coach: Partial<Nutrients> | null | undefined): Nutrients {
  const own: Nutrients = { calories: profile.calories_target, protein: profile.protein_target, carbs: profile.carbs_target, fat: profile.fat_target };
  return Object.fromEntries(nutrients.map(n => [n, own[n] ?? coach?.[n] ?? null])) as Nutrients;
}
export type DaySummary = { date: string; totals: Nutrients; targets: Nutrients; remaining: Nutrients; incomplete: boolean };
/** Remaining = target − eaten (negative when over). Null when either side is unknown. */
export function daySummary(date: string, rows: Nutrients[], targets: Nutrients): DaySummary {
  const { values, incomplete } = totalNutrients(rows);
  const totals = rows.length ? values : { calories: 0, protein: 0, carbs: 0, fat: 0 };
  const remaining = Object.fromEntries(nutrients.map(n => [n, totals[n] === null || targets[n] === null ? null : targets[n] - totals[n]])) as Nutrients;
  return { date, totals, targets, remaining, incomplete };
}
const round = (v: number | null) => v === null ? null : Math.round(v * 10) / 10;
/** What the coach model sees. Carbs are always TOTAL carbohydrates; net carbs are never computed. */
export function macrosForModel(v: Nutrients) {
  return { calories: round(v.calories), protein_g: round(v.protein), total_carbs_g: round(v.carbs), fat_g: round(v.fat) };
}

export type CardStatus = "pending" | "saving" | "confirmed" | "cancelled" | "saved";
export type FoodRow = { food: Food; amount: number; unit: string; label: string; calories: number | null; protein: number | null; carbs: number | null; fat: number | null; memberEstimate: boolean; /** Set only when the database food is a closest match, not an exact one: what the member said and why to check it. */ said?: string; check?: string };
export type WorkoutExercise = { name: string; sets: { reps: number; weight_lb: number | null }[] };
export type PlanExerciseCard = { name: string; group: string; target: string; notes: string };
type Base = { id: string; status: CardStatus; error?: string };
export type CoachCard =
  | Base & { kind: "food_log"; date: string; meal: Meal; rows: FoodRow[]; unresolved: { name: string; reason: string }[] }
  | Base & { kind: "food_edit"; entryId: string; name: string; date: string; meal: string; before: string; amount: number; unit: string; after: string; calories: number | null }
  | Base & { kind: "food_delete"; entryId: string; name: string; date: string; meal: string; portion: string; calories: number | null }
  | Base & { kind: "workout_log"; date: string; name: string; notes: string; exercises: WorkoutExercise[] }
  | Base & { kind: "workout_plan"; date: string; name: string; instructions: string; exercises: PlanExerciseCard[]; sameDay: string[] }
  | Base & { kind: "memory"; memoryId: string; category: MemoryCategory; content: string; removed: boolean }
  | Base & { kind: "profile"; changes: { label: string; value: string }[] };
export type ChatMessage = { id: string; role: "user" | "assistant"; content: string; cards: CoachCard[]; created_at: string };
export type CoachUsage = { used: number; limit: number };
/** `live` counts seconds of live calls used today against the daily limit. */
export type CoachChatState = { messages: ChatMessage[]; today: DaySummary; usage: CoachUsage; voice: CoachUsage; live: CoachUsage };
/** Voice notes are transcribed in memory and never stored; the transcript goes to the input box for the member to edit. */
export type VoiceErrorCode = "cap" | "access" | "nothing" | "too_large" | "unsupported" | "credits" | "rate" | "ai";
export type VoiceNoteResult = { ok: true; transcript: string; voice: CoachUsage } | { ok: false; code: VoiceErrorCode; message: string; voice: CoachUsage | null };
export const voiceMessages = (limit: number): Record<VoiceErrorCode, string> => ({
  cap: `You've used today's ${limit} voice notes. You can still type your message. It resets at midnight Eastern time.`,
  access: "The AI coach is available with an active plan or trial.",
  nothing: "I couldn't hear anything in that recording. Try again a little closer to the microphone, or type your message.",
  too_large: "That recording is too long. Keep it under 30 seconds, or type your message.",
  unsupported: "That recording couldn't be read. Try again, or type your message.",
  credits: "Voice notes are out of credits right now. Please type your message and tell your coach.",
  rate: "Voice notes are busy right now. Wait a minute and try again, or type your message.",
  ai: "I couldn't turn that recording into text just now. Try again, or type your message.",
});
export const VOICE_NETWORK_ERROR = "Your voice note couldn't be sent. Check your connection and try again, or type your message.";
/** How much of a reply is read aloud. */
export const MAX_SPOKEN_CHARS = 600;
export type SpeechResult = { ok: true; mime: string; audio: string } | { ok: false; message: string };
export const speechMessages = { cap: (limit: number) => `You've reached today's ${limit} read-aloud replies. Replies still show as text.`, access: "The AI coach is available with an active plan or trial.", ai: "That reply couldn't be read aloud just now. It is still shown as text." };
export type CoachReply = { ok: true; messages: ChatMessage[]; today: DaySummary; usage: CoachUsage } | { ok: false; code: "cap" | "access" | "ai"; message: string; usage: CoachUsage | null };

export const capMessage = (limit: number) => `You've reached today's limit of ${limit} coach messages. It resets at midnight Eastern time.`;
/** One-line status for a card, also fed back to the coach so it knows what was saved. */
export function cardNote(card: CoachCard): string {
  const what = card.kind === "food_log" ? `log ${card.rows.length} food item(s) to ${card.meal} on ${card.date}`
    : card.kind === "food_edit" ? `change ${card.name} to ${card.after}`
    : card.kind === "food_delete" ? `delete ${card.name} (${card.date})`
    : card.kind === "workout_log" ? `log workout "${card.name}" on ${card.date}`
    : card.kind === "workout_plan" ? `schedule workout "${card.name}" on ${card.date}`
    : card.kind === "memory" ? `${card.removed ? "forget" : "remember"}: ${card.content}`
    : `profile update: ${card.changes.map(c => c.label).join(", ")}`;
  const state = card.status === "pending" ? "waiting for the member to tap Confirm — NOT saved yet" : card.status === "confirmed" || card.status === "saved" ? "saved" : card.status === "cancelled" ? "cancelled by the member — not saved" : "saving";
  return `${what} — ${state}`;
}

export const MIC_DENIED = "Microphone access is off. On iPhone: Settings → Safari (or this app) → Microphone → Allow, then reload this page.";
/** Longest single live call, in seconds. The daily total is set in the database (coach_daily_live_seconds_limit). */
export const LIVE_CALL_MAX_SECONDS = 600;
/** Why a live call did not start or ended. Members only ever see the matching message below, never a raw error. */
export type CallErrorCode = "mic_denied" | "no_mic" | "mic_busy" | "unsupported" | "signed_out" | "access" | "daily_limit" | "call_limit" | "credits" | "start_failed" | "lost" | "left" | "idle";
export const callMessages = (dailyMinutes: number): Record<CallErrorCode, string> => ({
  mic_denied: MIC_DENIED,
  no_mic: "No microphone was found. You can still type your message.",
  mic_busy: "The microphone couldn't be used. Close other apps using it and tap Talk to coach again, or type your message.",
  unsupported: "Live calls aren't supported in this browser. Update Safari or Chrome, or type your message.",
  signed_out: "Please sign in again to talk to your coach.",
  access: "The AI coach is available with an active plan or trial.",
  daily_limit: `You've used today's ${dailyMinutes} minutes of live calls. You can still type or send a voice note. It resets at midnight Eastern time.`,
  call_limit: `That call reached the ${LIVE_CALL_MAX_SECONDS / 60}-minute limit. Tap Talk to coach to start a new one.`,
  credits: "Live calls are unavailable right now. Please type your message and tell your coach.",
  start_failed: "The call couldn't start. Check your connection and tap Talk to coach to try again, or type your message.",
  lost: "The call was disconnected. Tap Talk to coach to start a new call.",
  left: "The call ended because you left the app. Tap Talk to coach to start a new one.",
  idle: "The call ended because it was quiet for a while. Tap Talk to coach to start a new one.",
});
export const isCallErrorCode = (v: unknown): v is CallErrorCode => typeof v === "string" && v in callMessages(0);

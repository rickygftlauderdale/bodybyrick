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
export type FoodRow = { food: Food; amount: number; unit: string; label: string; calories: number | null; protein: number | null; carbs: number | null; fat: number | null; memberEstimate: boolean };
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
export type CoachChatState = { messages: ChatMessage[]; today: DaySummary; usage: CoachUsage };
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

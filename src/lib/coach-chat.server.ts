import { matchCheck } from "./meal-scan-match";
import { z } from "zod";
import { meals, nutrients, portionUnits, entryPortion, type Food, type Nutrients } from "./food-diary";
import { foodSchema } from "./food-schema";
import { makeCustomFood } from "./custom-food";
import { portionFields, replaceFoodEntry } from "./food-diary-entry";
import { usdaRequest } from "./usda.server";
import { extractFoods, matchItems } from "./meal-scan.server";
import { lookupBarcodeWithFallback } from "./open-food-facts.server";
import { workoutLogInput } from "./assistant-workout.server";
import { buildPlanBlocks, planExercises, planName } from "./assistant-plan-input";
import { assistantWindow } from "./assistant-key";
import { COACHING_STYLES } from "./checkin-form";
import { toKg, unitOf, type WeightUnit } from "./units";
import {
  HISTORY_MESSAGES, MEMORY_CATEGORIES, capMessage, cardNote, coachDay, daySummary, defaultProfile, effectiveTargets, localTime, macrosForModel, validTimezone,
  type ChatMessage, type CoachCard, type CoachChatState, type CoachMemory, type CoachProfile, type CoachReply, type CoachUsage, type DaySummary, type FoodRow,
} from "./coach-chat";

/** Member chat model. Change it here only. (Do not use gpt-6-astra for member chat.) */
export const COACH_CHAT_MODEL = "openai/gpt-6-luna";
const GATEWAY = "https://ai.gateway.lovable.dev/v1";
const MAX_STEPS = 6;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any;
export type CoachCtx = {
  db: Db; userId: string; now: Date; profile: CoachProfile; unit: WeightUnit; cards: CoachCard[];
  usdaKey?: string | undefined; usda?: typeof usdaRequest; fetcher?: typeof fetch; aiKey?: string | undefined;
};
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(s => { const d = new Date(s); return Number.isFinite(d.getTime()) && d.toISOString().slice(0, 10) === s; });
const cardId = () => crypto.randomUUID();
const today = (ctx: CoachCtx) => coachDay(ctx.now, ctx.profile.timezone, ctx.profile.day_cutoff_hour);
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const fmt = (v: number | null) => v === null ? "?" : String(Math.round(v * 10) / 10);

/** Every write the coach makes is recorded for the signed-in member. */
async function logAction(ctx: Pick<CoachCtx, "db" | "userId">, tool: string, args: unknown, result: unknown) {
  const r = await ctx.db.from("coach_action_log").insert({ user_id: ctx.userId, tool, args, result });
  if (r.error) console.error("coach action log failed", tool);
}

/** A portion the diary can convert, or null. Never substitutes a default amount. */
export function coachPortion(food: Food, amount: number, unit: string): { amount: number; unit: string } | null {
  const u = unit.trim().toLowerCase();
  let pick: string | null = null;
  if (/^(g|gram|grams)$/.test(u)) pick = "g";
  else if (/^(oz|ounce|ounces)$/.test(u)) pick = "oz";
  else if (/^(serving|servings|label serving)$/.test(u) && (food.basis === "serving" || food.servingGrams)) pick = "serving";
  else {
    const exact = food.portions.find(p => p.grams > 0 && p.label.toLowerCase() === u);
    const word = u.replace(/s$/, "");
    const partial = word.length >= 3 ? food.portions.filter(p => p.grams > 0 && p.label.toLowerCase().includes(word)) : [];
    pick = exact?.label ?? (partial.length === 1 ? partial[0]?.label ?? null : null);
  }
  if (!pick) return null;
  try { portionFields(food, amount, pick); return { amount, unit: pick }; } catch { return null; }
}
const macro = z.number().finite().min(0).max(100000).nullable();
const foodItem = z.object({
  name: z.string().trim().min(1).max(200).describe("Food name as the member said it. Do not add a cut, brand or cooking method they did not say."),
  brand: z.string().trim().max(200).nullable().describe("Brand for packaged products, else null."),
  amount: z.number().finite().positive().max(100000),
  unit: z.string().trim().min(1).max(100).describe("g, oz, serving, or a household unit such as cup, slice, medium."),
  barcode: z.string().trim().max(20).nullable().describe("UPC/EAN digits if the member gave them, else null."),
  calories: macro.describe("Per ONE unit. Only numbers the member gave you (label or their own figure). Never your own estimate. Null to look the food up."),
  protein: macro, carbs: macro.describe("TOTAL carbohydrates in grams per one unit, never net carbs."), fat: macro,
  member_estimate: z.boolean().describe("True when the member said their numbers are approximate."),
});
const schemas = {
  log_food: z.object({ items: z.array(foodItem).min(1).max(15), meal: z.enum(meals), date: day.nullable().describe("YYYY-MM-DD, or null for the member's current diary day.") }),
  log_voice_meal: z.object({ description: z.string().trim().min(1).max(2000).describe("The member's own words about what they ate, copied exactly. Do not add or correct foods."), meal: z.enum(meals), date: day.nullable().describe("YYYY-MM-DD, or null for the member's current diary day.") }),
  get_day_summary: z.object({ date: day.nullable() }),
  edit_food_entry: z.object({ entry_id: z.string().uuid(), amount: z.number().finite().positive().max(100000), unit: z.string().trim().min(1).max(300) }),
  delete_food_entry: z.object({ entry_id: z.string().uuid() }),
  log_workout: z.object({ date: day.nullable(), name: z.string().trim().min(1).max(200), notes: z.string().max(2000).nullable(), exercises: z.array(z.object({ name: z.string().trim().min(1).max(200), sets: z.array(z.object({ reps: z.number().int().min(1).max(10000), weight_lb: z.number().finite().min(0).max(2000).nullable() })).min(1).max(20) })).min(1).max(40) }),
  plan_workout: z.object({ date: day, name: planName, instructions: z.string().max(2000).nullable(), exercises: z.array(z.object({ name: z.string().trim().min(1).max(200), group: z.string().trim().describe("Block letter such as A, or A1/A2 for a superset."), target: z.string().max(100).describe("Sets x reps or time, e.g. '3 x 10', '3 x 8-12', '3 x 0:30'."), notes: z.string().max(2000).nullable() })).min(1).max(40) }),
  list_workouts: z.object({ from: day, to: day }),
  remember: z.object({ category: z.enum(MEMORY_CATEGORIES), content: z.string().trim().min(1).max(1000), source: z.enum(["member", "inferred"]).describe("member = they told you directly; inferred = you worked it out.") }),
  forget: z.object({ memory_id: z.string().uuid() }),
  update_profile: z.object({
    goals: z.string().max(2000).nullable(), diet_prefs: z.string().max(2000).nullable(), injuries: z.string().max(2000).nullable(), equipment: z.string().max(2000).nullable(),
    coaching_style: z.string().max(200).nullable().describe(`One of: ${COACHING_STYLES.join(" | ")}`),
    timezone: z.string().max(64).nullable().describe("IANA timezone such as America/Chicago."),
    day_cutoff_hour: z.number().int().min(0).max(12).nullable().describe("Hour after midnight until which food still counts for the previous day. 0 = midnight."),
    units: z.enum(["lb", "kg"]).nullable(),
    calories_target: z.number().finite().positive().max(20000).nullable().describe("Only a number the member stated for themselves. Never propose one."),
    protein_target: z.number().finite().min(0).max(2000).nullable(), carbs_target: z.number().finite().min(0).max(3000).nullable(), fat_target: z.number().finite().min(0).max(1000).nullable(),
    clear_targets: z.boolean().describe("True to remove the member's personal targets and go back to their coach's targets."),
  }),
} as const;
export type CoachToolName = keyof typeof schemas;
const descriptions: Record<CoachToolName, string> = {
  log_food: "Prepare a food log for the member's diary. Shows the member a card with Confirm and Cancel; nothing is saved until they tap Confirm.",
  log_voice_meal: "Prepare a food log from a dictated description of a meal. Reads the foods and amounts with the same parser as the app's meal scan, then shows the member a card with Confirm and Cancel; nothing is saved until they tap Confirm.",
  get_day_summary: "Read the member's diary for one day: entries with ids, totals, targets and what is left. Carbs are total carbs.",
  edit_food_entry: "Prepare a change to the amount or unit of one of the member's own diary entries (id from get_day_summary). Shows a confirm card.",
  delete_food_entry: "Prepare deleting one of the member's own diary entries (id from get_day_summary). Shows a confirm card. Ask the member first.",
  log_workout: "Prepare a completed workout log (member-reported). Weights in pounds. Shows a confirm card.",
  plan_workout: "Prepare a new scheduled workout for a date. It is added next to anything already on that day and never changes an existing workout. Shows a confirm card.",
  list_workouts: "List the member's logged sessions and scheduled workouts between two dates (at most 93 days).",
  remember: "Save a lasting fact about the member so future chats remember it. Saved immediately and shown to the member.",
  forget: "Remove a saved memory by id (ids are listed in your instructions). Confirm with the member first.",
  update_profile: "Update the member's coach profile. Pass null for every field you are not changing.",
};

async function savedFoods(ctx: CoachCtx): Promise<Food[]> {
  const [fav, recent] = await Promise.all([
    ctx.db.from("food_diary_favorites").select("food").eq("client_id", ctx.userId).limit(100),
    ctx.db.from("food_diary_entries").select("food").eq("client_id", ctx.userId).order("created_at", { ascending: false }).limit(60),
  ]);
  const out: Food[] = [];
  for (const r of [...(fav.data ?? []), ...(recent.data ?? [])]) { const p = foodSchema.safeParse(r.food); if (p.success) out.push(p.data); }
  return out;
}
/** `query`, `packaged` and `package_text` come from the meal scan parser when the item was dictated. */
type Item = z.infer<typeof foodItem> & { query?: string; packaged?: boolean; package_text?: string | null };
type Resolved = { row: FoodRow } | { unresolved: { name: string; reason: string; available_units?: string[]; options?: string[] } };
function rowFor(food: Food, amount: number, unit: string, memberEstimate: boolean): FoodRow {
  const f = portionFields(food, amount, unit);
  return { food, amount, unit, label: `${food.brand ? `${food.brand} ` : ""}${food.name}`, calories: f.calories, protein: f.protein, carbs: f.carbs, fat: f.fat, memberEstimate };
}
/** Why a searched food may not be what the member meant, or null when it fits their words exactly. */
export function matchDoubt(said: string, food: Pick<Food, "name" | "brand">, brandSaid: boolean): string | null {
  const m = matchCheck(said, food), parts: string[] = [];
  if (m.missing.length) parts.push(`nothing matched "${m.missing.join(" ")}"`);
  if (m.assumed.length) parts.push(`it assumes ${m.assumed.slice(0, 4).join(", ")}`);
  if (food.brand && !brandSaid) parts.push(`it is a ${food.brand} product`);
  return parts.length ? `Closest match in the food database: ${parts.join("; ")}.` : null;
}
/** Same sources the diary and meal scan use: member's own numbers, barcode (USDA then Open Food Facts), favorites/recents, then the USDA matcher. */
async function resolveFood(ctx: CoachCtx, item: Item, saved: Food[]): Promise<Resolved> {
  const name = item.name;
  try {
    const given = nutrients.filter(n => item[n] !== null);
    if (given.length === nutrients.length) {
      const { food } = makeCustomFood({ name: item.brand ? `${item.brand} ${name}` : name, servingDescription: item.unit, quantity: item.amount, calories: item.calories, protein: item.protein, carbs: item.carbs, fat: item.fat });
      return { row: rowFor(food, item.amount, "serving", item.member_estimate) };
    }
    if (given.length) return { unresolved: { name, reason: "Custom numbers need calories, protein, total carbs and fat. Ask the member for the missing ones, or look the food up instead." } };
    let food: Food | null = null, searched = false;
    if (item.barcode) food = (await lookupBarcodeWithFallback(ctx.usdaKey, item.barcode, ctx.usda ?? usdaRequest, ctx.fetcher ?? fetch)).food;
    if (!food) {
      const wanted = norm(item.brand ? `${item.brand} ${name}` : name);
      const hits = saved.filter(f => norm(f.name) === wanted || norm(`${f.brand} ${f.name}`) === wanted);
      const unique = [...new Map(hits.map(f => [`${f.id ?? ""}|${norm(f.brand)}|${norm(f.name)}|${f.source}`, f])).values()];
      if (unique.length === 1) food = unique[0] ?? null;
    }
    let clarify: string[] | undefined;
    if (!food) {
      const [match] = await matchItems([{ name, query: item.query ?? (item.brand ? `${item.brand} ${name}` : name), amount: item.amount, unit: item.unit, brand: item.brand, packaged: item.packaged ?? !!item.brand, package_text: item.package_text ?? null, calories: null, protein: null, carbs: null, fat: null }], ctx.usdaKey, ctx.usda ?? usdaRequest, { exact: true });
      food = match?.food ?? null; searched = true;
      clarify = match?.clarify?.options.map(o => o.name);
    }
    if (!food) return { unresolved: clarify?.length ? { name, reason: "More than one kind matches. Ask the member which one.", options: clarify } : { name, reason: "No confident match in the food database. Ask for a barcode, the label numbers (calories, protein, total carbs, fat), or a more specific name. Do not guess the numbers." } };
    const portion = coachPortion(food, item.amount, item.unit);
    if (!portion) return { unresolved: { name: `${food.brand ? `${food.brand} ` : ""}${food.name}`, reason: "Matched the food but this amount can't be converted. Ask the member for grams, ounces or one of the listed units.", available_units: portionUnits(food).map(u => u.value).slice(0, 12) } };
    const row = rowFor(food, portion.amount, portion.unit, false);
    const said = item.brand ? `${item.brand} ${name}` : name, check = searched ? matchDoubt(said, food, !!item.brand) : null;
    return { row: check ? { ...row, said, check } : row };
  } catch { return { unresolved: { name, reason: "This food could not be prepared. Ask the member to rephrase it." } }; }
}
const rowForModel = (r: FoodRow) => ({ name: r.label, portion: `${r.amount} ${r.unit}`, source: r.food.source, ...macrosForModel(r), ...(r.memberEstimate ? { member_estimate: true } : {}), ...(r.check ? { uncertain_match: true, member_said: r.said, why: r.check } : {}) });
const pending = (card: CoachCard) => ({ status: "awaiting_member_confirmation", card_id: card.id, note: "NOT saved yet. The member sees a card with Confirm and Cancel. Tell them to tap Confirm." });

async function coachTargets(ctx: Pick<CoachCtx, "db" | "userId">) {
  const t = await ctx.db.from("food_diary_targets").select("calories,protein,carbs,fat").eq("client_id", ctx.userId).maybeSingle();
  return (t.data ?? null) as Nutrients | null;
}
async function readDay(ctx: Pick<CoachCtx, "db" | "userId" | "profile">, date: string) {
  const [entries, targets] = await Promise.all([
    ctx.db.from("food_diary_entries").select("id,meal,food,amount,unit,portion_quantity,portion_unit,portion_grams,calories,protein,carbs,fat").eq("client_id", ctx.userId).eq("diary_date", date).order("created_at"),
    coachTargets(ctx),
  ]);
  const rows = (entries.data ?? []) as (Nutrients & { id: string; meal: string; food: { name?: string; brand?: string }; amount: number; unit: string })[];
  return { rows, summary: daySummary(date, rows, effectiveTargets(ctx.profile, targets)), failed: !!entries.error };
}
const summaryForModel = (s: DaySummary) => ({ date: s.date, eaten: macrosForModel(s.totals), targets: macrosForModel(s.targets), remaining: macrosForModel(s.remaining), ...(s.incomplete ? { note: "Some entries are missing a nutrient, so that total is incomplete." } : {}), carbs_note: "All carb figures are total carbohydrates." });

/** One pending food card for every item that resolved; shared by typed and dictated food logs. */
async function prepareFoodLog(ctx: CoachCtx, items: Item[], meal: z.infer<typeof schemas.log_food>["meal"], date: string | null) {
  const saved = await savedFoods(ctx);
  const results = await Promise.all(items.map(i => resolveFood(ctx, i, saved)));
  const rows = results.flatMap(r => "row" in r ? [r.row] : []);
  const unresolved = results.flatMap(r => "unresolved" in r ? [r.unresolved] : []);
  if (!rows.length) return { status: "nothing_prepared", unresolved };
  const card: CoachCard = { id: cardId(), kind: "food_log", status: "pending", date: date ?? today(ctx), meal, rows, unresolved: unresolved.map(u => ({ name: u.name, reason: u.reason })) };
  ctx.cards.push(card);
  const doubtful = rows.some(r => r.check);
  return { ...pending(card), ...(doubtful ? { note: "NOT saved yet. Some items are closest matches, not exact (uncertain_match), and the card flags them. Name each one, say what it assumed, and ask the member to check it before tapping Confirm, or to give a barcode or the label numbers instead. Do not call them exact." } : {}), date: card.date, meal: card.meal, items: rows.map(rowForModel), unresolved };
}
type Handler<K extends CoachToolName> = (ctx: CoachCtx, input: z.infer<typeof schemas[K]>) => Promise<unknown>;
const handlers: { [K in CoachToolName]: Handler<K> } = {
  log_food: (ctx, input) => prepareFoodLog(ctx, input.items, input.meal, input.date),
  async log_voice_meal(ctx, input) {
    const unavailable = { error: "The meal couldn't be read from that description. Use log_food with each item instead." };
    if (!ctx.aiKey) return unavailable;
    let foods: Awaited<ReturnType<typeof extractFoods>>;
    try { foods = await extractFoods({ transcript: input.description }, ctx.aiKey, ctx.fetcher ?? fetch); } catch { return unavailable; }
    if (!foods.length) return { status: "nothing_prepared", note: "No food was found in that description. Ask the member what they ate." };
    // The parser's own calorie guesses are dropped: numbers come only from the food database or the member.
    return prepareFoodLog(ctx, foods.map(f => ({ name: f.name, brand: f.brand, amount: f.amount, unit: f.unit, barcode: null, calories: null, protein: null, carbs: null, fat: null, member_estimate: false, query: f.query, packaged: f.packaged, package_text: f.package_text })), input.meal, input.date);
  },
  async get_day_summary(ctx, input) {
    const { rows, summary, failed } = await readDay(ctx, input.date ?? today(ctx));
    if (failed) return { error: "The diary could not be read right now." };
    return { ...summaryForModel(summary), entries: rows.map(r => ({ id: r.id, meal: r.meal, name: r.food?.name ?? "", portion: entryPortion(r), ...macrosForModel(r) })) };
  },
  async edit_food_entry(ctx, input) {
    const r = await ctx.db.from("food_diary_entries").select("*").eq("id", input.entry_id).eq("client_id", ctx.userId).maybeSingle();
    if (r.error || !r.data || r.data.client_id !== ctx.userId) return { error: "That entry is not in the member's diary." };
    const food = r.data.food as Food;
    const portion = coachPortion(food, input.amount, input.unit);
    if (!portion) return { error: "That amount can't be converted for this food.", available_units: portionUnits(food).map(u => u.value).slice(0, 12) };
    const after = portionFields(food, portion.amount, portion.unit);
    const card: CoachCard = { id: cardId(), kind: "food_edit", status: "pending", entryId: r.data.id, name: food.name, date: r.data.diary_date, meal: r.data.meal, before: entryPortion(r.data), amount: portion.amount, unit: portion.unit, after: `${portion.amount} ${portion.unit}`, calories: after.calories };
    ctx.cards.push(card);
    return { ...pending(card), name: food.name, from: card.before, to: card.after, new_totals: macrosForModel(after) };
  },
  async delete_food_entry(ctx, input) {
    const r = await ctx.db.from("food_diary_entries").select("*").eq("id", input.entry_id).eq("client_id", ctx.userId).maybeSingle();
    if (r.error || !r.data || r.data.client_id !== ctx.userId) return { error: "That entry is not in the member's diary." };
    const card: CoachCard = { id: cardId(), kind: "food_delete", status: "pending", entryId: r.data.id, name: (r.data.food as Food).name, date: r.data.diary_date, meal: r.data.meal, portion: entryPortion(r.data), calories: r.data.calories };
    ctx.cards.push(card);
    return { ...pending(card), name: card.name };
  },
  async log_workout(ctx, input) {
    const card: CoachCard = { id: cardId(), kind: "workout_log", status: "pending", date: input.date ?? today(ctx), name: input.name, notes: input.notes ?? "", exercises: input.exercises };
    ctx.cards.push(card);
    return { ...pending(card), date: card.date, name: card.name, exercises: card.exercises.length };
  },
  async plan_workout(ctx, input) {
    const exercises = planExercises.safeParse(input.exercises.map(e => ({ ...e, notes: e.notes ?? "" })));
    if (!exercises.success) return { error: "Each exercise needs a block letter (A, B1…) and a target like '3 x 10', '3 x 8-12' or '3 x 0:30'." };
    const same = await ctx.db.from("client_workouts").select("title,status").eq("client_id", ctx.userId).eq("scheduled_date", input.date);
    const sameDay = ((same.data ?? []) as { title: string; status: string }[]).map(w => `${w.title || "Workout"} (${w.status})`);
    const card: CoachCard = { id: cardId(), kind: "workout_plan", status: "pending", date: input.date, name: input.name, instructions: input.instructions ?? "", exercises: exercises.data.map(e => ({ name: e.name, group: e.group, target: e.target, notes: e.notes })), sameDay };
    ctx.cards.push(card);
    return { ...pending(card), date: card.date, already_on_that_day: sameDay, note2: "This adds a new workout. Existing workouts on that day stay exactly as they are." };
  },
  async list_workouts(ctx, input) {
    const window = assistantWindow.safeParse(input);
    if (!window.success) return { error: "Use from <= to with at most 93 days between them." };
    const [sessions, scheduled] = await Promise.all([
      ctx.db.from("workout_sessions").select("id,name,session_date,status").eq("client_id", ctx.userId).gte("session_date", input.from).lte("session_date", input.to).order("session_date"),
      ctx.db.from("client_workouts").select("id,title,program_name,scheduled_date,status").eq("client_id", ctx.userId).gte("scheduled_date", input.from).lte("scheduled_date", input.to).order("scheduled_date"),
    ]);
    if (sessions.error || scheduled.error) return { error: "Workouts could not be read right now." };
    return { note: "Sessions are member-reported.", sessions: sessions.data ?? [], scheduled: scheduled.data ?? [] };
  },
  async remember(ctx, input) {
    const r = await ctx.db.from("coach_memories").insert({ user_id: ctx.userId, category: input.category, content: input.content, source: input.source }).select("id").single();
    if (r.error || !r.data) return { error: "That could not be saved." };
    ctx.cards.push({ id: cardId(), kind: "memory", status: "saved", memoryId: r.data.id, category: input.category, content: input.content, removed: false });
    await logAction(ctx, "remember", input, { memory_id: r.data.id });
    return { status: "saved", memory_id: r.data.id };
  },
  async forget(ctx, input) {
    const r = await ctx.db.from("coach_memories").update({ archived_at: ctx.now.toISOString(), updated_at: ctx.now.toISOString() }).eq("id", input.memory_id).eq("user_id", ctx.userId).is("archived_at", null).select("id,category,content");
    const row = r.data?.[0];
    if (r.error || !row) return { error: "No saved memory with that id." };
    ctx.cards.push({ id: cardId(), kind: "memory", status: "saved", memoryId: row.id, category: row.category, content: row.content, removed: true });
    await logAction(ctx, "forget", input, { memory_id: row.id });
    return { status: "removed" };
  },
  async update_profile(ctx, input) {
    const changes: { label: string; value: string }[] = [];
    const patch: Record<string, string | number | null> = {};
    const set = (key: keyof CoachProfile, label: string, value: string | number | null) => { patch[key] = value; changes.push({ label, value: value === null || value === "" ? "cleared" : String(value) }); };
    if (input.goals !== null) set("goals", "Goals", input.goals);
    if (input.diet_prefs !== null) set("diet_prefs", "Diet preferences", input.diet_prefs);
    if (input.injuries !== null) set("injuries", "Injuries", input.injuries);
    if (input.equipment !== null) set("equipment", "Equipment", input.equipment);
    if (input.coaching_style !== null) { if (!COACHING_STYLES.includes(input.coaching_style)) return { error: `coaching_style must be exactly one of: ${COACHING_STYLES.join(" | ")}` }; set("coaching_style", "Coaching style", input.coaching_style); }
    if (input.timezone !== null) { if (!validTimezone(input.timezone)) return { error: "Unknown timezone. Use an IANA name such as America/Chicago." }; set("timezone", "Timezone", input.timezone); }
    if (input.day_cutoff_hour !== null) set("day_cutoff_hour", "Day ends at", input.day_cutoff_hour);
    if (input.units !== null) set("units", "Weight units", input.units);
    if (input.clear_targets) for (const [k, l] of [["calories_target", "Calories"], ["protein_target", "Protein"], ["carbs_target", "Total carbs"], ["fat_target", "Fat"]] as const) set(k, `My ${l.toLowerCase()} target`, null);
    else {
      if (input.calories_target !== null) set("calories_target", "My calorie target", input.calories_target);
      if (input.protein_target !== null) set("protein_target", "My protein target (g)", input.protein_target);
      if (input.carbs_target !== null) set("carbs_target", "My total carbs target (g)", input.carbs_target);
      if (input.fat_target !== null) set("fat_target", "My fat target (g)", input.fat_target);
    }
    if (!changes.length) return { error: "Nothing to change." };
    const r = await ctx.db.from("coach_profiles").upsert({ user_id: ctx.userId, ...patch, updated_at: ctx.now.toISOString() }, { onConflict: "user_id" });
    if (r.error) return { error: "The profile could not be saved." };
    Object.assign(ctx.profile, patch);
    ctx.cards.push({ id: cardId(), kind: "profile", status: "saved", changes });
    await logAction(ctx, "update_profile", patch, { ok: true });
    return { status: "saved", changed: changes.map(c => c.label) };
  },
};
/** Runs one tool as the signed-in member. Unknown keys (including any user or client id) are dropped by the schema. */
export async function runCoachTool(ctx: CoachCtx, name: CoachToolName, raw: unknown): Promise<unknown> {
  const parsed = schemas[name].safeParse(raw);
  if (!parsed.success) return { error: "Invalid input for this tool." };
  try { return await (handlers[name] as Handler<CoachToolName>)(ctx, parsed.data); } catch { console.error("coach tool failed", name); return { error: "That didn't work. Nothing was saved." }; }
}
/** Name, description and input schema of one tool, for callers that talk to the model themselves (live calls). */
export const coachToolSpec = (name: CoachToolName): { name: CoachToolName; description: string; schema: z.ZodTypeAny } => ({ name, description: descriptions[name], schema: schemas[name] });
/** Offered only when the member's message was dictated, so typed chat keeps exactly its original tools. */
export const VOICE_TOOLS: CoachToolName[] = ["log_voice_meal"];
export const coachToolNames = (Object.keys(schemas) as CoachToolName[]).filter(n => !VOICE_TOOLS.includes(n));
export const VOICE_NOTE_RULE = "VOICE NOTE: the member's newest message was dictated and transcribed, so a word may be slightly wrong; if something looks off, ask instead of guessing. If it describes food they ate, call log_voice_meal with their words exactly, unless they gave label numbers or a barcode (then use log_food). The card shows calories, protein, total carbs and fat; tell them to tap Confirm.";

export function buildCoachPrompt(input: { name: string; profile: CoachProfile; unit: WeightUnit; memories: CoachMemory[]; summary: DaySummary; now: Date }): string {
  const p = input.profile;
  const facts = [
    p.goals && `Goals: ${p.goals}`, p.diet_prefs && `Diet preferences: ${p.diet_prefs}`, p.injuries && `Injuries/limits: ${p.injuries}`, p.equipment && `Equipment: ${p.equipment}`,
    p.coaching_style && `How they want to be coached: "${p.coaching_style}"`,
  ].filter(Boolean);
  const s = input.summary, m = macrosForModel;
  return [
    "You are the Side Work AI coach, an AI assistant inside the Side Work fitness app. You are not Rick, not a human coach and not a medical professional. If asked, say you are an AI.",
    "VOICE: short, friendly and practical. One to four sentences unless the member asks for more. No lectures. Match the coaching style they chose.",
    "FORMAT: plain text only. No markdown, asterisks, headings or tables; use short lines or simple dashes for lists.",
    "RULES:",
    "- Earlier messages are history. Act only on the member's newest message. Never prepare again something from an earlier message; the [card: ...] notes show what was already prepared, saved or cancelled.",
    "- Food, edits, deletes and workouts are never saved by you directly. The tools prepare a card and the member taps Confirm. Never say something is logged, changed or deleted until a card shows as saved. After preparing a card, tell them to tap Confirm.",
    "- Confirm before deleting anything: ask first, and only then prepare the delete card.",
    "- Never invent calories or macros. Use what the food tools return or numbers the member gives you. If a food can't be matched, ask for the label numbers, a barcode or a clearer name. When a number is the member's own estimate, mark it and say it is an estimate.",
    "- Carbs are always TOTAL carbohydrates. Never calculate, report or mention net carbs as a figure; if asked, explain that this app tracks total carbs.",
    "- Do not set or suggest calorie or macro targets. Targets come from the member's human coach, or from a number the member states for themselves.",
    `- Day cutoff: this member's day ends at ${p.day_cutoff_hour}:00 local time, so food eaten after midnight but before then counts toward the previous day. Use the diary day given below unless they name another date.`,
    "- Health, medication, supplement and injury topics are for logging and remembering only. Do not diagnose, recommend doses or give medical advice; suggest they talk to a doctor or their coach.",
    "- If someone mentions self-harm or suicide, respond with care and without judgement, encourage them to reach out to someone they trust, and point them to 988 (call or text 988, the Suicide & Crisis Lifeline in the US) or 911 if they are in immediate danger. Do not continue with logging in that reply.",
    "- Logged workouts are member-reported. Never present them as proof.",
    "- The WHAT YOU REMEMBER list below is the only record of saved memories. The member can edit or delete them outside chat, so if something is not in that list it is not saved, whatever earlier messages say.",
    "- Save lasting facts with remember (goals, routines, injuries, preferences, food rules, schedule). Do not save one-off details. Tools always act for the signed-in member only.",
    `- Weights: the member uses ${input.unit}. Tools take pounds; convert kg to lb (x 2.2046) before calling them and talk to the member in ${input.unit}.`,
    `MEMBER: ${input.name || "Member"}`,
    `NOW: ${localTime(input.now, p.timezone)} in ${p.timezone}. Current diary day: ${s.date}.`,
    facts.length ? `PROFILE:\n${facts.join("\n")}` : "PROFILE: nothing saved yet.",
    input.memories.length ? `WHAT YOU REMEMBER (id · category · note):\n${input.memories.map(x => `${x.id} · ${x.category} · ${x.content}`).join("\n")}` : "WHAT YOU REMEMBER: nothing yet.",
    `TODAY (${s.date}) — carbs are total carbs:\nEaten: ${JSON.stringify(m(s.totals))}\nTargets: ${JSON.stringify(m(s.targets))} (null = no target set)\nRemaining: ${JSON.stringify(m(s.remaining))} (negative = over)`,
  ].join("\n");
}

/** What the live voice is given when a call starts, so it can answer simple questions at once without a backend round trip. */
export function buildVoiceSnapshot(input: { profile: CoachProfile; memories: CoachMemory[]; summary: DaySummary }): string {
  const p = input.profile, s = input.summary, m = macrosForModel;
  const facts = [p.goals && `Goals: ${p.goals}`, p.diet_prefs && `Diet preferences: ${p.diet_prefs}`, p.injuries && `Injuries/limits: ${p.injuries}`, p.equipment && `Equipment: ${p.equipment}`].filter(Boolean);
  return [
    `TODAY AT CALL START (${s.date}), carbs are total carbs. Eaten: ${JSON.stringify(m(s.totals))}. Targets: ${JSON.stringify(m(s.targets))} (null = no target set). Remaining: ${JSON.stringify(m(s.remaining))} (negative = over).${s.incomplete ? " Some entries are missing a nutrient, so that total is incomplete." : ""}`,
    ...facts,
    ...(input.memories.length ? [`Remembered: ${input.memories.slice(0, 25).map(x => x.content).join("; ")}`] : []),
  ].join("\n").slice(0, 3000);
}

export type GenerateInput = { system: string; messages: { role: "user" | "assistant"; content: string }[]; tools?: CoachToolName[]; run: (name: CoachToolName, input: unknown) => Promise<unknown> };
export type Generate = (input: GenerateInput) => Promise<{ text: string; inputTokens: number; outputTokens: number }>;
/** Lovable AI Gateway through the Vercel AI SDK, with tool calling. Server-only. */
export const gatewayGenerate = (apiKey: string | undefined): Generate => async ({ system, messages, run, tools: offered = coachToolNames }) => {
  if (!apiKey) throw new Error("AI is not configured for this app.");
  const [{ createOpenAI }, { stepCountIs, streamText, tool }] = await Promise.all([import("@ai-sdk/openai"), import("ai")]);
  let runId: string | undefined;
  const provider = createOpenAI({
    baseURL: GATEWAY, apiKey, headers: { "Lovable-API-Key": apiKey, "X-Lovable-AIG-SDK": "vercel-ai-sdk" },
    fetch: async (input, init) => {
      const headers = new Headers(init?.headers);
      if (runId) headers.set("X-Lovable-AIG-Run-ID", runId);
      const res = await fetch(input, { ...init, headers });
      runId ??= res.headers.get("X-Lovable-AIG-Run-ID") ?? undefined;
      if (!res.ok) { const body = await res.clone().text().catch(() => ""); console.error("AI gateway error", res.status, body.slice(0, 300)); throw new CoachAiError(res.status); }
      return res;
    },
  });
  const tools = Object.fromEntries(offered.map(name => [name, tool({ description: descriptions[name], inputSchema: schemas[name], execute: async (input: unknown) => run(name, input) })]));
  let failure: unknown;
  const result = streamText({
    model: provider.responses(COACH_CHAT_MODEL), system, messages, tools, stopWhen: stepCountIs(MAX_STEPS),
    onError: ({ error }) => { failure = error; },
    providerOptions: { openai: { store: false, reasoningEffort: "low", include: ["reasoning.encrypted_content"] } },
  });
  const text = (await result.text).trim();
  if (failure) throw failure;
  const usage = await result.totalUsage;
  return { text, inputTokens: usage.inputTokens ?? 0, outputTokens: usage.outputTokens ?? 0 };
};
export class CoachAiError extends Error { constructor(readonly status: number) { super("AI gateway error"); } }
const aiMessage = (e: unknown) => e instanceof CoachAiError && e.status === 402 ? "The AI coach is out of credits right now. Please tell your coach."
  : e instanceof CoachAiError && e.status === 429 ? "The AI coach is busy. Wait a minute and try again."
  : "The AI coach couldn't reply just now. Your message was kept — try again in a moment.";

type Base = { db: Db; userId: string; now: Date };
async function loadProfile(base: Base): Promise<{ profile: CoachProfile; unit: WeightUnit; name: string }> {
  const [cp, me] = await Promise.all([
    base.db.from("coach_profiles").select("*").eq("user_id", base.userId).maybeSingle(),
    base.db.from("profiles").select("full_name,unit").eq("id", base.userId).maybeSingle(),
  ]);
  const d = defaultProfile(), row = cp.data ?? {};
  const profile = Object.fromEntries(Object.keys(d).map(k => [k, row[k] ?? d[k as keyof CoachProfile]])) as CoachProfile;
  if (!validTimezone(profile.timezone)) profile.timezone = d.timezone;
  return { profile, unit: profile.units ?? unitOf(me.data?.unit), name: (me.data?.full_name ?? "").split(" ")[0] ?? "" };
}
async function thread(base: Base, create: boolean): Promise<string | null> {
  const t = await base.db.from("coach_threads").select("id").eq("user_id", base.userId).order("created_at", { ascending: false }).limit(1).maybeSingle();
  if (t.data?.id || !create) return t.data?.id ?? null;
  const made = await base.db.from("coach_threads").insert({ user_id: base.userId, title: "Coach chat" }).select("id").single();
  if (made.error || !made.data) throw new Error("Chat could not be started.");
  return made.data.id;
}
export const toMessage = (r: { id: string; role: "user" | "assistant"; content: string; tool_calls: unknown; created_at: string }): ChatMessage => ({ id: r.id, role: r.role, content: r.content, cards: Array.isArray(r.tool_calls) ? r.tool_calls as CoachCard[] : [], created_at: r.created_at });
async function usageNow(base: Base): Promise<{ usage: CoachUsage; voice: CoachUsage; live: CoachUsage }> {
  const date = coachDay(base.now, "America/New_York", 0);
  const [u, l, v, c] = await Promise.all([
    base.db.from("coach_usage").select("messages,voice_notes,live_seconds").eq("user_id", base.userId).eq("usage_date", date).maybeSingle(),
    base.db.rpc("coach_daily_message_limit"),
    base.db.rpc("coach_daily_voice_limit"),
    base.db.rpc("coach_daily_live_seconds_limit"),
  ]);
  return { live: { used: u.data?.live_seconds ?? 0, limit: typeof c.data === "number" ? c.data : 900 }, usage: { used: u.data?.messages ?? 0, limit: typeof l.data === "number" ? l.data : 60 }, voice: { used: u.data?.voice_notes ?? 0, limit: typeof v.data === "number" ? v.data : 40 } };
}
export async function loadCoachChat(base: Base): Promise<CoachChatState> {
  const [{ profile }, id, { usage, voice, live }] = await Promise.all([loadProfile(base), thread(base, false), usageNow(base)]);
  const [{ summary }, rows] = await Promise.all([
    readDay({ ...base, profile }, coachDay(base.now, profile.timezone, profile.day_cutoff_hour)),
    id ? base.db.from("coach_messages").select("id,role,content,tool_calls,created_at").eq("thread_id", id).eq("user_id", base.userId).order("created_at", { ascending: false }).limit(60) : Promise.resolve({ data: [] }),
  ]);
  return { messages: ((rows.data ?? []) as Parameters<typeof toMessage>[0][]).map(toMessage).reverse(), today: summary, usage, voice, live };
}

export type TurnDeps = Base & { usdaKey?: string | undefined; usda?: typeof usdaRequest; fetcher?: typeof fetch; aiKey?: string | undefined };
/** What one coach turn needs: the member's tool context, thread, instructions and recent history. Shared by typed chat and live calls. */
export async function coachTurn(deps: TurnDeps) {
  const { profile, unit, name } = await loadProfile(deps);
  const ctx: CoachCtx = { db: deps.db, userId: deps.userId, now: deps.now, profile, unit, cards: [], usdaKey: deps.usdaKey, aiKey: deps.aiKey, ...(deps.usda ? { usda: deps.usda } : {}), ...(deps.fetcher ? { fetcher: deps.fetcher } : {}) };
  const threadId: string = await thread(deps, true) ?? "";
  if (!threadId) throw new Error("Chat could not be started.");
  const [memories, history, { summary }] = await Promise.all([
    deps.db.from("coach_memories").select("id,category,content,source").eq("user_id", deps.userId).is("archived_at", null).order("created_at").limit(100),
    deps.db.from("coach_messages").select("role,content,tool_calls").eq("thread_id", threadId).eq("user_id", deps.userId).order("created_at", { ascending: false }).limit(HISTORY_MESSAGES),
    readDay(ctx, today(ctx)),
  ]);
  const past = ((history.data ?? []) as { role: "user" | "assistant"; content: string; tool_calls: unknown }[]).reverse().map(m => {
    const cards = Array.isArray(m.tool_calls) ? m.tool_calls as CoachCard[] : [];
    return { role: m.role, content: [m.content, ...cards.map(c => `[card: ${cardNote(c)}]`)].filter(Boolean).join("\n") || "(no text)" };
  });
  const remembered = (memories.data ?? []) as CoachMemory[];
  const system = buildCoachPrompt({ name, profile, unit, memories: remembered, summary, now: deps.now });
  return { ctx, threadId, system, past, name, snapshot: buildVoiceSnapshot({ profile, memories: remembered, summary }) };
}

export type ChatDeps = Base & { generate: Generate; usdaKey?: string | undefined; usda?: typeof usdaRequest; fetcher?: typeof fetch; aiKey?: string | undefined };
/** `voice` marks a message the member dictated (and could edit) before sending. */
export async function runCoachChat(deps: ChatDeps, text: string, opts: { voice?: boolean } = {}): Promise<CoachReply> {
  // The cap is checked and counted in the database before any AI call.
  const gate = await deps.db.rpc("consume_coach_message");
  const g = gate.data as { allowed?: boolean; reason?: string; used?: number; limit?: number } | null;
  if (gate.error || !g) return { ok: false, code: "ai", message: "The AI coach is unavailable right now.", usage: null };
  const usage: CoachUsage = { used: g.used ?? 0, limit: g.limit ?? 60 };
  if (!g.allowed) return g.reason === "cap" ? { ok: false, code: "cap", message: capMessage(usage.limit), usage } : { ok: false, code: "access", message: "The AI coach is available with an active plan or trial.", usage: null };
  const { ctx, threadId, system, past } = await coachTurn(deps);
  const saved = await deps.db.from("coach_messages").insert({ thread_id: threadId, user_id: deps.userId, role: "user", content: text }).select("id,role,content,tool_calls,created_at").single();
  if (saved.error || !saved.data) return { ok: false, code: "ai", message: "Your message couldn't be saved. Try again.", usage };
  let out: Awaited<ReturnType<Generate>>;
  try {
    out = await deps.generate({ system: opts.voice ? `${system}\n${VOICE_NOTE_RULE}` : system, messages: [...past, { role: "user", content: text }], tools: opts.voice ? [...coachToolNames, ...VOICE_TOOLS] : coachToolNames, run: (tool, input) => runCoachTool(ctx, tool, input) });
  } catch (e) {
    if (!(e instanceof CoachAiError)) console.error("coach chat failed");
    return { ok: false, code: "ai", message: aiMessage(e), usage };
  }
  const content = out.text || (ctx.cards.length ? "Here you go — check the card below." : "I didn't catch that. Could you say it another way?");
  const reply = await deps.db.from("coach_messages").insert({ thread_id: threadId, user_id: deps.userId, role: "assistant", content, tool_calls: ctx.cards, input_tokens: out.inputTokens, output_tokens: out.outputTokens }).select("id,role,content,tool_calls,created_at").single();
  await deps.db.rpc("add_coach_tokens", { _tokens: Math.round(out.inputTokens + out.outputTokens) });
  if (reply.error || !reply.data) return { ok: false, code: "ai", message: "The reply couldn't be saved. Try again.", usage };
  const after = await readDay(ctx, today(ctx));
  return { ok: true, messages: [toMessage(saved.data), toMessage(reply.data)], today: after.summary, usage };
}

/** Member tapped Confirm or Cancel on a card. Writes run as the signed-in member; ids in the card are never trusted for ownership. */
export async function confirmCoachCard(base: Base, input: { messageId: string; cardId: string; accept: boolean }): Promise<{ cards: CoachCard[]; error: string | null }> {
  const read = async () => { const r = await base.db.from("coach_messages").select("tool_calls").eq("id", input.messageId).eq("user_id", base.userId).maybeSingle(); return Array.isArray(r.data?.tool_calls) ? r.data.tool_calls as CoachCard[] : null; };
  const cards = await read();
  const card = cards?.find(c => c.id === input.cardId);
  if (!cards || !card) throw new Error("That card is no longer available.");
  if (card.status !== "pending") return { cards, error: null };
  const write = (status: CoachCard["status"], error?: string) => cards.map(c => { if (c.id !== card.id) return c; const { error: _old, ...rest } = c; return { ...rest, status, ...(error ? { error } : {}) } as CoachCard; });
  // Claim the card so a double tap can't save twice.
  const claimed = await base.db.from("coach_messages").update({ tool_calls: write(input.accept ? "saving" : "cancelled") }).eq("id", input.messageId).eq("user_id", base.userId).contains("tool_calls", JSON.stringify([{ id: card.id, status: "pending" }])).select("id");
  if (claimed.error || !claimed.data?.length) return { cards: (await read()) ?? cards, error: null };
  if (!input.accept) return { cards: write("cancelled"), error: null };
  let result: unknown, failure: string | null = null;
  try { result = await applyCard(base, card); } catch (e) { failure = e instanceof Error && e.message ? e.message : "That couldn't be saved."; }
  const final = failure ? write("pending", failure) : write("confirmed");
  await base.db.from("coach_messages").update({ tool_calls: final }).eq("id", input.messageId).eq("user_id", base.userId);
  if (!failure) await logAction(base, card.kind, card, result);
  return { cards: final, error: failure };
}
async function applyCard(base: Base, card: CoachCard): Promise<unknown> {
  const { db, userId } = base;
  if (card.kind === "food_log") {
    const date = day.parse(card.date), meal = z.enum(meals).parse(card.meal);
    // Recompute every row from the food and portion; stored totals are display only.
    const rows = card.rows.map(r => { const food = foodSchema.parse(r.food); return { client_id: userId, diary_date: date, meal, food, ...portionFields(food, r.amount, r.unit) }; });
    const saved = await db.from("food_diary_entries").insert(rows).select("id");
    if (saved.error) throw new Error("Couldn't save these foods. Nothing was logged.");
    return { entries: (saved.data ?? []).map((r: { id: string }) => r.id) };
  }
  if (card.kind === "food_edit") return replaceFoodEntry(db, userId, { id: card.entryId, amount: card.amount, unit: card.unit });
  if (card.kind === "food_delete") {
    const r = await db.from("food_diary_entries").delete().eq("id", card.entryId).eq("client_id", userId).select("id");
    if (r.error || !r.data?.length) throw new Error("Couldn't remove that food.");
    return { deleted: card.entryId };
  }
  if (card.kind === "workout_log") {
    const data = workoutLogInput.parse({ date: card.date, name: card.name, notes: card.notes, exercises: card.exercises.map(e => ({ name: e.name, sets: e.sets.map(s => ({ reps: s.reps, ...(s.weight_lb === null ? {} : { weight_lb: s.weight_lb }) })) })) });
    const r = await db.rpc("coach_log_workout", { _payload: { date: data.date, name: data.name, notes: data.notes, exercises: data.exercises.map(e => ({ ...e, sets: e.sets.map(s => ({ ...s, weight_kg: s.weight_lb === undefined ? null : toKg(s.weight_lb, "lb") })) })) } });
    if (r.error) throw new Error("Couldn't save the workout.");
    return r.data;
  }
  if (card.kind === "workout_plan") {
    const exercises = planExercises.parse(card.exercises);
    const r = await db.rpc("coach_plan_workout", { _payload: { date: day.parse(card.date), name: planName.parse(card.name), instructions: card.instructions, blocks: buildPlanBlocks(exercises) } });
    if (r.error) throw new Error("Couldn't schedule the workout.");
    return r.data;
  }
  throw new Error("Nothing to confirm.");
}

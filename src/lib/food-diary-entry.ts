import { portionGrams, scaleFood, type Food } from "./food-diary";

/** Diary columns for one food at a validated portion. Throws when the portion has no validated conversion. */
export function portionFields(food: Food, amount: number, unit: string) {
  const totals = scaleFood(food, amount, unit);
  const grams = unit === "serving" && !food.servingGrams ? null : portionGrams(food, amount, unit);
  return { amount, unit, portion_quantity: amount, portion_unit: unit === "serving" ? food.servingDescription ? `serving (${food.servingDescription})` : "label serving" : unit, portion_grams: grams, ...totals };
}

/** Insert-first replacement of the member's own entry; the original stays until the new row is saved. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function replaceFoodEntry(db: any, userId: string, data: { id: string; amount: number; unit: string }) {
  const old = await db.from("food_diary_entries").select("*").eq("id", data.id).eq("client_id", userId).maybeSingle();
  if (old.error || !old.data || old.data.client_id !== userId) throw new Error("You can only edit your own foods.");
  const row = old.data;
  const food = row.food as unknown as Food;
  const totals = scaleFood(food, data.amount, data.unit);
  const grams = data.unit === "serving" && food.basis === "serving" && !food.servingGrams ? null : portionGrams(food, data.amount, data.unit);
  const replacement = await db.from("food_diary_entries").insert({ client_id: userId, diary_date: row.diary_date, meal: row.meal, food: row.food, created_at: row.created_at, amount: data.amount, unit: data.unit, portion_quantity: data.amount, portion_unit: data.unit === "serving" ? food.servingDescription ? `serving (${food.servingDescription})` : "label serving" : data.unit, portion_grams: grams, ...totals }).select("id").single();
  if (replacement.error || !replacement.data) throw new Error("Couldn't save changes. Your original food is unchanged.");
  const removed = await db.from("food_diary_entries").delete().eq("id", data.id).eq("client_id", userId).select("id");
  if (removed.error || !removed.data?.length) {
    const rollback = await db.from("food_diary_entries").delete().eq("id", replacement.data.id).eq("client_id", userId);
    throw new Error(rollback.error ? "Your original food is safe, but a duplicate may remain. Reload your diary before trying again." : "Couldn't save changes. Your original food is unchanged.");
  }
  return { ok: true as const, id: replacement.data.id as string };
}

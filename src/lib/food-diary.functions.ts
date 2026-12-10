import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { meals, normalizeGtin, portionGrams, scaleFood, type Food } from "./food-diary";
import { diaryTargetsSchema } from "./food-diary-targets";
import { foodSchema } from "./food-schema";
const daySchema = z.object({ clientId: z.string().uuid(), date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) });
export const saveDiaryTargets = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator(diaryTargetsSchema).handler(async ({ data, context }) => {
  setResponseHeader("Cache-Control", "no-store");
  if (data.clientId === context.userId) throw new Error("Only your assigned coach can set nutrition targets.");
  const [role, access] = await Promise.all([
    context.supabase.rpc("has_role", { _user_id: context.userId, _role: "coach" }),
    context.supabase.rpc("diary_can_read", { _client: data.clientId }),
  ]);
  if (role.error || !role.data || access.error || !access.data) throw new Error("Targets are only available for your actively assigned clients.");
  const result = await context.supabase.from("food_diary_targets").upsert({
    client_id: data.clientId,
    coach_id: context.userId,
    calories: data.calories,
    protein: data.protein,
    carbs: data.carbs,
    fat: data.fat,
    updated_at: new Date().toISOString(),
  }, { onConflict: "client_id" }).select("calories,protein,carbs,fat").single();
  if (result.error || !result.data) throw new Error("Couldn't save targets. Check access and try again.");
  return result.data;
});
export const getDiary = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator(daySchema).handler(async ({ data, context }) => {
  setResponseHeader("Cache-Control", "no-store");
  const allowed = await context.supabase.rpc("diary_can_read", { _client: data.clientId });
  if (allowed.error || !allowed.data) throw new Error("This diary is not available to your account.");
  const [entries, targets, recent, favorites] = await Promise.all([
    context.supabase.from("food_diary_entries").select("*").eq("client_id", data.clientId).eq("diary_date", data.date).order("created_at"),
    context.supabase.from("food_diary_targets").select("*").eq("client_id", data.clientId).maybeSingle(),
    context.supabase.from("food_diary_entries").select("food").eq("client_id", data.clientId).order("created_at", { ascending: false }).limit(30),
    context.supabase.from("food_diary_favorites").select("id,food").eq("client_id", data.clientId).limit(100),
  ]);
  if (entries.error || targets.error || recent.error || favorites.error) throw new Error("Couldn't load the diary. Try again.");
  return { entries: entries.data ?? [], targets: targets.data, recent: recent.data ?? [], favorites: favorites.data ?? [] };
});
export const searchFood = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator(z.object({ query: z.string().trim().min(1).max(100), barcode: z.boolean().default(false) })).handler(async ({ data, context }) => {
  setResponseHeader("Cache-Control", "no-store");
  const access = await context.supabase.rpc("diary_can_read", { _client: context.userId });
  if (!access.data || access.error) throw new Error("Food search is unavailable to your account.");
  if (data.barcode && !normalizeGtin(data.query)) return { error: "Enter a valid UPC or EAN, including all leading zeros.", foods: [] };
  const usda = await import("./usda.server");
  if (data.barcode) return usda.barcodeSearch(process.env["USDA_API_KEY"], data.query);
  const { usdaRequest, searchMatches } = usda;
  const result = await usdaRequest(process.env["USDA_API_KEY"], "foods/search", { query: data.query, pageSize: 20 });
  if ("error" in result) return { error: result.error, foods: [] };
  return { error: null, foods: searchMatches(result.data) };
});
export const lookupBarcode = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator(z.object({ code: z.string().trim().min(1).max(20) })).handler(async ({ data, context }) => {
  setResponseHeader("Cache-Control", "no-store");
  const access = await context.supabase.rpc("diary_can_read", { _client: context.userId });
  if (!access.data || access.error) throw new Error("Food search is unavailable to your account.");
  if (!normalizeGtin(data.code)) return { error: "Enter a valid UPC or EAN, including all leading zeros.", food: null };
  const { lookupBarcodeWithFallback } = await import("./open-food-facts.server");
  return lookupBarcodeWithFallback(process.env["USDA_API_KEY"], data.code);
});
export const getFood = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator(z.number().int().positive()).handler(async ({ data, context }) => {
  setResponseHeader("Cache-Control", "no-store");
  const access = await context.supabase.rpc("diary_can_read", { _client: context.userId });
  if (!access.data || access.error) throw new Error("Food search is unavailable to your account.");
  const { usdaRequest, parseFdc } = await import("./usda.server");
  const result = await usdaRequest(process.env["USDA_API_KEY"], `food/${data}`);
  if ("error" in result) return { error: result.error, food: null };
  return { error: null, food: parseFdc(result.data) };
});
export const saveFood = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator(daySchema.extend({ meal: z.enum(meals), food: foodSchema, amount: z.number().positive().max(100000), unit: z.string().max(300) })).handler(async ({ data, context }) => {
  setResponseHeader("Cache-Control", "no-store");
  if (data.clientId !== context.userId) throw new Error("You can only log your own foods.");
  // These are explicit client-reported diary entries, not verified intake.
  const totals = scaleFood(data.food as Food, data.amount, data.unit);
  const grams = data.unit === "serving" && !data.food.servingGrams ? null : portionGrams(data.food as Food, data.amount, data.unit);
  const result = await context.supabase.from("food_diary_entries").insert({ client_id: context.userId, diary_date: data.date, meal: data.meal, food: data.food, amount: data.amount, unit: data.unit, portion_quantity: data.amount, portion_unit: data.unit === "serving" ? data.food.servingDescription ? `serving (${data.food.servingDescription})` : "label serving" : data.unit, portion_grams: grams, ...totals });
  if (result.error) throw new Error("Couldn't save this food. Check access and try again.");
  return { ok: true };
});
// No UPDATE grant is needed: RLS-scoped insert-first replacement preserves history.
export const updateFoodEntry = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator(z.object({ id: z.string().uuid(), amount: z.number().finite().positive().max(100000), unit: z.string().min(1).max(300) })).handler(async ({ data, context }) => {
  setResponseHeader("Cache-Control", "no-store");
  const db = context.supabase;
  const old = await db.from("food_diary_entries").select("*").eq("id", data.id).eq("client_id", context.userId).maybeSingle();
  if (old.error || !old.data || old.data.client_id !== context.userId) throw new Error("You can only edit your own foods.");
  const row = old.data;
  const food = row.food as unknown as Food;
  const totals = scaleFood(food, data.amount, data.unit);
  const grams = data.unit === "serving" && food.basis === "serving" && !food.servingGrams ? null : portionGrams(food, data.amount, data.unit);
  const replacement = await db.from("food_diary_entries").insert({ client_id: context.userId, diary_date: row.diary_date, meal: row.meal, food: row.food, created_at: row.created_at, amount: data.amount, unit: data.unit, portion_quantity: data.amount, portion_unit: data.unit === "serving" ? food.servingDescription ? `serving (${food.servingDescription})` : "label serving" : data.unit, portion_grams: grams, ...totals }).select("id").single();
  if (replacement.error || !replacement.data) throw new Error("Couldn't save changes. Your original food is unchanged.");
  const removed = await db.from("food_diary_entries").delete().eq("id", data.id).eq("client_id", context.userId).select("id");
  if (removed.error || !removed.data?.length) {
    const rollback = await db.from("food_diary_entries").delete().eq("id", replacement.data.id).eq("client_id", context.userId);
    throw new Error(rollback.error ? "Your original food is safe, but a duplicate may remain. Reload your diary before trying again." : "Couldn't save changes. Your original food is unchanged.");
  }
  return { ok: true };
});
export const deleteFood = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator(z.string().uuid()).handler(async ({ data, context }) => {
  setResponseHeader("Cache-Control", "no-store");
  const r = await context.supabase.from("food_diary_entries").delete().eq("id", data).eq("client_id", context.userId);
  if (r.error) throw new Error("Couldn't remove food.");
  return { ok: true };
});
export const favoriteFood = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator(z.object({ food: foodSchema, removeId: z.string().uuid().optional() })).handler(async ({ data, context }) => {
  setResponseHeader("Cache-Control", "no-store");
  const r = data.removeId ? await context.supabase.from("food_diary_favorites").delete().eq("id", data.removeId).eq("client_id", context.userId) : await context.supabase.from("food_diary_favorites").insert({ client_id: context.userId, food: data.food });
  if (r.error) throw new Error("Couldn't update favorites.");
  return { ok: true };
});
export const copyMeal = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator(z.object({ from: daySchema.shape.date, to: daySchema.shape.date, meal: z.enum(meals) })).handler(async ({ data, context }) => {
  setResponseHeader("Cache-Control", "no-store");
  if (data.from === data.to) throw new Error("Choose a different day.");
  const rows = await context.supabase.from("food_diary_entries").select("*").eq("client_id", context.userId).eq("diary_date", data.from).eq("meal", data.meal);
  if (rows.error) throw new Error("Couldn't read that meal.");
  if (!rows.data?.length) throw new Error("No foods in that meal.");
  const r = await context.supabase.from("food_diary_entries").insert(rows.data.map(({ id: _id, created_at: _created, ...row }) => ({ ...row, diary_date: data.to })));
  if (r.error) throw new Error("Couldn't copy meal.");
  return { ok: true };
});
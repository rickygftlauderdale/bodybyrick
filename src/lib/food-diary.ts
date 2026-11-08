export const meals = ["breakfast", "lunch", "dinner", "snacks"] as const;
export type Meal = typeof meals[number];
export const nutrients = ["calories", "protein", "carbs", "fat"] as const;
export type Nutrients = Record<typeof nutrients[number], number | null>;
export type Food = { id: number | null; name: string; brand: string; source: string; basis: "100g" | "serving"; values: Nutrients; portions: { label: string; grams: number }[]; servingGrams: number | null };
export const emptyNutrients = (): Nutrients => ({ calories: null, protein: null, carbs: null, fat: null });
export function scaleFood(food: Food, amount: number, unit: string): Nutrients {
  if (!Number.isFinite(amount) || amount <= 0 || amount > 100000) throw new Error("Enter a positive amount.");
  let factor: number;
  if (unit === "serving" && food.basis === "serving") factor = amount;
  else {
    const grams = unit === "g" ? amount : amount * (food.portions.find(p => p.label === unit)?.grams ?? NaN);
    const basis = food.basis === "100g" ? 100 : food.servingGrams;
    if (!basis || !Number.isFinite(grams) || grams <= 0) throw new Error("No validated gram conversion for this portion.");
    factor = grams / basis;
  }
  return Object.fromEntries(nutrients.map(n => [n, food.values[n] === null ? null : food.values[n] * factor])) as Nutrients;
}
export function totalNutrients(rows: Nutrients[]): { values: Nutrients; incomplete: boolean } {
  return { values: Object.fromEntries(nutrients.map(n => [n, rows.some(r => r[n] === null) ? null : rows.reduce((s, r) => s + (r[n] ?? 0), 0)])) as Nutrients, incomplete: rows.some(r => nutrients.some(n => r[n] === null)) };
}
// Preserve identifiers as strings. Only zero-padded consumer GTIN equivalents
// are equal; packaging-level GTIN-14 indicators never collapse to UPC/EAN.
export function normalizeGtin(input: string): string | null {
  const s = input.trim();
  if (!/^\d+$/.test(s) || ![8, 12, 13, 14].includes(s.length)) return null;
  let sum = 0;
  for (let i = s.length - 2, pos = 0; i >= 0; i--, pos++) sum += Number(s[i]) * (pos % 2 === 0 ? 3 : 1);
  if ((10 - sum % 10) % 10 !== Number(s.at(-1))) return null;
  return s.padStart(14, "0");
}
export const exactUpc = (a: string, b: string) => normalizeGtin(a) !== null && normalizeGtin(a) === normalizeGtin(b);
export function diaryPreviewHost(host: string) {
  const h = host.toLowerCase();
  return h === "localhost" || h === "127.0.0.1" || h === "id-preview--7ce14447-7164-4c3b-ba2f-582e651c7b4e.lovable.app";
}
type FdcDetail = { fdcId: number; description: string; brandOwner?: string; dataType: string; servingSize?: number; servingSizeUnit?: string; householdServingFullText?: string; labelNutrients?: Record<string, { value?: number }>; foodNutrients?: { nutrient: { id: number; unitName: string }; amount?: number }[]; foodPortions?: { amount?: number; gramWeight?: number; portionDescription?: string; modifier?: string; measureUnit?: { name: string } }[] };
const value = (n: unknown): number | null => typeof n === "number" && Number.isFinite(n) && n >= 0 ? n : null;
export function parseFdc(food: FdcDetail): Food {
  const label = food.dataType === "Branded" && food.labelNutrients && Object.keys(food.labelNutrients).length > 0;
  const servingGrams = ["g", "grm"].includes(food.servingSizeUnit?.toLowerCase() ?? "") && value(food.servingSize) ? food.servingSize ?? null : null;
  const ids = { calories: [1008, 2048, 2047], protein: [1003], carbs: [1005], fat: [1004] };
  const labelKeys = { calories: "calories", protein: "protein", carbs: "carbohydrates", fat: "fat" };
  const values = Object.fromEntries(nutrients.map(n => {
    const found = ids[n].map(id => food.foodNutrients?.find(v => v.nutrient.id === id && v.nutrient.unitName.toLowerCase() === (n === "calories" ? "kcal" : "g"))).find(Boolean);
    return [n, label ? value(food.labelNutrients?.[labelKeys[n]]?.value) : value(found?.amount)];
  })) as Nutrients;
  const portions: Food["portions"] = [];
  if (servingGrams) portions.push({ label: food.householdServingFullText || "USDA serving", grams: servingGrams });
  for (const [i, p] of (food.foodPortions ?? []).entries()) {
    if (!p.gramWeight || p.gramWeight <= 0 || !p.amount || p.amount <= 0) continue;
    portions.push({ label: `${p.amount} ${p.portionDescription || p.modifier || p.measureUnit?.name || "portion"} (${p.gramWeight} g) · ${i + 1}`, grams: p.gramWeight });
  }
  return { id: food.fdcId, name: food.description, brand: food.brandOwner ?? "", source: food.dataType, basis: label ? "serving" : "100g", values, portions, servingGrams };
}
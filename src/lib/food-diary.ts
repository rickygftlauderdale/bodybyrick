export const meals = ["breakfast", "lunch", "dinner", "snacks"] as const;
export type Meal = typeof meals[number];
export const nutrients = ["calories", "protein", "carbs", "fat"] as const;
export type Nutrients = Record<typeof nutrients[number], number | null>;
export type Food = { id: number | null; name: string; brand: string; source: string; basis: "100g" | "serving"; values: Nutrients; portions: { label: string; grams: number }[]; servingGrams: number | null; servingDescription?: string };
export const emptyNutrients = (): Nutrients => ({ calories: null, protein: null, carbs: null, fat: null });
export const OUNCE_GRAMS = 28.3495;
export function portionGrams(food: Food, amount: number, unit: string): number {
  if (!Number.isFinite(amount) || amount <= 0 || amount > 100000) throw new Error("Enter a positive amount.");
  const weight = unit === "g" ? 1 : unit === "oz" ? OUNCE_GRAMS : unit === "serving" ? food.servingGrams : food.portions.find(p => p.label === unit)?.grams;
  if (!weight || !Number.isFinite(weight) || weight <= 0) throw new Error("No validated gram conversion for this portion.");
  return amount * weight;
}
/** Uses stored labels unchanged, including legacy portions in favorites/recents. */
export function defaultPortion(food: Food): { amount: number; unit: string } {
  if (food.basis === "serving") return { amount: 1, unit: "serving" };
  const valid = food.portions.filter(p => Number.isFinite(p.grams) && p.grams > 0);
  const household = valid.find(p => /\b(medium|large|small|slice|piece|each|unit|whole|fruit|item|cup|tbsp|tsp|tablespoon|teaspoon|patty|egg|can|bottle|bar|container)s?\b/i.test(p.label));
  const portion = household ?? valid[0];
  return portion ? { amount: 1, unit: portion.label } : { amount: 100, unit: "g" };
}
export const BARCODE_NOT_FOUND = "We couldn't find that barcode. Try typing the numbers, searching by name, or add a custom food.";
export const FOOD_NETWORK_ERROR = "Couldn't reach the food database. Try again.";
export function portionUnits(food: Food) {
  return [{ label: "grams", value: "g" }, { label: "oz", value: "oz" },
    ...(food.basis === "serving" ? [{ label: food.servingDescription ? `Serving (${food.servingDescription})` : "Label serving", value: "serving" }] : []),
    ...food.portions.filter(p => Number.isFinite(p.grams) && p.grams > 0).map(p => ({ label: p.label, value: p.label }))];
}
export function entryPortion(row: { amount: number; unit: string; portion_quantity?: number | null; portion_unit?: string | null; portion_grams?: number | null }) {
  if (row.portion_quantity == null || !row.portion_unit) return `${row.amount} ${row.unit}`;
  const label = `${row.portion_quantity} ${row.portion_unit}`;
  return row.portion_grams == null || row.portion_unit === "g" ? label : `${label} (${Number(row.portion_grams.toFixed(2))} g)`;
}
export function scaleFood(food: Food, amount: number, unit: string): Nutrients {
  if (!Number.isFinite(amount) || amount <= 0 || amount > 100000) throw new Error("Enter a positive amount.");
  let factor: number;
  if (unit === "serving" && food.basis === "serving") factor = amount;
  else {
    const grams = portionGrams(food, amount, unit);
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
type FdcDetail = { fdcId: number; description: string; brandOwner?: string; brandName?: string; dataType: string; servingSize?: number; servingSizeUnit?: string; householdServingFullText?: string; labelNutrients?: Record<string, { value?: number }>; foodNutrients?: { nutrient: { id: number; unitName: string }; amount?: number }[]; foodPortions?: { amount?: number; gramWeight?: number; portionDescription?: string; modifier?: string; measureUnit?: { name: string } }[] };
const value = (n: unknown): number | null => typeof n === "number" && Number.isFinite(n) && n >= 0 ? n : null;
export function parseFdc(food: FdcDetail): Food {
  const label = food.dataType === "Branded" && food.labelNutrients && Object.keys(food.labelNutrients).length > 0;
  const sizeUnit = servingUnit(food.servingSizeUnit);
  const servingGrams = value(food.servingSize) && (sizeUnit === "g" || sizeUnit === "oz") ? (food.servingSize ?? 0) * (sizeUnit === "oz" ? OUNCE_GRAMS : 1) : null;
  const ids = { calories: [1008, 2048, 2047], protein: [1003], carbs: [1005], fat: [1004] };
  const labelKeys = { calories: "calories", protein: "protein", carbs: "carbohydrates", fat: "fat" };
  const values = Object.fromEntries(nutrients.map(n => {
    const found = ids[n].map(id => food.foodNutrients?.find(v => v.nutrient.id === id && v.nutrient.unitName.toLowerCase() === (n === "calories" ? "kcal" : "g"))).find(Boolean);
    return [n, label ? value(food.labelNutrients?.[labelKeys[n]]?.value) : value(found?.amount)];
  })) as Nutrients;
  const portions: Food["portions"] = [];
  if (servingGrams) {
    portions.push({ label: "label serving", grams: servingGrams });
    // Only parse an unambiguous leading quantity tied to the documented serving mass.
    const household = food.householdServingFullText?.match(/^\s*(\d+(?:\.\d+)?(?:\s+\d+\/\d+)?|\d+\/\d+)\s+(cups?|tbsp|tsp|tablespoons?|teaspoons?|pieces?|slices?|units?)\b/i);
    if (household) {
      const parts = household[1]?.split(/\s+/) ?? [];
      const quantity = parts.reduce((sum, part) => { const [a,b] = part.split("/").map(Number); return sum + (b === undefined ? (a ?? NaN) : (a ?? NaN) / b); }, 0);
      if (Number.isFinite(quantity) && quantity > 0 && household[2]) portions.push({ label: household[2].toLowerCase(), grams: servingGrams / quantity });
    }
  }
  for (const [i, p] of (food.foodPortions ?? []).entries()) {
    if (!value(p.gramWeight) || (p.amount !== undefined && !value(p.amount))) continue;
    const measure = p.measureUnit?.name;
    const reliableName = measure && !["undetermined", "not applicable"].includes(measure.toLowerCase());
    const label = reliableName ? `${measure}${p.modifier ? ` · ${p.modifier}` : ""}` : p.portionDescription || p.modifier;
    if (!label) continue;
    // Normalize only newly fetched descriptions; never rewrite a stored food.
    const leading = !reliableName ? label.match(/^\s*(\d+(?:\.\d+)?|\.\d+)\s+(.+)$/) : null;
    const count = leading ? Number(leading[1]) : null;
    const grams = reliableName ? (p.gramWeight ?? 0) / (p.amount ?? 1) : count && count > 0 ? (p.gramWeight ?? 0) / count : (p.gramWeight ?? 0);
    const name = reliableName ? label : leading && count && count > 0 ? (leading[2] ?? label).trim() : (p.amount ?? 1) === 1 ? label : `${p.amount} × ${label}`;
    portions.push({ label: portions.some(x => x.label === name) ? `${name} · ${i + 1}` : name, grams });
  }
  const servingDescription = food.dataType === "Branded" ? brandedServingDescription(food.servingSize, food.servingSizeUnit, food.householdServingFullText) : null;
  return { id: food.fdcId, name: food.description, brand: food.brandName?.trim() || food.brandOwner?.trim() || "", source: food.dataType, basis: label ? "serving" : "100g", values, portions, servingGrams, ...(servingDescription ? { servingDescription } : {}) };
}
/** USDA serving unit codes (case-insensitive): weights g/oz, liquids ml/fl oz. Liquids never get gram conversions. */
export function servingUnit(raw: string | undefined): "g" | "oz" | "ml" | "fl oz" | null {
  const u = (raw ?? "").trim().toLowerCase().replace(/[.\s]+/g, " ").trim();
  if (["g", "grm", "gram", "grams", "gm"].includes(u)) return "g";
  if (["oz", "onz", "ounce", "ounces"].includes(u)) return "oz";
  if (["ml", "mlt", "milliliter", "milliliters", "millilitre"].includes(u)) return "ml";
  if (["fl oz", "floz", "flz", "fz", "oza", "fluid ounce", "fluid ounces"].includes(u)) return "fl oz";
  return null;
}
/** Readable label-serving text, e.g. "1 bottle (500 ml)" or "141 g"; drops coded text like "17 OZA". */
export function brandedServingDescription(size: number | undefined, unit: string | undefined, household: string | undefined): string | null {
  const u = servingUnit(unit);
  const sizeText = value(size) && u ? `${Number((size ?? 0).toFixed(2))} ${u}` : null;
  const h = (household ?? "").trim().replace(/\s+/g, " ");
  const coded = !h || /^[\d.\/\s]*[A-Z]{2,4}$/.test(h) || !/[a-z]/i.test(h);
  const readable = coded ? null : h.toLowerCase();
  const out = readable && sizeText && readable !== sizeText ? `${readable} (${sizeText})` : readable ?? sizeText;
  return out ? out.slice(0, 200) : null;
}

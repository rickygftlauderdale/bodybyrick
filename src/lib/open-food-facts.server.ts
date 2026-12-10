import { BARCODE_NOT_FOUND, FOOD_NETWORK_ERROR, normalizeGtin, type Food } from "./food-diary";
import { foodSchema } from "./food-schema";
import { barcodeVariants, lookupBarcodeFood, usdaRequest } from "./usda.server";

type Product = { product_name?: unknown; brands?: unknown; serving_size?: unknown; serving_quantity?: unknown; nutriments?: Record<string, unknown> };
const bounded = (v: unknown, max: number): number | null => typeof v === "number" && Number.isFinite(v) && v >= 0 ? Math.min(v, max) : null;
export function mapOpenFoodFacts(product: Product): Food | null {
  const n = product.nutriments ?? {};
  const calories = bounded(n["energy-kcal_100g"], 1000000);
  if (calories === null) return null;
  const grams = bounded(product.serving_quantity, 100000);
  const description = typeof product.serving_size === "string" ? product.serving_size.trim().slice(0, 200) : "";
  const parsed = foodSchema.safeParse({
    id: null, name: typeof product.product_name === "string" ? product.product_name.trim().slice(0, 300) : "",
    brand: typeof product.brands === "string" ? product.brands.slice(0, 300) : "", source: "Open Food Facts", basis: "100g",
    values: { calories, protein: bounded(n["proteins_100g"], 1000000), carbs: bounded(n["carbohydrates_100g"], 1000000), fat: bounded(n["fat_100g"], 1000000) },
    portions: grams && grams > 0 ? [{ label: "serving", grams }] : [], servingGrams: grams && grams > 0 ? grams : null,
    ...(description ? { servingDescription: description } : {}),
  });
  return parsed.success ? parsed.data : null;
}
export function openFoodFactsVariants(code: string): string[] {
  const normalized = normalizeGtin(code);
  if (!normalized) return [];
  // Only remove consumer zero padding, never a nonzero packaging indicator.
  const shorter = [8, 12, 13].filter(length => normalized.slice(0, 14 - length).split("").every(c => c === "0")).map(length => normalized.slice(-length));
  return [...new Set([...barcodeVariants(code), ...shorter, normalized])];
}
export async function lookupOpenFoodFacts(code: string, fetcher: typeof fetch = fetch) {
  const results = await Promise.all(openFoodFactsVariants(code).map(async variant => {
    try {
      const response = await fetcher(`https://world.openfoodfacts.org/api/v2/product/${variant}.json?fields=product_name,brands,serving_size,serving_quantity,nutriments`, { headers: { "User-Agent": "SideWork/1.0 (food diary)" }, signal: AbortSignal.timeout(10000) });
      if (response.status === 404) return { food: null, failed: false };
      if (!response.ok) return { food: null, failed: true };
      const body = await response.json() as { status?: number; product?: Product };
      return { food: body.status === 1 && body.product ? mapOpenFoodFacts(body.product) : null, failed: false };
    } catch { return { food: null, failed: true }; }
  }));
  return { food: results.find(r => r.food)?.food ?? null, failed: results.some(r => r.failed) };
}
export async function lookupBarcodeWithFallback(key: string | undefined, code: string, provider: typeof usdaRequest = usdaRequest, fetcher: typeof fetch = fetch) {
  let usda: Awaited<ReturnType<typeof lookupBarcodeFood>>;
  try { usda = await lookupBarcodeFood(key, code, provider); } catch { usda = { food: null, error: FOOD_NETWORK_ERROR }; }
  if (usda.food) {
    const parsed = foodSchema.safeParse(usda.food);
    if (parsed.success) return { food: parsed.data, error: null };
  }
  const off = await lookupOpenFoodFacts(code, fetcher);
  if (off.food) return { food: off.food, error: null };
  return { food: null, error: off.failed || usda.error ? FOOD_NETWORK_ERROR : BARCODE_NOT_FOUND };
}
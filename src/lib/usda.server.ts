import { exactUpc, parseFdc } from "./food-diary";
export async function usdaRequest(key: string | undefined, path: string, body?: object, fetcher: typeof fetch = fetch) {
  if (!key) return { error: "USDA setup required. Add USDA_API_KEY securely.", code: "setup" } as const;
  try {
    // USDA accepts the documented API key query parameter. Never log the URL,
    // raw fetch errors or provider responses (which may contain the key).
    const response = await fetcher(`https://api.nal.usda.gov/fdc/v1/${path}?api_key=${encodeURIComponent(key)}`, { method: body ? "POST" : "GET", headers: { "Content-Type": "application/json" }, ...(body ? { body: JSON.stringify(body) } : {}), signal: AbortSignal.timeout(15000) });
    if (!response.ok) return { error: response.status === 429 ? "USDA request limit reached. Try again later or add food manually." : "USDA is unavailable. Try again or add food manually.", code: response.status === 429 ? "quota" : "api" } as const;
    return { data: await response.json() };
  } catch { return { error: "USDA could not be reached. Try again or add food manually.", code: "network" } as const; }
}
type SearchFood = { fdcId: number; description: string; dataType: string; brandOwner?: string; brandName?: string; gtinUpc?: string; packageWeight?: string; servingSize?: number; servingSizeUnit?: string };
export function searchMatches(data: { foods?: SearchFood[] }, barcode?: string) {
  return (data.foods ?? []).filter(f => !barcode || exactUpc(barcode, f.gtinUpc ?? "")).map(f => ({ id: f.fdcId, name: f.description, source: f.dataType, brand: f.brandName?.trim() || f.brandOwner?.trim() || "", ...extras(f) }));
}
// Extra Branded fields only when present, so generic results keep the { id, name, brand, source } shape.
function extras(f: SearchFood) {
  const size = [f.packageWeight, f.servingSize ? `${f.servingSize} ${f.servingSizeUnit ?? ""}` : ""].filter(Boolean).join(" ").trim();
  return { ...(f.brandName ? { brandName: f.brandName } : {}), ...(f.brandOwner ? { brandOwner: f.brandOwner } : {}), ...(f.gtinUpc ? { gtin: f.gtinUpc } : {}), ...(size ? { size } : {}) };
}
/** USDA matches gtinUpc as an exact string, and stores some products zero-padded. */
export function barcodeVariants(code: string): string[] {
  const s = code.trim();
  return [...new Set([s, ...[12, 13, 14].filter(n => n >= s.length).map(n => s.padStart(n, "0"))])];
}
type Provider = typeof usdaRequest;
/** One Branded search per padded variant, merged by fdcId; only exact GTIN equivalents survive. */
export async function barcodeSearch(key: string | undefined, code: string, provider: Provider = usdaRequest) {
  const results = await Promise.all(barcodeVariants(code).map(v => provider(key, "foods/search", { query: v, pageSize: 25, dataType: ["Branded"] })));
  const ok = results.filter((r): r is { data: any } => !("error" in r));
  if (!ok.length) { const first = results[0] as { error: string }; return { error: first.error, foods: [] as ReturnType<typeof searchMatches> }; }
  const seen = new Set<number>(); const merged: SearchFood[] = [];
  for (const r of ok) for (const f of (r.data?.foods ?? []) as SearchFood[]) if (!seen.has(f.fdcId)) { seen.add(f.fdcId); merged.push(f); }
  return { error: null, foods: searchMatches({ foods: merged }, code) };
}
/** Barcode scan → first exact match's full parsed food (servingDescription set for Branded). */
export async function lookupBarcodeFood(key: string | undefined, code: string, provider: Provider = usdaRequest) {
  const search = await barcodeSearch(key, code, provider);
  if (search.error !== null) return { error: search.error, food: null };
  const first = search.foods[0];
  if (!first) return { error: null, food: null };
  const detail = await provider(key, `food/${first.id}`);
  if ("error" in detail) return { error: detail.error, food: null };
  return { error: null, food: parseFdc(detail.data) };
}
export { parseFdc };
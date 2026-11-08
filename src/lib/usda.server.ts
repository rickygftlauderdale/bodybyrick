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
export function searchMatches(data: { foods?: { fdcId: number; description: string; dataType: string; brandOwner?: string; gtinUpc?: string }[] }, barcode?: string) {
  return (data.foods ?? []).filter(f => !barcode || exactUpc(barcode, f.gtinUpc ?? "")).map(f => ({ id: f.fdcId, name: f.description, source: f.dataType, brand: f.brandOwner ?? "" }));
}
export { parseFdc };
/** Pure USDA picker for voice/photo meal scans only (the assistant food-log API keeps its conservative matcher). */
export type MatchCandidate = { id: number; name: string; brand: string; source: string; brandName?: string; brandOwner?: string; gtin?: string; size?: string };
export type ClarifySpec = { prompt: string; options: { label: string; name: string; query: string }[] };
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const sing = (t: string) => t.endsWith("ies") && t.length > 4 ? t.slice(0, -3) + "y" : t.endsWith("oes") ? t.slice(0, -2) : t.length > 3 && t.endsWith("s") && !t.endsWith("ss") ? t.slice(0, -1) : t;
const toks = (s: string) => new Set(norm(s).split(" ").filter(Boolean).map(sing));
const hasAll = (set: Set<string>, words: string) => [...toks(words)].every(w => set.has(w));
const CUTS = /\b(breast|thigh|leg|drumstick|wing|ground|steak|tender|tenders|sirloin|ribeye|brisket|loin|patty|burger|mince|nugget|nuggets|deli|jerky|rib|ribs)\b/;
const GENERIC: Record<string, ClarifySpec> = {
  chicken: { prompt: "Which cut of chicken?", options: [{ label: "Breast", name: "chicken breast", query: "chicken breast" }, { label: "Thigh", name: "chicken thigh", query: "chicken thigh" }, { label: "Leg", name: "chicken leg", query: "chicken leg" }] },
  turkey: { prompt: "Which cut of turkey?", options: [{ label: "Breast", name: "turkey breast", query: "turkey breast" }, { label: "Thigh", name: "turkey thigh", query: "turkey thigh" }, { label: "Leg", name: "turkey leg", query: "turkey leg" }] },
  beef: { prompt: "Which kind of beef?", options: [{ label: "Ground", name: "ground beef", query: "ground beef" }, { label: "Steak", name: "steak", query: "beef steak" }] },
};
/** Only a bare generic protein (no cut said) needs a question; never asks about cooking. */
export function clarifyFor(name: string, query: string): ClarifySpec | null {
  const n = norm(name).replace(/\b(some|cooked|meat)\b/g, " ").trim().replace(/\s+/g, " ");
  const spec = GENERIC[n] ?? GENERIC[sing(n)];
  if (!spec || CUTS.test(norm(query))) return null;
  return spec;
}
type Staple = { when: string[]; unless?: string[]; prefer: string[]; followUp: string };
const poultry = (p: string): Staple[] => [
  { when: [p, "breast"], prefer: ["breast meat only cooked roasted", "breast meat only cooked", "breast skin not eaten"], followUp: `${p} breast meat only cooked roasted` },
  { when: [p, "thigh"], prefer: ["thigh meat only cooked", "thigh skin not eaten"], followUp: `${p} thigh meat only cooked` },
  { when: [p, "drumstick"], prefer: ["drumstick meat only cooked", "drumstick skin not eaten", "leg meat only cooked"], followUp: `${p} drumstick meat only cooked` },
  { when: [p, "leg"], prefer: ["leg meat only cooked", "leg skin not eaten", "drumstick meat only cooked"], followUp: `${p} leg meat only cooked` },
];
export const STAPLES: Staple[] = [
  ...poultry("chicken"), ...poultry("turkey"),
  { when: ["ground", "beef"], prefer: ["beef ground 90 lean cooked", "beef ground cooked"], followUp: "beef ground 90% lean cooked" },
  { when: ["steak"], prefer: ["steak lean cooked broiled", "steak cooked broiled", "steak broiled", "steak grilled", "steak cooked"], followUp: "beef steak lean cooked broiled" },
  { when: ["salmon"], prefer: ["salmon cooked"], followUp: "salmon cooked" },
  { when: ["tilapia"], prefer: ["tilapia cooked"], followUp: "tilapia cooked" },
  { when: ["tuna"], prefer: ["tuna canned water", "tuna cooked"], followUp: "tuna canned in water" },
  { when: ["egg", "white"], prefer: ["egg white cooked", "egg white"], followUp: "egg white cooked" },
  { when: ["egg"], prefer: ["egg whole cooked", "egg whole"], followUp: "egg whole cooked" },
  { when: ["brown", "rice"], prefer: ["rice brown cooked no added fat", "rice brown cooked"], followUp: "Rice, brown, cooked, no added fat" },
  { when: ["rice"], unless: ["brown"], prefer: ["rice white cooked no added fat", "rice white cooked"], followUp: "Rice, white, cooked, no added fat" },
  { when: ["oatmeal"], prefer: ["oatmeal cooked regular no added fat", "oatmeal cooked no added fat", "oatmeal cooked", "oat regular cooked"], followUp: "oatmeal cooked regular no added fat" },
  { when: ["oat"], prefer: ["oatmeal cooked regular no added fat", "oatmeal cooked no added fat", "oat regular cooked", "oatmeal cooked"], followUp: "oatmeal cooked regular no added fat" },
  { when: ["sweet", "potato"], prefer: ["sweet potato cooked no added fat", "sweet potato baked", "sweet potato boiled", "sweet potato cooked"], followUp: "sweet potato cooked no added fat" },
  { when: ["potato"], unless: ["sweet"], prefer: ["potato baked", "potato boiled", "potato cooked"], followUp: "potato baked" },
  { when: ["broccoli"], prefer: ["broccoli cooked no added fat", "broccoli cooked"], followUp: "broccoli cooked no added fat" },
  { when: ["green", "bean"], prefer: ["green bean cooked no added fat", "string bean cooked no added fat", "green bean cooked", "snap bean green cooked"], followUp: "green beans cooked no added fat" },
  { when: ["pasta"], prefer: ["pasta cooked no added fat", "pasta plain cooked", "pasta cooked"], followUp: "pasta cooked no added fat" },
  { when: ["spaghetti"], prefer: ["pasta cooked no added fat", "spaghetti cooked"], followUp: "pasta cooked no added fat" },
  { when: ["bread"], prefer: ["bread white", "bread wheat", "bread whole wheat"], followUp: "bread white" },
  { when: ["toast"], prefer: ["bread white toasted", "bread wheat toasted", "bread white", "bread wheat"], followUp: "bread white toasted" },
  { when: ["corn", "tortilla"], prefer: ["tortilla corn"], followUp: "tortilla corn" },
  { when: ["tortilla"], prefer: ["tortilla flour", "tortilla corn"], followUp: "tortilla flour" },
  { when: ["banana"], prefer: ["banana raw"], followUp: "bananas raw" },
  { when: ["apple"], prefer: ["apple raw"], followUp: "apples raw" },
  { when: ["strawberry"], prefer: ["strawberry raw"], followUp: "strawberries raw" },
  { when: ["blueberry"], prefer: ["blueberry raw"], followUp: "blueberries raw" },
  { when: ["raspberry"], prefer: ["raspberry raw"], followUp: "raspberries raw" },
  { when: ["berry"], prefer: ["berry raw", "berry"], followUp: "mixed berries raw" },
  { when: ["avocado"], prefer: ["avocado raw"], followUp: "avocados raw" },
  { when: ["whey"], prefer: ["whey protein powder", "protein powder whey"], followUp: "whey protein powder" },
  { when: ["protein", "shake"], prefer: ["whey protein powder", "protein powder whey", "protein shake"], followUp: "whey protein powder" },
  { when: ["protein", "powder"], prefer: ["whey protein powder", "protein powder whey"], followUp: "whey protein powder" },
];
export function stapleFor(query: string): Staple | null {
  const t = toks(query);
  return STAPLES.find(s => s.when.every(w => t.has(w)) && !(s.unless ?? []).some(w => t.has(w))) ?? null;
}
const COOKED_FOODS = /\b(chicken|turkey|beef|steak|pork|salmon|tilapia|fish|rice|pasta|spaghetti|noodle|noodles|broccoli|potato|potatoes|egg|eggs|bean|beans|oatmeal|oats)\b/;
const BAD: [RegExp, number][] = [
  [/\bbreaded\b|\bbreading\b/, 10], [/\bfried\b|\bfries\b|\bfry\b/, 10], [/\bbatter(ed)?\b/, 10], [/\bstuffed\b|\bstuffing\b/, 10],
  [/\bskin eaten\b|\bmeat and skin\b|\bwith skin\b/, 10], [/\bas ingredient\b/, 10], [/\bns as to\b/, 8], [/\bmicrowaved\b/, 6],
  [/\bglutinous\b/, 10], [/\bmade with (oil|butter|margarine)\b|\bwith (butter|margarine)\b|\bin oil\b|\bfat added\b/, 8],
  [/\brestaurant\b|\bfast food(s)?\b/, 8], [/\bsauce\b|\bgravy\b|\bwith cheese\b|\bcreamed\b/, 8], [/\bchips?\b|\bmashed\b|\bgarlic\b|\bfrench toast\b/, 8],
  [/\bsalad\b|\bsmoothie\b|\bdessert\b|\bcasserole\b|\bloaf\b|\bnuggets?\b/, 6], [/\btenders?\b/, 4],
];
function penalty(query: string, name: string): number {
  const n = norm(name), q = norm(query);
  let p = 0;
  for (const [re, w] of BAD) if (re.test(n) && !re.test(q)) p += w;
  if (/\braw\b|\buncooked\b|\bdry\b/.test(n) && COOKED_FOODS.test(q) && !/\braw\b/.test(q) && !/\b(powder|protein)\b/.test(q)) p += 6;
  return p;
}
export function scoreCandidate(query: string, c: MatchCandidate): number {
  const n = norm(c.name), q = toks(query), nt = toks(c.name);
  let s = -penalty(query, c.name);
  if (/\bcooked\b|\broasted\b|\bbaked\b|\bboiled\b|\bbroiled\b|\bgrilled\b|\bsteamed\b|\bpoached\b/.test(n)) s += 3;
  if (/\bno (added )?fat( added)?\b|\bfat not added\b/.test(n)) s += 3;
  if (/\bskin not eaten\b|\bmeat only\b|\bskinless\b/.test(n)) s += 3;
  if (/\bfoundation\b|\bsr legacy\b/i.test(c.source)) s += 2; else if (/survey|fndds/i.test(c.source)) s += 1; else if (/branded/i.test(c.source)) s -= 3;
  for (const w of q) if (nt.has(w)) s += 2;
  return s - n.length * 0.02;
}
const NEUTRAL = new Set("cooked raw whole meat only no added fat not eaten skin skinless roasted baked boiled broiled grilled steamed poached ns as to regular plain with without and or fresh from in all type method cooking of the a".split(" "));
const FILLER = new Set("large small medium big little a an the of some my fresh cooked plain piece pieces slice slices one two three four five six seven eight nine ten half couple few".split(" "));
const word = (w: string) => !!w && !/^\d+$/.test(w);
export type MatchCheck = { exact: boolean; assumed: string[]; missing: string[] };
/** How closely a database food fits what was said: `assumed` = words the food adds, `missing` = said words it lacks. */
export function matchCheck(said: string, found: { name: string; brand?: string }): MatchCheck {
  const s = toks(said), f = toks(`${found.brand ?? ""} ${found.name}`);
  const missing = [...new Set(norm(said).split(" ").filter(w => word(w) && !FILLER.has(w) && !f.has(sing(w))))];
  const assumed = [...new Set(norm(found.name).split(" ").filter(w => word(w) && !NEUTRAL.has(w) && !s.has(sing(w))))];
  return { exact: !missing.length && !assumed.length, assumed, missing };
}
const exactCost = (query: string, c: MatchCandidate) => { const m = matchCheck(query, c); return m.assumed.length * 4 + m.missing.length * 6; };
/** Preferred staple hit (clean), else best score. Returns null only for an empty list. `exact` puts foods that add or drop words behind exact ones. */
export function pickBest(query: string, candidates: MatchCandidate[], opts: { exact?: boolean } = {}): { pick: MatchCandidate | null; preferred: boolean } {
  if (!candidates.length) return { pick: null, preferred: false };
  const score = (c: MatchCandidate) => scoreCandidate(query, c) - (opts.exact ? exactCost(query, c) : 0);
  const best = (list: MatchCandidate[]) => list.reduce((a, b) => score(b) > score(a) ? b : a);
  const staple = stapleFor(query);
  if (staple) for (const pat of staple.prefer) {
    const hits = candidates.filter(c => hasAll(toks(c.name), pat) && penalty(query, c.name) < 5);
    if (hits.length) return { pick: best(hits), preferred: true };
  }
  return { pick: best(candidates), preferred: false };
}

const FORMS = /\b(powder|mix|concentrate|bar|cereal|bulk)\b/;
/** Brand-aware pick for packaged items: Branded only, needs a brand-token overlap when a brand is given; else null (never a generic fallback). */
export function pickBranded(brand: string | null, query: string, candidates: MatchCandidate[], sizeHint?: string | null, exact = false): MatchCandidate | null {
  const bt = brand ? toks(brand) : new Set<string>();
  const pt = [...toks(query)].filter(w => !bt.has(w));
  const hintNum = sizeHint?.match(/\d+(?:\.\d+)?/)?.[0];
  let best: MatchCandidate | null = null, bestScore = -Infinity;
  for (const c of candidates) {
    if (!/branded/i.test(c.source)) continue;
    const brandSide = toks(`${c.brandName ?? ""} ${c.brandOwner ?? ""} ${c.brand} ${c.name}`);
    const brandHits = [...bt].filter(w => brandSide.has(w)).length;
    if (bt.size && !brandHits) continue;
    const nt = toks(`${c.name} ${c.brandName ?? ""}`);
    const prodHits = pt.filter(w => nt.has(w)).length;
    if (pt.length && !prodHits) continue;
    let s = brandHits * 3 + prodHits * 2 - norm(c.name).length * 0.02;
    const form = norm(c.name).match(FORMS)?.[1];
    if (form && !toks(query).has(form)) s -= 4;
    if (hintNum && c.size && new RegExp(`(^|[^\\d.])${hintNum.replace(".", "\\.")}([^\\d]|$)`).test(c.size)) s += 2;
    if (exact) s -= matchCheck(`${brand ?? ""} ${query}`, c).assumed.length * 1.5;
    if (s > bestScore) { best = c; bestScore = s; }
  }
  return best;
}
/** Product words only (brand removed) for a second Branded search. */
export function productWords(brand: string | null, query: string): string {
  const bt = brand ? toks(brand) : new Set<string>();
  return norm(query).split(" ").filter(w => w && !bt.has(sing(w))).join(" ");
}

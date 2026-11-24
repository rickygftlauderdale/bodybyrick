// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { matchItems } from "@/lib/meal-scan.server";
import { pickBest } from "@/lib/meal-scan-match";
type Hit = { fdcId: number; description: string; dataType: string };
const nut = [{ nutrient: { id: 1008, unitName: "kcal" }, amount: 150 }, { nutrient: { id: 1003, unitName: "g" }, amount: 20 }, { nutrient: { id: 1005, unitName: "g" }, amount: 10 }, { nutrient: { id: 1004, unitName: "g" }, amount: 3 }];
function usda(search: Record<string, Hit[]>) {
  const all = Object.values(search).flat();
  return vi.fn(async (_k: unknown, path: string, body?: { query: string }) => {
    if (path === "foods/search") return { data: { foods: search[body!.query] ?? [] } };
    const id = Number(path.split("/")[1]); const h = all.find(x => x.fdcId === id)!;
    return { data: { fdcId: id, description: h.description, dataType: h.dataType, foodNutrients: nut, foodPortions: [{ gramWeight: 158, portionDescription: "1 cup", modifier: "cup", amount: 1 }] } };
  }) as never;
}
const f = (name: string, query: string, amount: number, unit: string) => ({ name, query, amount, unit, calories: 100, protein: 1, carbs: 1, fat: 1 });
let n = 100; const S = (description: string, dataType = "Survey (FNDDS)"): Hit => ({ fdcId: ++n, description, dataType });
const chickenBreast = [S("Chicken breast tenders, breaded, cooked, microwaved"), S("Chicken breast, NS as to cooking method, skin eaten"), S("Chicken breast, NS as to cooking method, skin not eaten"), S("Chicken, broilers or fryers, breast, meat and skin, cooked, roasted", "SR Legacy"), S("Chicken, broilers or fryers, breast, meat and skin, cooked, stewed", "SR Legacy"), S("Chicken, broilers or fryers, breast, meat only, cooked, roasted", "SR Legacy")];
const rice = [S("Rice, white, cooked, glutinous"), S("Rice, white, cooked, as ingredient"), S("Rice, white, cooked, made with oil"), S("Rice, white, cooked, no added fat"), S("Rice, white, cooked, NS as to fat")];
const broccoli = [S("Broccoli, raw", "SR Legacy"), S("Broccoli, cooked, with cheese sauce"), S("Broccoli, cooked, as ingredient"), S("Broccoli, cooked, no added fat"), S("Broccoli, cooked, made with oil")];
const thigh = [S("Chicken thigh, NS as to cooking method, skin eaten"), S("Chicken, broilers or fryers, thigh, meat only, cooked, roasted", "SR Legacy"), S("Chicken thigh, fried, coated")];
const leg = [S("Chicken leg, drumstick and thigh, fried, battered"), S("Chicken, broilers or fryers, leg, meat only, cooked, roasted", "SR Legacy")];
const name = (items: Awaited<ReturnType<typeof matchItems>>, i: number) => items[i]?.food?.name;
describe("Ricardo's voice log: 6 oz chicken breast, 1 cup white rice, 2 oz broccoli", () => {
  it("auto-matches all three to plain cooked defaults with portions", async () => {
    const items = await matchItems([f("chicken breast", "chicken breast", 6, "ounces"), f("white rice", "white rice", 1, "cup"), f("broccoli", "broccoli", 2, "ounces")], "k", usda({ "chicken breast": chickenBreast, "white rice": rice, broccoli }));
    for (const it of items) { expect(it.food).not.toBeNull(); expect(it.candidates).toEqual([]); expect(it.clarify).toBeUndefined(); }
    expect(name(items, 0)).toBe("Chicken, broilers or fryers, breast, meat only, cooked, roasted");
    expect(name(items, 1)).toBe("Rice, white, cooked, no added fat");
    expect(name(items, 2)).toBe("Broccoli, cooked, no added fat");
    expect(items.map(i => [i.name, i.amount, i.unit])).toEqual([["chicken breast", 6, "oz"], ["white rice", 1, "1 × 1 cup"], ["broccoli", 2, "oz"]]);
  });
  it("uses a follow-up search when the first page has no preferred hit", async () => {
    const [item] = await matchItems([f("white rice", "rice, white, cooked", 1, "cup")], "k", usda({ "rice, white, cooked": rice.filter(r => !r.description.includes("no added fat")), "Rice, white, cooked, no added fat": rice }));
    expect(item?.food?.name).toBe("Rice, white, cooked, no added fat");
  });
});
describe("generic chicken asks only for the cut", () => {
  it("returns Breast / Thigh / Leg pre-resolved to meat-only cooked defaults", async () => {
    const [item] = await matchItems([f("chicken", "chicken", 6, "oz")], "k", usda({ "chicken breast": chickenBreast, "chicken thigh": thigh, "chicken leg": leg, chicken: chickenBreast }));
    expect(item?.food).toBeNull(); expect(item?.candidates).toEqual([]);
    expect(item?.clarify?.prompt).toMatch(/cut/i);
    expect(item?.clarify?.options.map(o => o.label)).toEqual(["Breast", "Thigh", "Leg"]);
    expect(item?.clarify?.options.map(o => o.food.name)).toEqual(["Chicken, broilers or fryers, breast, meat only, cooked, roasted", "Chicken, broilers or fryers, thigh, meat only, cooked, roasted", "Chicken, broilers or fryers, leg, meat only, cooked, roasted"]);
    expect(item?.clarify?.options.every(o => o.unit === "oz" && o.amount === 6)).toBe(true);
  });
  it("chicken breast is not ambiguous", async () => {
    const [item] = await matchItems([f("chicken breast", "chicken breast", 6, "oz")], "k", usda({ "chicken breast": chickenBreast }));
    expect(item?.clarify).toBeUndefined(); expect(item?.food).not.toBeNull();
  });
});
describe("fallbacks", () => {
  it("truly empty USDA search keeps the estimate with no fake clarify", async () => {
    const [item] = await matchItems([f("mystery stew", "mystery stew", 1, "bowl")], "k", usda({}));
    expect(item).toMatchObject({ food: null, candidates: [], estimate: { calories: 100 } }); expect(item?.clarify).toBeUndefined();
  });
});
const c = (name: string, source = "Survey (FNDDS)") => ({ id: ++n, name, brand: "", source });
describe("scoring penalties lose to a clean cooked option", () => {
  it.each([
    ["chicken breast", ["Chicken breast tenders, breaded, cooked", "Chicken breast, fried", "Chicken breast, skin eaten, cooked", "Chicken breast, NS as to cooking method", "Chicken breast, cooked, microwaved"], "Chicken breast, baked, skin not eaten"],
    ["white rice", ["Rice, white, cooked, glutinous", "Rice, white, cooked, as ingredient", "Rice, white, cooked, made with oil"], "Rice, white, cooked, no added fat"],
    ["pork chop", ["Pork chop, breaded, fried", "Pork chop, as ingredient"], "Pork chop, broiled"],
  ])("%s", (q, bad, good) => { expect(pickBest(q, [...bad.map(b => c(b)), c(good)]).pick?.name).toBe(good); });
});
describe("curated staples", () => {
  it.each([
    ["eggs", ["Egg, whole, raw, fresh", "Egg, whole, cooked, fried", "Egg, whole, cooked, hard-boiled"], "Egg, whole, cooked, hard-boiled"],
    ["egg whites", ["Egg, white, raw, fresh", "Egg, whole, cooked, hard-boiled", "Egg white, cooked"], "Egg white, cooked"],
    ["salmon", ["Salmon, raw", "Salmon, smoked", "Salmon salad", "Salmon, cooked"], "Salmon, cooked"],
    ["broccoli", ["Broccoli, raw", "Broccoli, cooked, as ingredient", "Broccoli, cooked, no added fat"], "Broccoli, cooked, no added fat"],
    ["white rice", ["Rice, white, cooked, NS as to fat", "Rice, white, cooked, no added fat"], "Rice, white, cooked, no added fat"],
    ["chicken breast", ["Chicken, broilers or fryers, breast, meat and skin, cooked, roasted", "Chicken, broilers or fryers, breast, meat only, cooked, roasted"], "Chicken, broilers or fryers, breast, meat only, cooked, roasted"],
    ["tuna", ["Tuna, canned, in oil", "Tuna salad", "Tuna, light, canned in water, drained solids"], "Tuna, light, canned in water, drained solids"],
    ["banana", ["Banana chips", "Bananas, raw"], "Bananas, raw"],
  ])("%s", (q, bad, good) => { expect(pickBest(q, [...bad.map(b => c(b)), c(good)]).pick?.name).toBe(good); });
});

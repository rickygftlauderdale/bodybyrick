// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { diaryPreviewHost, exactUpc, normalizeGtin, parseFdc, scaleFood, totalNutrients, type Food } from "../lib/food-diary";
import { searchMatches, usdaRequest } from "../lib/usda.server";
const food: Food = { id: 1, name: "Test", brand: "", source: "Foundation", basis: "100g", values: { calories: 200, protein: 10, carbs: 20, fat: null }, portions: [{ label: "half cup", grams: 80 }], servingGrams: null };
describe("food math and missing values", () => {
  it("scales 150 grams from per100g", () => expect(scaleFood(food,150,"g")).toEqual({calories:300,protein:15,carbs:30,fat:null}));
  it("uses documented portion weight for fractional portions", () => expect(scaleFood(food,0.5,"half cup").calories).toBe(80));
  it("scales per-serving labels without double dividing", () => expect(scaleFood({...food,basis:"serving",servingGrams:40},0.5,"serving").calories).toBe(100));
  it("converts grams against serving mass", () => expect(scaleFood({...food,basis:"serving",servingGrams:40},60,"g").calories).toBe(300));
  it("rejects volume with no gram conversion", () => expect(() => scaleFood({...food,basis:"serving"},40,"g")).toThrow(/conversion/));
  it("rejects an invented cup", () => expect(() => scaleFood(food,1,"cup")).toThrow(/conversion/));
  it("missing nutrients make affected daily totals unavailable", () => expect(totalNutrients([food.values]).values.fat).toBeNull());
  it("empty day has zero intake, not zero food nutrient values", () => expect(totalNutrients([]).values.protein).toBe(0));
  it("label values are per serving and missing carbs stay missing", () => { const f=parseFdc({fdcId:1,description:"Raw product",dataType:"Branded",servingSize:40,servingSizeUnit:"g",labelNutrients:{calories:{value:120},protein:{value:0}}}); expect(f.basis).toBe("serving"); expect(f.values).toEqual({calories:120,protein:0,carbs:null,fat:null}); expect(scaleFood(f,20,"g").calories).toBe(60); });
  it("generic values are per100g; kJ is not kcal; invalid portions omitted", () => { const f=parseFdc({fdcId:1,description:"Cooked food",dataType:"Foundation",foodNutrients:[{nutrient:{id:1008,unitName:"kJ"},amount:800},{nutrient:{id:1003,unitName:"g"},amount:12}],foodPortions:[{amount:1,gramWeight:0,portionDescription:"cup"}]}); expect(f.name).toBe("Cooked food"); expect(f.values.calories).toBeNull(); expect(f.values.protein).toBe(12); expect(f.portions).toHaveLength(0); });
});
describe("exact GTIN matching", () => {
  it("preserves leading zero UPC", () => expect(normalizeGtin("036000291452")).toBe("00036000291452"));
  it("accepts zero-padded EAN equivalent", () => expect(exactUpc("036000291452","0036000291452")).toBe(true));
  it("rejects wrong check digit and fuzzy substring", () => { expect(exactUpc("036000291452","036000291453")).toBe(false); expect(normalizeGtin("36000291452")).toBeNull(); });
  it("does not collapse packaging GTIN", () => expect(exactUpc("036000291452","10036000291459")).toBe(false));
  it("accepts EAN8", () => expect(normalizeGtin("96385074")).toBe("00000096385074"));
  it("search rejects USDA fuzzy UPC results", () => expect(searchMatches({foods:[{fdcId:1,description:"wrong",dataType:"Branded",gtinUpc:"036000291453"},{fdcId:2,description:"right",dataType:"Branded",gtinUpc:"0036000291452"}]},"036000291452").map(f=>f.id)).toEqual([2]));
});
describe("setup, API failures and preview gate", () => {
  it("missing key never fetches or falls back to DEMO_KEY", async () => { const fetcher=vi.fn(); const r=await usdaRequest(undefined,"foods/search",{},fetcher); expect(r).toHaveProperty("code","setup"); expect(fetcher).not.toHaveBeenCalled(); });
  it("handles quota", async () => { const r=await usdaRequest("test-only","food/1",undefined,vi.fn().mockResolvedValue(new Response("",{status:429}))); expect(r).toHaveProperty("code","quota"); });
  it("sanitizes provider/network errors", async () => { const r=await usdaRequest("test-only","food/1",undefined,vi.fn().mockRejectedValue(new Error("sensitive url"))); expect(r).toHaveProperty("code","network"); expect(JSON.stringify(r)).not.toContain("sensitive"); });
  it("live domains and arbitrary preview hosts are blocked", () => { expect(diaryPreviewHost("bodybyrickfitness.com")).toBe(false); expect(diaryPreviewHost("bodybyrick.lovable.app")).toBe(false); expect(diaryPreviewHost("id-preview--attacker.lovable.app")).toBe(false); });
  it("current exact preview and local test hosts pass", () => { expect(diaryPreviewHost("id-preview--7ce14447-7164-4c3b-ba2f-582e651c7b4e.lovable.app")).toBe(true); expect(diaryPreviewHost("localhost")).toBe(true); });
});
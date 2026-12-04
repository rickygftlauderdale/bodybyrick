import { describe, expect, it, vi } from "vitest";
import { pickBranded } from "@/lib/meal-scan-match";
import { pickUnit } from "@/lib/meal-scan";
import { parseFdc, scaleFood, portionUnits } from "@/lib/food-diary";
import { barcodeSearch, barcodeVariants, lookupBarcodeFood } from "@/lib/usda.server";
import { matchItems } from "@/lib/meal-scan.server";

const leanRtd = { id: 2475698, name: "COOKIES & CREAM READY TO DRINK PROTEIN SHAKE", brand: "Lean Body", brandName: "LEAN BODY", brandOwner: "Labrada Nutrition", source: "Branded", size: "17 fl oz/500 mL 500 ml" };
const leanPowder = { id: 1, name: "LEAN BODY COOKIES & CREAM PROTEIN POWDER", brand: "Lean Body", brandName: "LEAN BODY", brandOwner: "Labrada Nutrition", source: "Branded", size: "79 g" };
const mush = { id: 2756580, name: "Mush Overnight Oats Vanilla Bean", brand: "Mush", brandName: "Mush", brandOwner: "", source: "Branded", size: "141 GRM" };
const oats = { id: 2, name: "Oats", brand: "", source: "Foundation" };
const otherOats = { id: 3, name: "OVERNIGHT OATS VANILLA", brand: "Quaker", brandName: "QUAKER", brandOwner: "PepsiCo", source: "Branded" };
const leanDetail = { fdcId: 2475698, description: "COOKIES & CREAM READY TO DRINK PROTEIN SHAKE", brandOwner: "Labrada Nutrition", brandName: "LEAN BODY", dataType: "Branded", gtinUpc: "710779770171", servingSize: 500, servingSizeUnit: "ml", householdServingFullText: "17 OZA", labelNutrients: { calories: { value: 280 }, protein: { value: 40 }, carbohydrates: { value: 9 }, fat: { value: 9 } } };
const mushDetail = { fdcId: 2756580, description: "Mush Overnight Oats Vanilla Bean", brandOwner: "", brandName: "Mush", dataType: "Branded", gtinUpc: "00850003994154", servingSize: 141, servingSizeUnit: "GRM", labelNutrients: { calories: { value: 210 }, protein: { value: 6 }, carbohydrates: { value: 33 }, fat: { value: 6 } } };

describe("brand-aware packaged picker", () => {
  it("picks the Lean Body ready-to-drink bottle over the powder", () => {
    expect(pickBranded("Lean Body", "Lean Body Cookies & Cream protein shake", [leanPowder, oats, leanRtd], "17 fl oz")?.id).toBe(2475698);
  });
  it("picks Mush via brandName when brandOwner is empty; generic and other-brand oats lose", () => {
    expect(pickBranded("Mush", "Mush Overnight Oats Vanilla Bean", [oats, otherOats, mush], "5 oz")?.id).toBe(2756580);
  });
  it("returns null when no branded candidate shares the brand", () => {
    expect(pickBranded("Mush", "Mush Overnight Oats", [oats, otherOats], null)).toBeNull();
  });
});

describe("packaged default amount", () => {
  const lean = parseFdc(leanDetail), m = parseFdc(mushDetail);
  it("defaults to 1 serving, never 100 g", () => {
    expect(pickUnit(lean, 100, "g", { packaged: true })).toEqual({ amount: 1, unit: "serving" });
    expect(pickUnit(m, 5, "oz", { packaged: true })).toEqual({ amount: 1, unit: "serving" });
    expect(pickUnit(lean, 1, "bottle", { packaged: true })).toEqual({ amount: 1, unit: "serving" });
  });
  it("honours explicit voice grams only when serving grams exist", () => {
    expect(pickUnit(m, 70, "grams", { packaged: true, explicit: true })).toEqual({ amount: 70, unit: "g" });
    expect(pickUnit(lean, 70, "grams", { packaged: true, explicit: true })).toEqual({ amount: 1, unit: "serving" });
  });
});

describe("parseFdc branded serving units", () => {
  it("Lean Body ml bottle: label values, no invented grams, readable description", () => {
    const f = parseFdc(leanDetail);
    expect(f.values).toEqual({ calories: 280, protein: 40, carbs: 9, fat: 9 });
    expect(f.servingGrams).toBeNull(); expect(f.brand).toBe("LEAN BODY");
    expect(f.servingDescription).toBe("500 ml");
    expect(portionUnits(f).find(u => u.value === "serving")?.label).toBe("Serving (500 ml)");
  });
  it("Mush GRM cup: 141 g serving", () => {
    const f = parseFdc(mushDetail);
    expect(f.servingGrams).toBe(141); expect(f.servingDescription).toBe("141 g"); expect(f.brand).toBe("Mush");
    expect(scaleFood(f, 1, "serving").calories).toBe(210);
  });
  it("ONZ is ounces and household text is kept with the size", () => {
    const f = parseFdc({ ...mushDetail, servingSize: 2, servingSizeUnit: "ONZ", householdServingFullText: "1 bottle" });
    expect(f.servingGrams).toBeCloseTo(56.699); expect(f.servingDescription).toBe("1 bottle (2 oz)");
  });
  it("ml with readable household text", () => {
    expect(parseFdc({ ...leanDetail, householdServingFullText: "1 BOTTLE" }).servingDescription).toBe("1 bottle (500 ml)");
  });
});

describe("barcode variant search", () => {
  it("builds padded variants", () => {
    expect(barcodeVariants("850003994154")).toEqual(["850003994154", "0850003994154", "00850003994154"]);
  });
  it("merges padded variant results, dedupes, rejects non-exact", async () => {
    const provider = vi.fn(async (_k: string | undefined, _p: string, body?: any) => {
      if (body.query === "00850003994154") return { data: { foods: [{ fdcId: 2756580, description: "Mush", dataType: "Branded", gtinUpc: "00850003994154" }, { fdcId: 9, description: "Pack", dataType: "Branded", gtinUpc: "10850003994151" }] } };
      if (body.query === "0850003994154") return { data: { foods: [{ fdcId: 2756580, description: "Mush", dataType: "Branded", gtinUpc: "00850003994154" }] } };
      return { data: { foods: [{ fdcId: 7, description: "Other", dataType: "Branded", gtinUpc: "850003994161" }] } };
    });
    const r = await barcodeSearch("k", "850003994154", provider as any);
    expect(provider).toHaveBeenCalledTimes(3);
    expect(r.foods.map(f => f.id)).toEqual([2756580]);
  });
  it("returns the USDA error when every variant errors", async () => {
    const provider = vi.fn(async () => ({ error: "USDA request limit reached.", code: "quota" }));
    expect((await barcodeSearch("k", "850003994154", provider as any)).error).toBe("USDA request limit reached.");
  });
  it("lookupBarcodeFood returns parsed full food", async () => {
    const provider = vi.fn(async (_k: string | undefined, p: string) => p.startsWith("food/") ? { data: mushDetail } : { data: { foods: [{ fdcId: 2756580, description: "Mush", dataType: "Branded", gtinUpc: "00850003994154" }] } });
    const r = await lookupBarcodeFood("k", "850003994154", provider as any);
    expect(r.food?.id).toBe(2756580); expect(r.food?.servingDescription).toBe("141 g");
  });
});

describe("packaged scan matching", () => {
  it("never falls back to a generic item", async () => {
    const provider = vi.fn(async (_k: string | undefined, p: string, body?: any) => { expect(body?.dataType).toEqual(["Branded"]); return { data: { foods: [{ fdcId: 2, description: "Oats", dataType: "Branded", brandOwner: "Generic" }] } }; });
    const [item] = await matchItems([{ name: "Overnight oats", query: "Mush Overnight Oats", amount: 1, unit: "serving", brand: "Mush", packaged: true, package_text: "5 oz", calories: 210, protein: null, carbs: null, fat: null }], "k", provider as any);
    expect(item?.food).toBeNull(); expect(provider).toHaveBeenCalledTimes(2);
  });
});

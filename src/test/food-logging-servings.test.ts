// @vitest-environment node
import { describe, expect, it } from "vitest";
import { defaultPortion, parseFdc, portionGrams, scaleFood, type Food } from "@/lib/food-diary";

const banana = parseFdc({ fdcId: 1, description: "Bananas, raw", dataType: "SR Legacy", foodNutrients: [{ nutrient: { id: 1008, unitName: "kcal" }, amount: 89 }], foodPortions: [{ amount: 1, gramWeight: 118, portionDescription: "1 medium", measureUnit: { name: "undetermined" } }] });
describe("natural serving defaults", () => {
  it("banana defaults to 1 medium, not 100 g", () => expect(defaultPortion(banana)).toEqual({ amount: 1, unit: "medium" }));
  it("branded label defaults to 1 serving", () => expect(defaultPortion({ ...banana, source: "Branded", basis: "serving", servingDescription: "1 bar, 40 g", servingGrams: 40 })).toEqual({ amount: 1, unit: "serving" }));
  it("no portions falls back to 100 g", () => expect(defaultPortion({ ...banana, portions: [] })).toEqual({ amount: 100, unit: "g" }));
  it("prefers a household portion over an earlier weight portion", () => expect(defaultPortion({ ...banana, portions: [{ label: "100 g package", grams: 100 }, ...banana.portions] })).toEqual({ amount: 1, unit: "medium" }));
  it("falls back to first valid gram portion", () => expect(defaultPortion({ ...banana, portions: [{ label: "unknown", grams: NaN }, { label: "package", grams: 60 }] })).toEqual({ amount: 1, unit: "package" }));
  it("scales 1.5 medium and a leading .5 exactly", () => { expect(portionGrams(banana, 1.5, "medium")).toBe(177); expect(scaleFood(banana, 1.5, "medium").calories).toBe(157.53); expect(portionGrams(banana, Number(".5"), "medium")).toBe(59); });
});
describe("new USDA description normalization", () => {
  it.each([["1 medium", 118, "medium", 118], ["1 cup, sliced", 150, "cup, sliced", 150], ["3 oz", 85.0485, "oz", 28.3495]])("normalizes %s into one unit", (description, weight, label, grams) => {
    const f = parseFdc({ fdcId: 2, description: "Fixture", dataType: "SR Legacy", foodPortions: [{ amount: 1, gramWeight: weight, portionDescription: description }] });
    expect(f.portions[0]?.label).toBe(label); expect(f.portions[0]?.grams).toBeCloseTo(grams);
  });
  it("retains named measure behavior", () => { const f = parseFdc({ fdcId: 2, description: "Fixture", dataType: "Foundation", foodPortions: [{ amount: 2, gramWeight: 480, measureUnit: { name: "cup" }, modifier: "sliced" }] }); expect(f.portions).toEqual([{ label: "cup · sliced", grams: 240 }]); });
  it("legacy stored labels remain convertible without rewriting", () => { const old: Food = { ...banana, portions: [{ label: "1 × 1 medium", grams: 118 }] }; expect(defaultPortion(old).unit).toBe("1 × 1 medium"); expect(portionGrams(old, 2, "1 × 1 medium")).toBe(236); expect(old.portions[0]?.label).toBe("1 × 1 medium"); });
});
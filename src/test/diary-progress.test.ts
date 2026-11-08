import { describe, expect, it } from "vitest";
import { diaryProgress } from "@/lib/diary-progress";
import { totalNutrients } from "@/lib/food-diary";

describe("actual diary totals against targets", () => {
  it("shows remaining under target", () => {
    expect(diaryProgress(150, 200)).toEqual({ state: "under", progress: 75, difference: 50 });
  });
  it("shows no remaining at target", () => {
    expect(diaryProgress(200, 200)).toEqual({ state: "on", progress: 100, difference: 0 });
  });
  it("labels overage and clamps the bar", () => {
    expect(diaryProgress(250, 200)).toEqual({ state: "over", progress: 100, difference: 50 });
  });
  it("keeps unset distinct from zero", () => {
    expect(diaryProgress(0, null)).toEqual({ state: "unset", progress: null, difference: null });
  });
  it("handles zero target and zero intake without division", () => {
    expect(diaryProgress(0, 0)).toEqual({ state: "on", progress: 0, difference: 0 });
  });
  it("shows overage on zero gram target", () => {
    expect(diaryProgress(5, 0)).toEqual({ state: "over", progress: 100, difference: 5 });
  });
  it("does not represent missing totals as zero or a percentage", () => {
    const totals = totalNutrients([{ calories: 100, carbs: null, fat: 2, protein: 3 }]);
    expect(totals.incomplete).toBe(true);
    expect(diaryProgress(totals.values.carbs, 100)).toEqual({ state: "unavailable", progress: null, difference: null });
    expect(diaryProgress(null, null).state).toBe("unavailable");
  });
});
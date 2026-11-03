import { describe, expect, it } from "vitest";
import { KG_PER_LB, displayWeight, feedbackSetLine, fromKg, roundWeight, toKg, unitOf } from "@/lib/units";
describe("P1 weight units", () => {
  it("defaults every unknown preference to pounds", () => { expect(unitOf(undefined)).toBe("lb"); expect(unitOf("kg")).toBe("kg"); });
  it("stores one pound as exactly 0.45359237 kg", () => { expect(toKg(1, "lb")).toBe(0.45359237); expect(KG_PER_LB).toBe(0.45359237); });
  it("round trips input without rounding canonical storage", () => { expect(fromKg(toKg(155.5, "lb"), "lb")).toBeCloseTo(155.5, 10); });
  it("preserves existing kilogram data", () => { expect(toKg(72.345, "kg")).toBe(72.345); expect(fromKg(72.345, "kg")).toBe(72.345); });
  it("rounds display to the nearest half unit", () => { expect(roundWeight(12.24)).toBe(12); expect(roundWeight(12.25)).toBe(12.5); expect(displayWeight(100, "lb")).toBe("220.5"); expect(displayWeight(null, "lb")).toBe(""); });
  it("labels AI feedback in the viewing coach's unit", () => { expect(feedbackSetLine({ exercise_name: "Squat", set_number: 1, weight: 100, reps: 5, comment: "" }, "lb")).toBe("Squat set 1: 220.5 lb x 5"); });
});
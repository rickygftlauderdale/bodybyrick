import { describe, expect, it } from "vitest";
import { loggerTotals, removableExtra, savedSet, targetSummary } from "@/lib/logger-presentation";
describe("local logger presentation", () => {
  it("totals live reps and display-unit volume without counting timed sets as reps", () => {
    expect(loggerTotals({ a: { reps: "10", weight: "135" }, b: { reps: "8", weight: "60,5" }, c: { reps: "", weight: "", duration: "00:30" } })).toEqual({ reps: 18, volume: 1834 });
  });
  it("ignores invalid and negative display values", () => {
    expect(loggerTotals({ a: { reps: "NaN", weight: "10" }, b: { reps: "4", weight: "Infinity" }, c: { reps: "-3", weight: "10" } })).toEqual({ reps: 4, volume: 0 });
  });
  it("marks only saved sets with values complete, including explicit zero", () => {
    expect(savedSet({ weight: "0", reps: "0", saved: true })).toBe(true);
    expect(savedSet({ weight: "", reps: "", saved: true })).toBe(false);
    expect(savedSet({ weight: "10", reps: "8", saved: false })).toBe(false);
  });
  it("removes only an extra empty unsaved row", () => {
    expect(removableExtra(2, 3)).toBe(true);
    expect(removableExtra(2, 2)).toBe(false);
    expect(removableExtra(2, 3, { weight: "", reps: "", saved: true })).toBe(false);
    expect(removableExtra(2, 3, { weight: "", reps: "", comment: "Keep this note" })).toBe(false);
    expect(removableExtra(2, 3, { weight: "0", reps: "" })).toBe(false);
  });
  it("summarizes differing targets instead of repeating the first target", () => {
    const base = { reps_min: 12, reps_max: null, duration_sec: null, rpe: null, rir: null };
    expect(targetSummary([base, { ...base, reps_min: 10 }, { ...base, reps_min: 5, reps_max: 7 }])).toBe("12, 10, 5–7");
    expect(targetSummary([base, base])).toBe("2 x 12");
  });
});
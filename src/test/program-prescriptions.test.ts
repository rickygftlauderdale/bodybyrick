import { describe, expect, it } from "vitest";
import { formatPrescription, parsePrescription, scheduledDate, workoutOffset } from "@/lib/program-prescriptions";
describe("P2 prescriptions", () => {
  it("parses 4-7 and 8-10 ranges", () => { expect(parsePrescription("4-7")).toMatchObject({ reps_min: 4, reps_max: 7 }); expect(parsePrescription("8-10")).toMatchObject({ reps_min: 8, reps_max: 10 }); });
  it("parses 12 as a single target", () => { expect(parsePrescription("12")).toMatchObject({ reps_min: 12, reps_max: 12 }); });
  it("parses and displays 00:21 as 21 seconds", () => { const target = parsePrescription("00:21"); expect(target.duration_sec).toBe(21); expect(formatPrescription(target)).toBe("00:21"); });
  it("keeps unparseable targets as notes", () => { expect(parsePrescription("AMRAP").note).toBe("AMRAP"); expect(parsePrescription("7-4").note).toBe("7-4"); });
});
describe("P2 schedule", () => {
  it("uses week/day offsets starting at zero", () => { expect(workoutOffset(1, 1)).toBe(0); expect(workoutOffset(2, 3)).toBe(9); expect(scheduledDate("2026-11-03", 2, 3)).toBe("2026-11-12"); });
  it("crosses month and year boundaries", () => { expect(scheduledDate("2026-12-28", 2, 1)).toBe("2027-01-04"); });
  it("rejects days outside the seven-day week", () => { expect(() => workoutOffset(1, 8)).toThrow(); });
});
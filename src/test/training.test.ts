import { describe, expect, it } from "vitest";
import { addDays, dotCount, exerciseLabel, monthLabel, weekOf } from "@/lib/training";

describe("training tab helpers", () => {
  it("labels the month like NOV '26", () => expect(monthLabel("2026-11-03")).toBe("NOV '26"));
  it("builds a Monday-first week across month ends", () => {
    expect(weekOf("2026-11-03")).toEqual(["2026-11-02", "2026-11-03", "2026-11-04", "2026-11-05", "2026-11-06", "2026-11-07", "2026-11-08"]);
    expect(weekOf("2026-11-01")[0]).toBe("2026-10-26");
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
  });
  it("shows at most two dots", () => { expect(dotCount(1)).toBe(1); expect(dotCount(3)).toBe(2); });
  it("labels supersets C1/C2 and straight sets A", () => {
    expect(exerciseLabel(2, "superset", 0)).toBe("C1");
    expect(exerciseLabel(0, "straight", 0)).toBe("A");
  });
});

import { describe, expect, it } from "vitest";
import { dayStreak, goalLabel, uniqueDays, weeklyGoal } from "@/lib/client-home";
import { weekOf } from "@/lib/training";

describe("client home helpers", () => {
  it("keeps only real day strings", () => {
    expect(uniqueDays([{ diary_date: "2026-12-08" }, { diary_date: "2026-12-08" }, { diary_date: null }, { diary_date: "2026-12" }], "diary_date")).toEqual(["2026-12-08"]);
  });

  it("counts a streak that ends today", () => {
    expect(dayStreak(["2026-12-06", "2026-12-07", "2026-12-08"], "2026-12-08")).toBe(3);
  });

  it("keeps a streak while today is still in progress", () => {
    expect(dayStreak(["2026-12-06", "2026-12-07"], "2026-12-08")).toBe(2);
  });

  it("stops at a missed day", () => {
    expect(dayStreak(["2026-12-05", "2026-12-07", "2026-12-08"], "2026-12-08")).toBe(2);
  });

  it("is zero when the last activity was two days ago", () => {
    expect(dayStreak(["2026-12-06"], "2026-12-08")).toBe(0);
  });

  it("counts only workouts assigned inside the week", () => {
    const week = weekOf("2026-12-08");
    expect(weeklyGoal([{ date: "2026-12-08", done: true }, { date: "2026-12-09", done: false }, { date: "2026-12-01", done: true }], week)).toEqual({ done: 1, target: 2 });
  });

  it("says so when nothing is assigned this week", () => {
    expect(goalLabel(0, 0)).toBe("No workouts assigned this week");
    expect(goalLabel(3, 4)).toBe("3 of 4");
  });
});

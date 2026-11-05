import { describe, expect, it } from "vitest";
import { CHECKIN_QUESTIONS, missingAnswers } from "@/lib/checkin-form";

describe("check-in form", () => {
  it("requires the coach's 10 required questions", () => {
    expect(missingAnswers({}).length).toBe(10);
  });
  it("optional questions (metrics, division, comments) never block submit", () => {
    const all = Object.fromEntries(CHECKIN_QUESTIONS.filter((q) => q.required).map((q) => [q.id, "x"]));
    expect(missingAnswers(all)).toEqual([]);
  });
});

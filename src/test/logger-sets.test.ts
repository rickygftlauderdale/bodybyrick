import { describe, expect, it } from "vitest";
import { buildSessionSetRow, collectSessionSetRows, type SessionSetCell } from "@/lib/logger-sets";
const identity = { session_id: "isolated-session", exercise_position: 0, exercise_name: "Abs", set_number: 2, client_set_id: "abs-2" };
const blank: SessionSetCell = { weight: "", reps: "", duration: "", comment: "" };
describe("logger set persistence", () => {
  it("accepts plain timed-field 10 as reps with 25 lb", () => {
    expect(buildSessionSetRow({ ...blank, duration: "10", weight: "25" }, "lb", identity)).toMatchObject({ reps: 10, weight: 11.33980925, duration_sec: null });
  });
  it.each(["0:21", "00:21", "21s", "21sec"])("keeps reps and weight alongside optional time %s", duration => {
    expect(buildSessionSetRow({ ...blank, reps: "10", weight: "25", duration }, "lb", identity)).toMatchObject({ reps: 10, weight: 11.33980925, duration_sec: 21 });
  });
  it("does not replace explicitly entered reps with the plain duration number", () => {
    expect(buildSessionSetRow({ ...blank, reps: "8", duration: "10" }, "kg", identity)).toMatchObject({ reps: 8, duration_sec: null });
  });
  it("accepts blank and comment-only cells with null results", () => {
    expect(buildSessionSetRow(blank, "lb", identity)).toEqual({ ...identity, reps: null, weight: null, duration_sec: null, comment: "" });
    expect(buildSessionSetRow({ ...blank, comment: "Felt good" }, "lb", identity)).toMatchObject({ reps: null, weight: null, duration_sec: null, comment: "Felt good" });
  });
  it.each(["abc", "-10", "0:99"])("invalid duration %s throws and blocks collection", duration => {
    expect(() => buildSessionSetRow({ ...blank, duration }, "lb", identity)).toThrow("Enter time as minutes:seconds.");
    expect(() => collectSessionSetRows({ "0-1": { ...blank, duration } }, [{ position: 0, name: "Abs", target_sets: 5, sets: [] }], {}, "lb", "session")).toThrow("Enter time as minutes:seconds.");
  });
  it.each(["-25", "abc", "Infinity"])("rejects invalid weight %s", weight => {
    expect(() => buildSessionSetRow({ ...blank, weight }, "lb", identity)).toThrow("Enter a valid weight.");
  });
  it("preserves canonical untouched weight instead of rounded display input", () => {
    expect(buildSessionSetRow({ ...blank, reps: "10", weight: "25", canonicalWeight: 11.3 }, "lb", identity).weight).toBe(11.3);
  });
  it("rep-only coach sets retain reps and canonical kilograms", () => {
    expect(buildSessionSetRow({ ...blank, reps: "12", weight: "60,5" }, "kg", identity)).toMatchObject({ reps: 12, weight: 60.5, duration_sec: null });
  });
  it("collects abs set 2, squat weight-only sets 2–5, blanks, comments and extra sets, omitting untouched sets", () => {
    const rows = collectSessionSetRows({
      "0-1": { ...blank, comment: "Note" }, "0-2": { ...blank, duration: "10", weight: "25" },
      "0-6": blank,
      ...Object.fromEntries([2,3,4,5].map(n => [`1-${n}`, { ...blank, weight: "100" }])),
    }, [{ position: 0, name: "Abs", target_sets: 5, sets: [{ id: "abs-2", set_number: 2 }] }, { position: 1, name: "Squat", target_sets: 5, sets: [] }], { 0: 6 }, "lb", "session");
    expect(rows.map(r => [r.exercise_position, r.set_number])).toEqual([[0,1],[0,2],[0,6],[1,2],[1,3],[1,4],[1,5]]);
    expect(rows[1]).toMatchObject({ client_set_id: "abs-2", reps: 10, weight: 11.33980925, duration_sec: null });
    expect(rows.slice(3).every(r => r.weight === 45.359237 && r.reps === null)).toBe(true);
    expect(rows[2]).toMatchObject({ reps: null, weight: null, duration_sec: null, client_set_id: null });
  });
  it("allows completely unlogged workouts", () => {
    expect(collectSessionSetRows({}, [{ position: 0, name: "Abs", target_sets: 5, sets: [] }], {}, "lb", "session")).toEqual([]);
  });
});
import { expect, it } from "vitest";
import { previousExerciseSets } from "@/lib/programs";
import { displayWeight, toKg } from "@/lib/units";

const set = (exercise_id: string | null, name = "Squat", set_number = 1) => ({
  exercise_name: name, set_number, weight: toKg(27.5, "lb"), reps: 15,
  client_sets: exercise_id ? { client_exercises: { exercise_id } } : null,
});
const session = (id: string, date: string, sets: ReturnType<typeof set>[], status = "submitted") => ({
  id, submitted_at: date, created_at: date, status, session_sets: sets,
});

it("uses the latest submitted library match, excluding the current and open sessions", () => {
  const latest = [set("squat", "Renamed squat", 1), set("squat", "Renamed squat", 2)];
  const result = previousExerciseSets({ exercise_id: "squat", name: "Squat" }, [
    session("old", "2026-11-01", [set("squat", "Squat", 3)]),
    session("latest", "2026-11-02", latest),
    session("current", "2026-11-03", [set("squat")]),
    session("open", "2026-11-04", [set("squat")], "in_progress"),
    session("different-library-id", "2026-11-05", [set("other")]),
  ], "current");
  expect(result).toEqual(latest);
  expect(result.map(s => s.set_number)).toEqual([1, 2]);
  expect(displayWeight(result[0]?.weight, "lb")).toBe("27.5");
  expect(result[0]?.reps).toBe(15);
  expect(displayWeight(result[0]?.weight, "kg")).toBe("12.5");
});

it("falls back to the name snapshot when the historical library link is absent", () => {
  const legacy = set(null);
  expect(previousExerciseSets({ exercise_id: "squat", name: "Squat" }, [
    session("legacy", "2026-11-02", [legacy]),
    session("unrelated", "2026-11-03", [set(null, "Bench")]),
  ], "current")).toEqual([legacy]);
});
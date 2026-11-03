import { describe, expect, it } from "vitest";
import { formatTarget, parseNumberRange, parseSeconds, parseSecondsRange } from "@/lib/set-targets";
import { formatPrescription, parsePrescription } from "@/lib/program-prescriptions";

const base = { reps_min: null, reps_max: null, duration_sec: null, rpe: null, rir: null };

describe("set target parsing", () => {
  it("reads seconds and m:ss", () => {
    expect(parseSeconds("90")).toBe(90);
    expect(parseSeconds("1:30")).toBe(90);
    expect(parseSeconds("45 s")).toBe(45);
    expect(parseSeconds("abc")).toBeUndefined();
  });
  it("reads rest ranges and rejects backwards ones", () => {
    expect(parseSecondsRange("60-90")).toEqual({ min: 60, max: 90 });
    expect(parseSecondsRange("1:00-1:30")).toEqual({ min: 60, max: 90 });
    expect(parseSecondsRange("60")).toEqual({ min: 60, max: null });
    expect(parseSecondsRange("")).toEqual({ min: null, max: null });
    expect(parseSecondsRange("90-60")).toBeUndefined();
  });
  it("reads RPE ranges within 0–10", () => {
    expect(parseNumberRange("7.5-8", 10)).toEqual({ min: 7.5, max: 8 });
    expect(parseNumberRange("11", 10)).toBeUndefined();
  });
  it("reads timed ranges as prescriptions", () => {
    expect(parsePrescription("30-45 s")).toMatchObject({ duration_sec: 30, duration_max_sec: 45 });
    expect(formatPrescription({ reps_min: null, reps_max: null, duration_sec: 30, duration_max_sec: 45 })).toBe("00:30-00:45");
  });
});

describe("compact target text", () => {
  it("formats reps per side, RIR and rest ranges", () => {
    expect(formatTarget({ ...base, reps_min: 8, reps_max: 10, per_side: "leg", rir: 2, rir_max: 3, rest_sec: 60, rest_max_sec: 90 })).toBe("8–10 reps /leg · RIR 2–3 · Rest 60–90 s");
  });
  it("formats timed ranges and RPE ranges", () => {
    expect(formatTarget({ ...base, duration_sec: 30, duration_max_sec: 45 })).toBe("30–45 s");
    expect(formatTarget({ ...base, rpe: 7.5, rpe_max: 8 })).toBe("RPE 7.5–8");
  });
  it("shows no rest", () => {
    expect(formatTarget({ ...base, reps_min: 12, reps_max: 12, rest_sec: 0 }, { repsWord: false })).toBe("12 · No rest");
  });
});

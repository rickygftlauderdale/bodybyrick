export type PerSide = "leg" | "side" | "arm";
export type TargetFields = {
  reps_min: number | null; reps_max: number | null;
  duration_sec: number | null; duration_max_sec?: number | null;
  rpe: number | null; rpe_max?: number | null;
  rir: number | null; rir_max?: number | null;
  pct_1rm?: number | null;
  rest_sec?: number | null; rest_max_sec?: number | null;
  per_side?: string | null;
};
export type Range = { min: number | null; max: number | null };

const DASH = /\s*[-–]\s*/;

/** "90", "90s", "90 s", "1:30" → seconds. Returns undefined when not a valid time. */
export function parseSeconds(text: string): number | undefined {
  const v = text.trim().replace(/\s*(s|sec)$/i, "");
  const clock = /^(\d+):([0-5]\d)$/.exec(v);
  if (clock) return Number(clock[1]) * 60 + Number(clock[2]);
  if (/^\d+$/.test(v)) return Number(v);
  return undefined;
}

/** "" → empty; "60", "1:00-1:30", "60-90 s" → range; undefined when invalid or max < min. */
export function parseSecondsRange(text: string): Range | undefined {
  const v = text.trim().replace(/\s*(s|sec)$/i, "");
  if (!v) return { min: null, max: null };
  const parts = v.split(DASH);
  if (parts.length > 2) return undefined;
  const min = parseSeconds(parts[0] ?? ""), max = parts[1] != null ? parseSeconds(parts[1]) : min;
  if (min == null || max == null || max < min) return undefined;
  return { min, max: parts[1] != null && max !== min ? max : null };
}

/** "7.5", "7.5-8" → numeric range; undefined when invalid, out of [0, limit] or max < min. */
export function parseNumberRange(text: string, limit = Infinity): Range | undefined {
  const v = text.trim().replace(",", ".");
  if (!v) return { min: null, max: null };
  const parts = v.split(DASH);
  if (parts.length > 2 || parts.some(p => !/^\d+(\.\d+)?$/.test(p))) return undefined;
  const min = Number(parts[0]), max = parts[1] != null ? Number(parts[1]) : min;
  if (max < min || max > limit) return undefined;
  return { min, max: max !== min ? max : null };
}

const range = (min: number | null | undefined, max: number | null | undefined) =>
  min == null ? "" : max != null && max !== min ? `${min}–${max}` : String(min);

export const formatSecondsRange = (min: number | null | undefined, max: number | null | undefined) =>
  min == null ? "" : `${range(min, max)} s`;
export const formatNumberRange = range;

/** Compact target text, e.g. "8–10 reps /leg · RIR 2–3 · Rest 60–90 s". */
export function formatTarget(set: TargetFields, opts: { repsWord?: boolean; rest?: boolean } = {}): string {
  const { repsWord = true, rest = true } = opts;
  const side = set.per_side ? ` /${set.per_side}` : "";
  const parts: string[] = [];
  if (set.duration_sec != null) parts.push(formatSecondsRange(set.duration_sec, set.duration_max_sec) + side);
  else if (set.reps_min != null) parts.push(`${range(set.reps_min, set.reps_max)}${repsWord ? " reps" : ""}${side}`);
  if (set.rpe != null) parts.push(`RPE ${range(set.rpe, set.rpe_max)}`);
  if (set.rir != null) parts.push(`RIR ${range(set.rir, set.rir_max)}`);
  if (set.pct_1rm != null) parts.push(`${set.pct_1rm}% of max`);
  if (rest && set.rest_sec != null) parts.push(set.rest_sec === 0 && set.rest_max_sec == null ? "No rest" : `Rest ${formatSecondsRange(set.rest_sec, set.rest_max_sec)}`);
  return parts.join(" · ");
}

export type Prescription = { reps_min: number | null; reps_max: number | null; duration_sec: number | null; duration_max_sec: number | null; note: string };
const clock = (m: string, s: string) => Number(m) * 60 + Number(s);
export function parsePrescription(text: string): Prescription {
  const value = text.trim();
  const empty = { reps_min: null, reps_max: null, duration_max_sec: null, note: "" };
  const time = /^(\d+):([0-5]\d)(?:\s*[-–]\s*(\d+):([0-5]\d))?$/.exec(value);
  if (time) {
    const min = clock(time[1]!, time[2]!), max = time[3] ? clock(time[3], time[4]!) : null;
    if (max == null || max >= min) return { ...empty, duration_sec: min, duration_max_sec: max != null && max !== min ? max : null };
  }
  const secs = /^(\d+)(?:\s*[-–]\s*(\d+))?\s*(?:s|sec)$/i.exec(value);
  if (secs) {
    const min = Number(secs[1]), max = secs[2] ? Number(secs[2]) : null;
    if (max == null || max >= min) return { ...empty, duration_sec: min, duration_max_sec: max != null && max !== min ? max : null };
  }
  const reps = /^(\d+)(?:\s*[-–]\s*(\d+))?$/.exec(value);
  if (reps && Number(reps[1]) > 0 && Number(reps[2] ?? reps[1]) >= Number(reps[1])) return { ...empty, reps_min: Number(reps[1]), reps_max: Number(reps[2] ?? reps[1]), duration_sec: null };
  return { ...empty, duration_sec: null, note: value };
}
const mmss = (s: number) => `${Math.floor(s / 60).toString().padStart(2, "0")}:${(s % 60).toString().padStart(2, "0")}`;
export function formatPrescription(set: Pick<Prescription, "reps_min" | "reps_max" | "duration_sec"> & { duration_max_sec?: number | null }): string {
  if (set.duration_sec != null) return set.duration_max_sec != null && set.duration_max_sec !== set.duration_sec ? `${mmss(set.duration_sec)}-${mmss(set.duration_max_sec)}` : mmss(set.duration_sec);
  if (set.reps_min == null) return "";
  return set.reps_max != null && set.reps_max !== set.reps_min ? `${set.reps_min}-${set.reps_max}` : String(set.reps_min);
}
export function workoutOffset(week: number, day: number) {
  if (!Number.isInteger(week) || week < 1 || !Number.isInteger(day) || day < 1 || day > 7) throw new Error("Invalid week or day");
  return (week - 1) * 7 + day - 1;
}
export function scheduledDate(start: string, week: number, day: number) {
  const date = new Date(`${start}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + workoutOffset(week, day));
  return date.toISOString().slice(0, 10);
}

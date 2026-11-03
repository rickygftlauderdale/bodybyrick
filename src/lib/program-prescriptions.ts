export type Prescription = { reps_min: number | null; reps_max: number | null; duration_sec: number | null; note: string };
export function parsePrescription(text: string): Prescription {
  const value = text.trim();
  const time = /^(\d+):([0-5]\d)$/.exec(value);
  if (time) return { reps_min: null, reps_max: null, duration_sec: Number(time[1]) * 60 + Number(time[2]), note: "" };
  const reps = /^(\d+)(?:\s*-\s*(\d+))?$/.exec(value);
  if (reps && Number(reps[1]) > 0 && Number(reps[2] ?? reps[1]) >= Number(reps[1])) return { reps_min: Number(reps[1]), reps_max: Number(reps[2] ?? reps[1]), duration_sec: null, note: "" };
  return { reps_min: null, reps_max: null, duration_sec: null, note: value };
}
export function formatPrescription(set: Pick<Prescription, "reps_min" | "reps_max" | "duration_sec">): string {
  if (set.duration_sec != null) return `${Math.floor(set.duration_sec / 60).toString().padStart(2, "0")}:${(set.duration_sec % 60).toString().padStart(2, "0")}`;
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
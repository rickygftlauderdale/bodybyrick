import { toKg, type WeightUnit } from "@/lib/units";

export type SessionSetCell = {
  weight: string; reps: string; duration?: string; comment: string;
  canonicalWeight?: number | null | undefined; saved?: boolean;
};
type SetIdentity = {
  session_id: string; exercise_position: number; exercise_name: string;
  set_number: number; client_set_id: string | null;
};
export function buildSessionSetRow(cell: SessionSetCell, unit: WeightUnit, identity: SetIdentity) {
  const weightText = cell.weight.trim().replace(",", ".");
  const weight = weightText ? Number(weightText) : null;
  if (weight !== null && (!Number.isFinite(weight) || weight < 0)) throw new Error("Enter a valid weight.");
  let reps = cell.reps.trim() ? parseInt(cell.reps, 10) : null;
  let duration_sec: number | null = null;
  const duration = cell.duration?.trim() ?? "";
  if (duration) {
    const clock = /^(\d+):([0-5]\d)$/.exec(duration);
    const seconds = /^(\d+)\s*(?:s|sec)$/i.exec(duration);
    if (clock) duration_sec = Number(clock[1]) * 60 + Number(clock[2]);
    else if (seconds) duration_sec = Number(seconds[1]);
    else if (/^\d+$/.test(duration) && Number(duration) > 0 && Number.isSafeInteger(Number(duration))) {
      if (reps === null) reps = Number(duration);
    } else throw new Error("Enter time as minutes:seconds.");
    if (duration_sec !== null && !Number.isSafeInteger(duration_sec)) throw new Error("Enter time as minutes:seconds.");
  }
  return { ...identity, reps, duration_sec, comment: cell.comment,
    weight: cell.canonicalWeight !== undefined ? cell.canonicalWeight : weight === null ? null : toKg(weight, unit),
  };
}
type LoggerExercise = { position: number; name: string; target_sets: number; sets: { set_number: number; id: string }[] };
export function collectSessionSetRows(cells: Record<string, SessionSetCell>, exercises: LoggerExercise[], extra: Record<number, number>, unit: WeightUnit, sessionId: string) {
  return exercises.flatMap(exercise => {
    const count = Math.max(exercise.target_sets, extra[exercise.position] ?? 0);
    return Array.from({ length: count }, (_, i) => i + 1).flatMap(set => {
      const cell = cells[`${exercise.position}-${set}`];
      return cell ? [buildSessionSetRow(cell, unit, {
        session_id: sessionId, exercise_position: exercise.position, exercise_name: exercise.name,
        set_number: set, client_set_id: exercise.sets.find(s => s.set_number === set)?.id ?? null,
      })] : [];
    });
  });
}
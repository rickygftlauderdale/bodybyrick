import { formatTarget } from "@/lib/set-targets";

export type LoggerCell = { weight: string; reps: string; duration?: string; saved?: boolean; comment?: string };
export function loggerTotals(cells: Record<string, LoggerCell>) {
  return Object.values(cells).reduce((total, cell) => {
    const reps = Number(cell.reps), weight = Number(cell.weight.replace(",", "."));
    if (Number.isFinite(reps) && reps >= 0) total.reps += reps;
    if (Number.isFinite(reps) && reps >= 0 && Number.isFinite(weight) && weight >= 0) total.volume += weight * reps;
    return total;
  }, { reps: 0, volume: 0 });
}
export function savedSet(cell?: LoggerCell) {
  return !!cell?.saved && !!(cell.weight || cell.reps || cell.duration);
}
export function removableExtra(target: number, count: number, cell?: LoggerCell) {
  return count > target && !cell?.saved && !cell?.weight && !cell?.reps && !cell?.duration && !cell?.comment;
}
export function targetSummary(sets: Parameters<typeof formatTarget>[0][]) {
  const targets = sets.map(set => formatTarget(set, { repsWord: false, rest: false }));
  return targets.every(target => target === targets[0]) ? `${sets.length} x ${targets[0] || "–"}` : targets.join(", ");
}
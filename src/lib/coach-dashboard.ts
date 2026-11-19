import { RICK_ID } from "./self-training";
import { nutrients, totalNutrients, type Nutrients } from "./food-diary";

export function currentBoardRows<T extends { client_id: string }>(rows: T[], links: { client_id: string; status: string }[]): T[] {
  const ids = new Set(links.filter(l => ["active", "leaving"].includes(l.status)).map(l => l.client_id));
  return rows.filter(r => ids.has(r.client_id) && r.client_id !== RICK_ID);
}
export function workoutCounts(rows: { client_id: string; scheduled_date: string; status: string }[], clientId: string, today: string) {
  const assigned = rows.filter(r => r.client_id === clientId && r.status === "assigned");
  return { today: assigned.filter(r => r.scheduled_date === today).length, overdue: assigned.filter(r => r.scheduled_date < today).length };
}
export function workoutDayLabel(date: string, today: string) { return date === today ? "Today" : date < today ? "Overdue" : null; }
export function nutritionSnapshot(entries: (Nutrients & { diary_date: string })[], targets: Nutrients | null, today: string) {
  const rows = entries.filter(e => e.diary_date === today);
  return { targetsSet: !!targets && nutrients.some(n => targets[n] !== null), lastLog: entries.map(e => e.diary_date).sort().at(-1) ?? null, loggedToday: rows.length > 0, ...totalNutrients(rows) };
}
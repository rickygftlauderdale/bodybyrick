/** Pure helpers for the client home dashboard. Dates are plain YYYY-MM-DD strings. */
import { addDays } from "@/lib/training";

/** Distinct, valid YYYY-MM-DD days from any rows that may carry a date column. */
export function uniqueDays(rows: Array<Record<string, unknown>>, column: string): string[] {
  const days = new Set<string>();
  for (const row of rows) {
    const value = row[column];
    if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)) days.add(value);
  }
  return [...days].sort();
}

/**
 * Consecutive days ending today (or yesterday, so a day in progress does not
 * reset the streak) where the client completed a workout or logged food.
 */
export function dayStreak(activeDays: string[], today: string): number {
  const days = new Set(activeDays);
  let cursor = days.has(today) ? today : addDays(today, -1);
  let streak = 0;
  while (days.has(cursor)) {
    streak += 1;
    cursor = addDays(cursor, -1);
  }
  return streak;
}

/** Workouts assigned inside the week and how many of them are finished. */
export function weeklyGoal(
  assigned: Array<{ date: string; done: boolean }>,
  week: string[],
): { done: number; target: number } {
  const inWeek = assigned.filter((a) => week.includes(a.date));
  return { done: inWeek.filter((a) => a.done).length, target: inWeek.length };
}

/** "3 of 4" for a weekly goal, or a plain message when nothing is assigned. */
export function goalLabel(done: number, target: number): string {
  return target === 0 ? "No workouts assigned this week" : `${done} of ${target}`;
}

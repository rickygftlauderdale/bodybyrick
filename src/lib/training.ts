/** Date helpers for the Training tab. All dates are plain YYYY-MM-DD strings handled in UTC. */
export const addDays = (iso: string, n: number) => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
/** Monday-first week containing the date. */
export const weekOf = (iso: string) => {
  const dow = (new Date(`${iso}T00:00:00Z`).getUTCDay() + 6) % 7;
  const monday = addDays(iso, -dow);
  return Array.from({ length: 7 }, (_, i) => addDays(monday, i));
};
const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
/** "NOV '26" */
export const monthLabel = (iso: string) => `${MONTHS[Number(iso.slice(5, 7)) - 1]} '${iso.slice(2, 4)}`;
/** One dot per scheduled session, at most two. */
export const dotCount = (n: number) => Math.min(n, 2);
/** Block/exercise label: "A" for straight sets, "C1"/"C2" inside a superset or circuit. */
export const exerciseLabel = (blockIndex: number, kind: string, exerciseIndex: number) =>
  `${String.fromCharCode(65 + blockIndex)}${kind !== "straight" ? exerciseIndex + 1 : ""}`;
export const isoFromDate = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export const dateFromIso = (iso: string) => new Date(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10)));

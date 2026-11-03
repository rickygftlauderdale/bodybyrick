export type WeightUnit = "lb" | "kg";
export const KG_PER_LB = 0.45359237;
export const unitOf = (value: unknown): WeightUnit => value === "kg" ? "kg" : "lb";
export const fromKg = (kg: number, unit: WeightUnit) => unit === "lb" ? kg / KG_PER_LB : kg;
export const toKg = (weight: number, unit: WeightUnit) => unit === "lb" ? weight * KG_PER_LB : weight;
export const roundWeight = (weight: number) => Math.round((weight + Number.EPSILON) * 2) / 2;
export const displayWeight = (kg: number | null | undefined, unit: WeightUnit) => kg == null ? "" : String(roundWeight(fromKg(kg, unit)));
export const displayVolume = (kg: number, unit: WeightUnit) => Math.round(fromKg(kg, unit)).toLocaleString();
export function feedbackSetLine(set: { exercise_name: string; set_number: number; weight: number | null; reps: number | null; comment: string }, unit: WeightUnit) {
  return `${set.exercise_name} set ${set.set_number}: ${displayWeight(set.weight, unit) || "-"} ${unit} x ${set.reps ?? "-"}${set.comment ? ` (${set.comment})` : ""}`;
}
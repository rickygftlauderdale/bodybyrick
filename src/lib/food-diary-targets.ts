import { z } from "zod";
import { emptyNutrients, nutrients, type Nutrients } from "./food-diary";

const grams = z.number().finite("Enter a finite number.").nonnegative("Grams must be zero or greater.").nullable();
export const diaryTargetsSchema = z.object({
  clientId: z.string().uuid(),
  calories: z.number().finite("Enter a finite number.").positive("Calories must be greater than zero, or blank.").nullable(),
  protein: grams,
  carbs: grams,
  fat: grams,
}).strict();
export type TargetFields = Record<keyof Nutrients, string>;
export const targetFields = (saved?: Nutrients | null): TargetFields => Object.fromEntries(
  nutrients.map(n => [n, saved?.[n] == null ? "" : String(saved[n])]),
) as TargetFields;
export function parseTargetFields(clientId: string, fields: TargetFields) {
  const values = Object.fromEntries(nutrients.map(n => {
    const text = fields[n].trim();
    // Do not coerce malformed input, hex, Infinity or explicit zero into unset.
    return [n, text === "" ? null : /^(?:\d+(?:\.\d*)?|\.\d+)$/.test(text) ? Number(text) : NaN];
  }));
  return diaryTargetsSchema.parse({ clientId, ...values });
}
export const blankTargetFields = () => targetFields(emptyNutrients());
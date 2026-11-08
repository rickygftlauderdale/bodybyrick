import { z } from "zod";
import type { Food } from "./food-diary";
const nutrient = z.number().finite().nonnegative().max(1000000);
export const customFoodSchema = z.object({
  name: z.string().trim().min(1, "Enter a food or meal name.").max(300),
  servingDescription: z.string().trim().min(1, "Enter a serving description.").max(200),
  quantity: z.number().finite().positive().max(100000),
  calories: nutrient, protein: nutrient, carbs: nutrient, fat: nutrient,
});
export function makeCustomFood(input: unknown): { food: Food; quantity: number } {
  const data = customFoodSchema.parse(input);
  return { quantity: data.quantity, food: { id: null, name: data.name, brand: "", source: "Custom", basis: "serving", servingDescription: data.servingDescription, servingGrams: null, portions: [], values: { calories: data.calories, protein: data.protein, carbs: data.carbs, fat: data.fat } } };
}
import { z } from "zod";
import type { Food } from "./food-diary";
import { customFoodSchema } from "./custom-food";
const nutrient = z.number().finite().min(0).max(1000000).nullable();
const values = z.object({ calories: nutrient, protein: nutrient, carbs: nutrient, fat: nutrient });
export const foodSchema = z.object({ id: z.number().int().positive().nullable(), name: z.string().trim().min(1).max(300), brand: z.string().max(300), source: z.string().max(50), basis: z.enum(["100g", "serving"]), values, portions: z.array(z.object({ label: z.string().max(300), grams: z.number().finite().positive().max(100000) })).max(100), servingGrams: z.number().finite().positive().nullable(), servingDescription: z.string().trim().min(1).max(200).optional() }).superRefine((food, ctx) => {
  if (food.source !== "Custom") return;
  if (food.id !== null || food.basis !== "serving" || food.servingGrams !== null || food.portions.length !== 0 || !customFoodSchema.safeParse({ name: food.name, servingDescription: food.servingDescription, quantity: 1, ...food.values }).success) ctx.addIssue({ code: "custom", message: "Invalid custom food serving or nutrition values." });
}).transform(({ servingDescription, ...food }): Food => ({ ...food, ...(servingDescription ? { servingDescription } : {}) }));

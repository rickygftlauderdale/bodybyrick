// @vitest-environment node
import { describe, expect, it } from "vitest";
import { customFoodSchema, makeCustomFood } from "../lib/custom-food";
import { scaleFood, totalNutrients } from "../lib/food-diary";
const input={name:"Custom fixture",servingDescription:"1 bowl",quantity:1.25,calories:240,protein:12,carbs:30,fat:8};
describe("custom food validation and scaling",()=>{
 it("multiplies per-serving calories and total carbs by fractional quantity",()=>{const {food,quantity}=makeCustomFood(input);expect(scaleFood(food,quantity,"serving")).toEqual({calories:300,protein:15,carbs:37.5,fat:10});});
 it("never infers household grams",()=>{const {food}=makeCustomFood(input);expect(food.servingGrams).toBeNull();expect(food.portions).toEqual([]);expect(()=>scaleFood(food,1,"g")).toThrow(/conversion/);});
 it("requires a name and serving description",()=>{for(const key of ["name","servingDescription"]) expect(customFoodSchema.safeParse({...input,[key]:" "}).success).toBe(false);});
 it.each([NaN,Infinity,-Infinity,-1])("rejects invalid nutrition %s in every field",value=>{for(const key of ["calories","protein","carbs","fat"]) expect(customFoodSchema.safeParse({...input,[key]:value}).success).toBe(false);});
 it("preserves explicit zero nutrition",()=>expect(makeCustomFood({...input,calories:0,protein:0,carbs:0,fat:0}).food.values).toEqual({calories:0,protein:0,carbs:0,fat:0}));
 it("rejects missing nutrition and zero/invalid serving quantities",()=>{expect(customFoodSchema.safeParse({...input,calories:null}).success).toBe(false);for(const quantity of [0,-1,NaN,Infinity]) expect(customFoodSchema.safeParse({...input,quantity}).success).toBe(false);});
 it("custom totals combine normally with other diary entries",()=>{const {food}=makeCustomFood(input);expect(totalNutrients([scaleFood(food,0.5,"serving"),scaleFood(food,1,"serving")]).values).toEqual({calories:360,protein:18,carbs:45,fat:12});});
});
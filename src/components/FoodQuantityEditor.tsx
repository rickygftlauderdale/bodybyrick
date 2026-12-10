import { Minus, Plus } from "lucide-react";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Label } from "./ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "./ui/select";
import { emptyNutrients, nutrients, portionGrams, portionUnits, scaleFood, type Food } from "@/lib/food-diary";

export function FoodQuantityEditor({ food, amount, unit, onAmount, onUnit, id = "food-amount" }: { food: Food; amount: string; unit: string; onAmount: (value: string) => void; onUnit: (value: string) => void; id?: string }) {
  let computed = emptyNutrients(), grams: number | null = null, error = "";
  try {
    computed = scaleFood(food, Number(amount), unit);
    if (!(unit === "serving" && food.basis === "serving" && !food.servingGrams)) grams = portionGrams(food, Number(amount), unit);
  } catch (e) { error = e instanceof Error ? e.message : "Invalid amount"; }
  function step(delta: number) { onAmount(String(Math.min(100000, Math.max(0.5, Math.round(((Number(amount) || 0) + delta) * 1000) / 1000)))); }
  return <div className="space-y-2">
    <div className="grid grid-cols-2 gap-2">
      <div className="min-w-0"><Label htmlFor={id}>How many</Label><div className="flex items-center gap-1">
        <Button type="button" variant="outline" size="icon" className="shrink-0" aria-label="Decrease quantity" title="Decrease by 0.5" onClick={() => step(-0.5)}><Minus className="h-4 w-4" /></Button>
        <Input id={id} aria-label="How many" type="text" inputMode="decimal" step="any" className="min-w-0" value={amount} onChange={e => { if (/^\d*\.?\d*$/.test(e.target.value)) onAmount(e.target.value); }} />
        <Button type="button" variant="outline" size="icon" className="shrink-0" aria-label="Increase quantity" title="Increase by 0.5" onClick={() => step(0.5)}><Plus className="h-4 w-4" /></Button>
      </div></div>
      <div className="min-w-0"><Label htmlFor={`${id}-unit`}>Unit</Label><Select value={unit} onValueChange={onUnit}><SelectTrigger id={`${id}-unit`} className="w-full [&>span]:truncate" aria-label="Food amount unit"><SelectValue /></SelectTrigger><SelectContent>{portionUnits(food).map((p, i) => <SelectItem key={`${p.value}-${i}`} value={p.value}>{p.value === "serving" && food.servingDescription ? `serving (${food.servingDescription})` : p.label}</SelectItem>)}</SelectContent></Select></div>
    </div>
    <div aria-live="polite" className="grid grid-cols-2 gap-2 text-sm">{nutrients.map(n => <p key={n} className="capitalize">{n === "carbs" ? "Total carbs" : n}: {computed[n] === null ? "Unavailable" : Number(computed[n].toFixed(1))}</p>)}</div>
    <p className="text-xs text-muted-foreground">{grams === null ? "Serving weight unavailable." : `Total weight: ${Number(grams.toFixed(2))} g`}</p>
    {error && <p role="alert" className="text-sm text-warning">{error}</p>}
  </div>;
}
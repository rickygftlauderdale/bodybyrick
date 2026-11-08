import { useState } from "react";
import { makeCustomFood } from "@/lib/custom-food";
import { nutrients, type Food } from "@/lib/food-diary";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Label } from "./ui/label";
export function CustomFoodForm({ onReady }: { onReady: (food: Food, quantity: number) => void }) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [quantity, setQuantity] = useState("1");
  const [values, setValues] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  return <form className="space-y-3 border-t pt-3" onSubmit={e => {
    e.preventDefault(); setError("");
    try {
      const result = makeCustomFood({ name, servingDescription: description, quantity: quantity.trim() ? Number(quantity) : NaN, ...Object.fromEntries(nutrients.map(n => [n, values[n]?.trim() ? Number(values[n]) : NaN])) });
      onReady(result.food, result.quantity);
    } catch { setError("Enter a name, serving description, positive quantity and nonnegative nutrition values for every field."); }
  }}>
    <div><Label htmlFor="custom-name">Food or meal name</Label><Input id="custom-name" required maxLength={300} value={name} onChange={e => setName(e.target.value)} /></div>
    <div><Label htmlFor="custom-description">Serving description</Label><Input id="custom-description" required maxLength={200} placeholder="e.g. 1 bowl or 1 plate" value={description} onChange={e => setDescription(e.target.value)} /></div>
    <div><Label htmlFor="custom-quantity">Quantity of servings</Label><Input id="custom-quantity" required type="number" min="0.000001" max="100000" step="any" value={quantity} onChange={e => setQuantity(e.target.value)} /></div>
    <p className="text-xs text-muted-foreground">Nutrition per serving · kcal and grams. No weight is assumed for household servings.</p>
    <div className="grid grid-cols-2 gap-3">{nutrients.map(n => <div key={n}><Label htmlFor={`custom-${n}`} className="capitalize">{n === "carbs" ? "Total carbs" : n} per serving ({n === "calories" ? "kcal" : "g"})</Label><Input id={`custom-${n}`} required type="number" min="0" max="1000000" step="any" value={values[n] ?? ""} onChange={e => setValues(v => ({ ...v, [n]: e.target.value }))} /></div>)}</div>
    {error && <p role="alert" className="text-sm text-warning">{error}</p>}
    <Button type="submit">Review custom food</Button>
  </form>;
}
import { useCallback, useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Camera, Plus, Search, Star, Trash2 } from "lucide-react";
import { AppShell } from "./AppShell";
import { BarcodeScanner } from "./BarcodeScanner";
import { DiaryTargetEditor } from "./DiaryTargetEditor";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Label } from "./ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "./ui/select";
import { useMe, todayISO } from "@/lib/me";
import { diaryPreviewHost, emptyNutrients, meals, nutrients, scaleFood, totalNutrients, type Food, type Meal } from "@/lib/food-diary";
import { copyMeal, deleteFood, favoriteFood, getDiary, getFood, saveFood, searchFood } from "@/lib/food-diary.functions";
import { toast } from "sonner";
type Result = { id: number; name: string; brand: string; source: string };
const show = (v: number | null) => v === null ? "Unavailable" : Math.round(v * 10) / 10;
export function PreviewDiaryLink({ children }: { children: React.ReactNode }) {
  const [preview, setPreview] = useState(false);
  useEffect(() => setPreview(diaryPreviewHost(window.location.hostname)), []);
  return preview ? children : null;
}
export function FoodDiary({ clientId }: { clientId?: string }) {
  const { data: me } = useMe();
  const [enabled, setEnabled] = useState(false);
  const [date, setDate] = useState("");
  useEffect(() => { setEnabled(diaryPreviewHost(window.location.hostname)); setDate(todayISO()); }, []);
  const read = useServerFn(getDiary);
  const qc = useQueryClient();
  const owner = clientId ?? me?.id ?? "";
  const coach = !!clientId;
  const key = ["food-diary", owner, date];
  const diary = useQuery({ queryKey: key, enabled: enabled && !!owner && !!date, queryFn: () => read({ data: { clientId: owner, date } }) });
  const refresh = () => qc.invalidateQueries({ queryKey: ["food-diary", owner] });
  const [meal, setMeal] = useState<Meal>("breakfast");
  const [add, setAdd] = useState(false);
  const remove = useServerFn(deleteFood);
  const copy = useServerFn(copyMeal);
  const [copyDate, setCopyDate] = useState("");
  const [busy, setBusy] = useState(false);
  async function act(fn: () => Promise<unknown>) { setBusy(true); try { await fn(); await refresh(); } catch(e) { toast.error(e instanceof Error ? e.message : "Couldn't save."); } finally { setBusy(false); } }
  const entries = diary.data?.entries ?? [];
  const totals = totalNutrients(entries);
  return <AppShell title={coach ? "Client food diary" : "Food diary"}>
    {!enabled ? <p role="status">Food diary is available in preview only.</p> : <>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3"><div><h2 className="text-3xl font-bold">Daily nutrition</h2><p className="text-sm text-muted-foreground">{coach ? "Client-reported food history" : "Your food diary"} · Preview</p></div><div><Label htmlFor="diary-date">Date</Label><Input id="diary-date" type="date" value={date} onChange={e => { setDate(e.target.value); setAdd(false); }} /></div></div>
      {diary.isPending ? <p role="status">Loading diary…</p> : diary.isError ? <div role="alert"><p>Unable to load this diary. It may not be available to your account.</p><Button variant="outline" onClick={() => diary.refetch()}>Retry</Button></div> : <>
        <section className="grid grid-cols-2 gap-4 border-y py-4 sm:grid-cols-4" aria-label="Daily totals">
          {nutrients.map(n => <div key={n}><p className="capitalize text-sm text-muted-foreground">{n}{n === "calories" ? " (kcal)" : " (g)"}</p><p className="text-2xl font-bold text-primary">{show(totals.values[n])}</p><p className="text-xs text-muted-foreground">Target: {diary.data?.targets?.[n] == null ? "Unset" : show(diary.data.targets[n])}</p></div>)}
        </section>
        {totals.incomplete && <p role="status" className="mt-2 text-sm text-warning">Some nutrients are unavailable; affected daily totals are incomplete.</p>}
        {!diary.data?.targets && <p className="mt-2 text-sm text-muted-foreground">Nutrition targets have not been assigned.</p>}
        {coach && me?.role === "coach" && <DiaryTargetEditor key={`${owner}:${JSON.stringify(diary.data?.targets ?? null)}`} clientId={owner} targets={diary.data?.targets ?? null} />}
        {me?.role === "client" && !coach && add && <FoodPicker meal={meal} date={date} clientId={owner} recent={diary.data?.recent.map(r => r.food as unknown as Food) ?? []} favorites={diary.data?.favorites.map(r => ({ id: r.id, food: r.food as unknown as Food })) ?? []} onSaved={async () => { setAdd(false); await refresh(); }} onClose={() => setAdd(false)} />}
        {meals.map(m => <section key={m} className="border-b py-5"><div className="flex items-center justify-between"><h3 className="text-2xl font-bold capitalize">{m}</h3>{!coach && <Button variant="ghost" size="icon" aria-label={`Add food to ${m}`} onClick={() => { setMeal(m); setAdd(true); }}><Plus /></Button>}</div>
          {entries.filter(e => e.meal === m).length === 0 ? <p className="mt-2 text-sm text-muted-foreground">No food logged.</p> : <ul className="divide-y">{entries.filter(e => e.meal === m).map(e => { const food = e.food as unknown as Food; return <li key={e.id} className="flex items-start gap-2 py-3"><div className="min-w-0 flex-1"><p className="break-words font-semibold">{food.name}</p><p className="text-xs text-muted-foreground">{e.amount} {e.unit} · {food.source}</p><p className="mt-1 text-sm">{show(e.calories)} kcal · P {show(e.protein)} · C {show(e.carbs)} · F {show(e.fat)}</p></div>{!coach && <Button variant="ghost" size="icon" disabled={busy} aria-label={`Remove ${food.name}`} onClick={() => act(() => remove({ data: e.id }))}><Trash2 className="h-4 w-4" /></Button>}</li>; })}</ul>}
          {!coach && entries.some(e => e.meal === m) && <div className="mt-2 flex flex-wrap gap-2"><Input aria-label={`Copy ${m} to date`} type="date" className="w-auto" value={copyDate} onChange={e => setCopyDate(e.target.value)} /><Button variant="outline" disabled={busy || !copyDate || copyDate === date} onClick={() => act(async () => { await copy({ data: { from: date, to: copyDate, meal: m } }); toast.success("Meal copied"); })}>Copy meal</Button></div>}
        </section>)}
      </>}
    </>}
  </AppShell>;
}
function FoodPicker({ meal, date, clientId, recent, favorites, onSaved, onClose }: { meal: Meal; date: string; clientId: string; recent: Food[]; favorites: { id: string; food: Food }[]; onSaved: () => Promise<void>; onClose: () => void }) {
  const search = useServerFn(searchFood), detail = useServerFn(getFood), save = useServerFn(saveFood), favorite = useServerFn(favoriteFood);
  const [query, setQuery] = useState("");
  const [barcode, setBarcode] = useState("");
  const [scan, setScan] = useState(false);
  const [results, setResults] = useState<Result[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [food, setFood] = useState<Food | null>(null);
  const [amount, setAmount] = useState("1");
  const [unit, setUnit] = useState("serving");
  const [manual, setManual] = useState(false);
  const [manualName, setManualName] = useState("");
  const [manualValues, setManualValues] = useState<Record<string,string>>({});
  function select(f: Food) { setFood(f); setUnit(f.basis === "serving" ? "serving" : "g"); setAmount(f.basis === "serving" ? "1" : "100"); setError(""); setManual(false); }
  const find = useCallback(async (q: string, isBarcode: boolean) => {
    setBusy(true); setError(""); setFood(null);
    try { const r = await search({ data: { query: q, barcode: isBarcode } }); setResults(r.foods); setError(r.error || (r.foods.length ? "" : isBarcode ? "No exact barcode match. Search by name or add manually." : "No foods found. Try another search or add manually.")); }
    catch { setError("Search failed. Try again or add manually."); } finally { setBusy(false); }
  }, [search]);
  const scanned = useCallback((code: string) => { setScan(false); setBarcode(code); void find(code, true); }, [find]);
  let computed = emptyNutrients(); let conversionError = "";
  if (food) try { computed = scaleFood(food, Number(amount), unit); } catch(e) { conversionError = e instanceof Error ? e.message : "Invalid amount"; }
  return <section className="my-5 border-y border-primary py-4" aria-label="Add food"><div className="mb-3 flex justify-between"><h3 className="text-xl font-bold capitalize">Add to {meal}</h3><Button variant="ghost" onClick={onClose}>Close</Button></div>
    <form className="flex gap-2" onSubmit={e => { e.preventDefault(); void find(query, false); }}><Input aria-label="Search USDA foods" placeholder="Search USDA foods" value={query} onChange={e => setQuery(e.target.value)} /><Button type="submit" size="icon" aria-label="Search foods" disabled={busy || !query.trim()}><Search /></Button></form>
    <form className="mt-2 flex gap-2" onSubmit={e => { e.preventDefault(); void find(barcode, true); }}><Input aria-label="UPC or EAN barcode" inputMode="numeric" placeholder="UPC / EAN (all digits)" value={barcode} onChange={e => setBarcode(e.target.value)} /><Button type="submit" variant="outline" disabled={busy || !barcode}>Find</Button><Button type="button" variant="outline" size="icon" aria-label="Scan barcode" onClick={() => setScan(true)}><Camera /></Button></form>
    {scan && <BarcodeScanner onScan={scanned} onClose={() => setScan(false)} />}
    {busy && <p role="status" className="my-3 text-sm">Loading…</p>}{error && <p role="alert" className="my-3 text-sm text-warning">{error}</p>}
    <ul className="mt-3 max-h-72 overflow-y-auto divide-y">{results.map(r => <li key={r.id}><Button variant="ghost" className="h-auto w-full justify-start whitespace-normal py-3 text-left" disabled={busy} onClick={async () => { setBusy(true); try { const d = await detail({ data: r.id }); if (d.food) select(d.food); else setError(d.error ?? "Details unavailable."); } catch { setError("Food details unavailable."); } finally { setBusy(false); } }}><span><span className="block">{r.name}</span><span className="block text-xs text-muted-foreground">{r.brand} · {r.source}</span></span></Button></li>)}</ul>
    {!food && <><div className="my-3"><h4 className="text-sm font-semibold">Favorites</h4>{favorites.length === 0 && <p className="text-xs text-muted-foreground">No favorites yet.</p>}{favorites.map(f => <div key={f.id} className="flex items-center"><Button variant="ghost" className="h-auto flex-1 justify-start whitespace-normal text-left" onClick={() => select(f.food)}>{f.food.name}</Button><Button variant="ghost" size="icon" aria-label={`Unfavorite ${f.food.name}`} onClick={async () => { try { await favorite({ data: { food: f.food, removeId: f.id } }); await onSaved(); } catch { setError("Couldn't remove favorite."); } }}><Star className="h-4 w-4" /></Button></div>)}</div><div className="my-3"><h4 className="text-sm font-semibold">Recent foods</h4>{Array.from(new Map(recent.map(f => [f.id ?? f.name, f])).values()).slice(0,8).map(f => <Button key={f.id ?? f.name} variant="ghost" className="h-auto w-full justify-start whitespace-normal text-left" onClick={() => select(f)}>{f.name}</Button>)}</div></>}
    <Button variant="outline" className="my-2" onClick={() => { setManual(true); setFood(null); }}>Add food manually</Button>
    {manual && <form className="space-y-3 border-t pt-3" onSubmit={e => { e.preventDefault(); const vals = Object.fromEntries(nutrients.map(n => [n, manualValues[n]?.trim() ? Number(manualValues[n]) : null])); select({ id: null, name: manualName, brand: "", source: "Manual", basis: "serving", servingGrams: null, portions: [], values: vals as Food["values"] }); }}><Label htmlFor="manual-name">Food name</Label><Input id="manual-name" required maxLength={300} value={manualName} onChange={e => setManualName(e.target.value)} /><p className="text-xs text-muted-foreground">Values for one serving. Leave unknown nutrients blank.</p><div className="grid grid-cols-2 gap-3">{nutrients.map(n => <div key={n}><Label htmlFor={`manual-${n}`} className="capitalize">{n} ({n === "calories" ? "kcal" : "g"})</Label><Input id={`manual-${n}`} type="number" min="0" step="any" value={manualValues[n] ?? ""} onChange={e => setManualValues(v => ({ ...v, [n]: e.target.value }))} /></div>)}</div><Button type="submit">Set serving values</Button></form>}
    {food && <div className="mt-3 space-y-3 border-t pt-3"><h4 className="break-words text-xl font-bold">{food.name}</h4><p className="text-xs text-muted-foreground">{food.brand} · {food.source} · Values per {food.basis === "100g" ? "100 g" : "USDA / manual serving"}</p><div className="flex gap-2"><div className="flex-1"><Label htmlFor="food-amount">Amount</Label><Input id="food-amount" type="number" min="0.001" max="100000" step="any" value={amount} onChange={e => setAmount(e.target.value)} /></div><div className="min-w-0 flex-1"><Label>Unit</Label><Select value={unit} onValueChange={setUnit}><SelectTrigger aria-label="Food amount unit"><SelectValue /></SelectTrigger><SelectContent>{(food.basis === "100g" || food.servingGrams) && <SelectItem value="g">Grams</SelectItem>}{food.basis === "serving" && <SelectItem value="serving">Serving</SelectItem>}{food.portions.map(p => <SelectItem key={p.label} value={p.label}>{p.label}</SelectItem>)}</SelectContent></Select></div></div><div className="grid grid-cols-2 gap-2 text-sm">{nutrients.map(n => <p key={n} className="capitalize">{n}: {show(computed[n])}</p>)}</div>{conversionError && <p role="alert" className="text-sm text-warning">{conversionError}</p>}<div className="flex gap-2"><Button disabled={busy || !!conversionError} onClick={async () => { setBusy(true); try { await save({ data: { clientId, date, meal, food, amount: Number(amount), unit } }); await onSaved(); } catch(e) { setError(e instanceof Error ? e.message : "Couldn't save food."); } finally { setBusy(false); } }}>Log food</Button><Button variant="outline" disabled={busy} onClick={async () => { setBusy(true); try { await favorite({ data: { food } }); toast.success("Added to favorites"); } catch { setError("Couldn't save favorite."); } finally { setBusy(false); } }}><Star className="h-4 w-4" /> Favorite</Button></div></div>}
  </section>;
}
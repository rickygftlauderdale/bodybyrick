import { useCallback, useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Camera, Pencil, Plus, Search, Star, Trash2 } from "lucide-react";
import { AppShell } from "./AppShell";
import { BarcodeScanner } from "./BarcodeScanner";
import { DiaryTargetEditor } from "./DiaryTargetEditor";
import { CustomFoodForm } from "./CustomFoodForm";
import { MealScan } from "./MealScan";
import { FoodQuantityEditor } from "./FoodQuantityEditor";
import { DiaryTotals } from "./DiaryTotals";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Label } from "./ui/label";
import { useMe, todayISO } from "@/lib/me";
import { useTrainingView } from "@/lib/use-training-view";
import { defaultPortion, entryPortion, meals, scaleFood, totalNutrients, type Food, type Meal } from "@/lib/food-diary";
import { copyMeal, deleteFood, favoriteFood, getDiary, getFood, lookupBarcode, saveFood, searchFood, updateFoodEntry } from "@/lib/food-diary.functions";
import { toast } from "sonner";
type Result = { id: number; name: string; brand: string; source: string };
const show = (v: number | null) => v === null ? "Unavailable" : Math.round(v * 10) / 10;
export function FoodDiary({ clientId }: { clientId?: string }) {
  const { data: me } = useMe();
  const { clientView } = useTrainingView();
  const [date, setDate] = useState("");
  useEffect(() => { setDate(todayISO()); }, []);
  const read = useServerFn(getDiary);
  const qc = useQueryClient();
  const owner = clientId ?? me?.id ?? "";
  const coach = !!clientId;
  const key = ["food-diary", owner, date];
  const diary = useQuery({ queryKey: key, enabled: !!owner && !!date, queryFn: () => read({ data: { clientId: owner, date } }) });
  const refresh = () => qc.invalidateQueries({ queryKey: ["food-diary", owner] });
  const [meal, setMeal] = useState<Meal>("breakfast");
  const [add, setAdd] = useState(false);
  const remove = useServerFn(deleteFood);
  const editEntry = useServerFn(updateFoodEntry);
  const [edit, setEdit] = useState<{ id: string; food: Food; amount: string; unit: string } | null>(null);
  const [editError, setEditError] = useState("");
  let editInvalid = false;
  if (edit) try { scaleFood(edit.food, Number(edit.amount), edit.unit); } catch { editInvalid = true; }
  const copy = useServerFn(copyMeal);
  const [copyDate, setCopyDate] = useState("");
  const [busy, setBusy] = useState(false);
  async function act(fn: () => Promise<unknown>) { setBusy(true); try { await fn(); await refresh(); } catch(e) { toast.error(e instanceof Error ? e.message : "Couldn't save."); } finally { setBusy(false); } }
  const entries = diary.data?.entries ?? [];
  const totals = totalNutrients(entries);
  return <AppShell title={coach ? "Client food diary" : "Food diary"}>
    <>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3"><div><h2 className="text-3xl font-bold">Daily nutrition</h2><p className="text-sm text-muted-foreground">{coach ? "Client-reported food history" : "Your food diary"}</p></div><div><Label htmlFor="diary-date">Date</Label><Input id="diary-date" type="date" value={date} onChange={e => { setDate(e.target.value); setAdd(false); setEdit(null); }} /></div></div>
      {clientView && !coach && !!owner && !!date && !add && <MealScan clientId={owner} date={date} onSaved={refresh} />}
      {diary.isPending ? <p role="status">Loading diary…</p> : diary.isError ? <div role="alert"><p>Unable to load this diary. It may not be available to your account.</p><Button variant="outline" onClick={() => diary.refetch()}>Retry</Button></div> : <>
        <DiaryTotals values={totals.values} targets={diary.data?.targets ?? null} />
        {totals.incomplete && <p role="status" className="mt-2 text-sm text-warning">Some nutrients are unavailable; affected daily totals are incomplete.</p>}
        {!diary.data?.targets && <p className="mt-2 text-sm text-muted-foreground">Nutrition targets have not been assigned.</p>}
        {coach && me?.role === "coach" && owner !== me.id && <DiaryTargetEditor key={owner} clientId={owner} targets={diary.data?.targets ?? null} />}
        {clientView && !coach && add && <FoodPicker meal={meal} date={date} clientId={owner} recent={diary.data?.recent.map(r => r.food as unknown as Food) ?? []} favorites={diary.data?.favorites.map(r => ({ id: r.id, food: r.food as unknown as Food })) ?? []} onSaved={async () => { setAdd(false); await refresh(); }} onClose={() => setAdd(false)} />}
        {edit && !coach && <section className="my-4 space-y-3 border-y border-primary py-4" aria-label="Edit food"><h3 className="text-xl font-bold">Edit {edit.food.name}</h3><FoodQuantityEditor food={edit.food} amount={edit.amount} unit={edit.unit} onAmount={amount => setEdit({ ...edit, amount })} onUnit={unit => setEdit({ ...edit, unit })} id="edit-food-amount" />{editError && <p role="alert" className="text-warning">{editError}</p>}<div className="flex gap-2"><Button disabled={busy || editInvalid} onClick={async () => { setBusy(true); setEditError(""); try { await editEntry({ data: { id: edit.id, amount: Number(edit.amount), unit: edit.unit } }); setEdit(null); await refresh(); } catch(e) { setEditError(e instanceof Error ? e.message : "Couldn't save changes."); await refresh(); } finally { setBusy(false); } }}>Save</Button><Button variant="outline" disabled={busy} onClick={() => setEdit(null)}>Cancel</Button></div></section>}
        {meals.map(m => <section key={m} className="border-b py-5"><div className="flex items-center justify-between"><h3 className="text-2xl font-bold capitalize">{m}</h3>{!coach && <Button variant="ghost" size="icon" aria-label={`Add food to ${m}`} onClick={() => { setMeal(m); setAdd(true); }}><Plus /></Button>}</div>
          {entries.filter(e => e.meal === m).length === 0 ? <p className="mt-2 text-sm text-muted-foreground">No food logged.</p> : <ul className="divide-y">{entries.filter(e => e.meal === m).map(e => { const food = e.food as unknown as Food; return <li key={e.id} className="flex items-start gap-2 py-3"><div className="min-w-0 flex-1"><p className="break-words font-semibold">{food.name}</p><p className="text-xs text-muted-foreground">{entryPortion(e)} · {food.source}</p><p className="mt-1 text-sm">{show(e.calories)} kcal · P {show(e.protein)} · C {show(e.carbs)} · F {show(e.fat)}</p></div>{!coach && <Button variant="ghost" size="icon" disabled={busy} aria-label={`Edit ${food.name}`} title="Edit" onClick={() => { setEdit({ id: e.id, food, amount: String(e.amount), unit: e.unit }); setEditError(""); setAdd(false); }}><Pencil className="h-4 w-4" /></Button>}{!coach && <Button variant="ghost" size="icon" disabled={busy} aria-label={`Remove ${food.name}`} onClick={() => act(() => remove({ data: e.id }))}><Trash2 className="h-4 w-4" /></Button>}</li>; })}</ul>}
          {!coach && entries.some(e => e.meal === m) && <div className="mt-2 flex flex-wrap gap-2"><Input aria-label={`Copy ${m} to date`} type="date" className="w-auto" value={copyDate} onChange={e => setCopyDate(e.target.value)} /><Button variant="outline" disabled={busy || !copyDate || copyDate === date} onClick={() => act(async () => { await copy({ data: { from: date, to: copyDate, meal: m } }); toast.success("Meal copied"); })}>Copy meal</Button></div>}
        </section>)}
      </>}
    </>
  </AppShell>;
}
function FoodPicker({ meal, date, clientId, recent, favorites, onSaved, onClose }: { meal: Meal; date: string; clientId: string; recent: Food[]; favorites: { id: string; food: Food }[]; onSaved: () => Promise<void>; onClose: () => void }) {
  const search = useServerFn(searchFood), lookup = useServerFn(lookupBarcode), detail = useServerFn(getFood), save = useServerFn(saveFood), favorite = useServerFn(favoriteFood);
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
  function select(f: Food) { setFood(f); const initial = defaultPortion(f); setUnit(initial.unit); setAmount(String(initial.amount)); setResults([]); setError(""); setManual(false); }
  const find = useCallback(async (q: string, isBarcode: boolean) => {
    setBusy(true); setError(""); setFood(null);
    try {
      if (isBarcode) { setResults([]); const r = await lookup({ data: { code: q } }); if (r.food) select(r.food); else setError(r.error ?? "We couldn't find that barcode. Try typing the numbers, searching by name, or add a custom food."); }
      else { const r = await search({ data: { query: q, barcode: false } }); setResults(r.foods); setError(r.error || (r.foods.length ? "" : "No foods found. Try another search or add manually.")); }
    }
    catch { setError("Couldn't reach the food database. Try again."); } finally { setBusy(false); }
  }, [search, lookup]);
  const scanned = useCallback((code: string) => { setScan(false); setBarcode(code); void find(code, true); }, [find]);
  let conversionError = "";
  if (food) try { scaleFood(food, Number(amount), unit); } catch(e) { conversionError = e instanceof Error ? e.message : "Invalid amount"; }
  return <section className="my-5 border-y border-primary py-4" aria-label="Add food"><div className="mb-3 flex justify-between"><h3 className="text-xl font-bold capitalize">Add to {meal}</h3><Button variant="ghost" onClick={onClose}>Close</Button></div>
    <MealScan compact clientId={clientId} date={date} meal={meal} onSaved={onSaved} />
    <form className="flex gap-2" onSubmit={e => { e.preventDefault(); void find(query, false); }}><Input aria-label="Search USDA foods" placeholder="Search USDA foods" value={query} onChange={e => setQuery(e.target.value)} /><Button type="submit" size="icon" aria-label="Search foods" disabled={busy || !query.trim()}><Search /></Button></form>
    <form className="mt-2 flex gap-2" onSubmit={e => { e.preventDefault(); void find(barcode, true); }}><Input aria-label="UPC or EAN barcode" inputMode="numeric" placeholder="UPC / EAN (all digits)" value={barcode} onChange={e => setBarcode(e.target.value)} /><Button type="submit" variant="outline" disabled={busy || !barcode}>Find</Button><Button type="button" variant="outline" onClick={() => setScan(true)}><Camera className="mr-1 h-4 w-4" />Scan</Button></form>
    {scan && <BarcodeScanner onScan={scanned} onClose={() => setScan(false)} />}
    {busy && <p role="status" className="my-3 text-sm">Loading…</p>}{error && <p role="alert" className="my-3 text-sm text-warning">{error}</p>}
    <ul className="mt-3 max-h-72 overflow-y-auto divide-y">{results.map(r => <li key={r.id}><Button variant="ghost" className="h-auto w-full justify-start whitespace-normal py-3 text-left" disabled={busy} onClick={async () => { setBusy(true); try { const d = await detail({ data: r.id }); if (d.food) select(d.food); else setError(d.error ?? "Details unavailable."); } catch { setError("Food details unavailable."); } finally { setBusy(false); } }}><span><span className="block">{r.name}</span><span className="block text-xs text-muted-foreground">{r.brand} · {r.source}</span></span></Button></li>)}</ul>
    {!food && <><div className="my-3"><h4 className="text-sm font-semibold">Favorites</h4>{favorites.length === 0 && <p className="text-xs text-muted-foreground">No favorites yet.</p>}{favorites.map(f => <div key={f.id} className="flex items-center"><Button variant="ghost" className="h-auto flex-1 justify-start whitespace-normal text-left" onClick={() => select(f.food)}>{f.food.name}</Button><Button variant="ghost" size="icon" aria-label={`Unfavorite ${f.food.name}`} onClick={async () => { try { await favorite({ data: { food: f.food, removeId: f.id } }); await onSaved(); } catch { setError("Couldn't remove favorite."); } }}><Star className="h-4 w-4" /></Button></div>)}</div><div className="my-3"><h4 className="text-sm font-semibold">Recent foods</h4>{Array.from(new Map(recent.map(f => [f.id ?? f.name, f])).values()).slice(0,8).map(f => <Button key={f.id ?? f.name} variant="ghost" className="h-auto w-full justify-start whitespace-normal text-left" onClick={() => select(f)}>{f.name}</Button>)}</div></>}
    <Button variant="outline" className="my-2" onClick={() => { setManual(true); setFood(null); setError(""); }}>Enter custom food</Button>
    {manual && <CustomFoodForm onReady={(f, quantity) => { select(f); setAmount(String(quantity)); }} />}
    {food && <div className="mt-3 space-y-3 border-t pt-3"><h4 className="break-words text-xl font-bold">{food.name}</h4><p className="text-xs text-muted-foreground">{food.brand} · {food.source} · {food.source === "Custom" && "Manually entered · "}Values per {food.basis === "100g" ? "100 g" : food.servingDescription || "USDA / manual serving"}</p><FoodQuantityEditor food={food} amount={amount} unit={unit} onAmount={setAmount} onUnit={setUnit} /><div className="flex gap-2"><Button disabled={busy || !!conversionError} onClick={async () => { setBusy(true); try { await save({ data: { clientId, date, meal, food, amount: Number(amount), unit } }); await onSaved(); } catch(e) { setError(e instanceof Error ? e.message : "Couldn't save food."); } finally { setBusy(false); } }}>Log food</Button><Button variant="outline" disabled={busy} onClick={async () => { setBusy(true); try { await favorite({ data: { food } }); toast.success("Added to favorites"); } catch { setError("Couldn't save favorite."); } finally { setBusy(false); } }}><Star className="h-4 w-4" /> Favorite</Button></div></div>}
  </section>;
}
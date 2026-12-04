import { useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Camera, Mic, ScanBarcode, Square, Trash2 } from "lucide-react";
import { BarcodeScanner } from "./BarcodeScanner";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Label } from "./ui/label";
import { CustomFoodForm } from "./CustomFoodForm";
import { meals, portionUnits, scaleFood, type Food, type Meal } from "@/lib/food-diary";
import { makeCustomFood } from "@/lib/custom-food";
import { getFood, lookupBarcode, saveFood, searchFood } from "@/lib/food-diary.functions";
import { scanMeal } from "@/lib/meal-scan.functions";
import { MAX_AUDIO_BYTES, MAX_IMAGE_BYTES, MAX_RECORD_SECONDS, mealForTime, type Candidate, type Clarify, type Estimate, type ScannedItem } from "@/lib/meal-scan";
import { toast } from "sonner";
type Row = { key: number; name: string; amount: string; unit: string; food: Food | null; candidates: Candidate[]; estimate: Estimate | null; clarify: Clarify | null };
type Stage = "idle" | "recording" | "processing" | "confirm";
const MIC_DENIED = "Microphone access is off. On iPhone: Settings → Safari (or this app) → Microphone → Allow, then reload this page.";
const CAM_DENIED = "Camera or photo access is off. On iPhone: Settings → Safari (or this app) → Camera → Allow, then reload this page.";
const r1 = (v: number | null) => v === null ? "—" : Math.round(v * 10) / 10;
let seq = 0;
function toRow(i: ScannedItem): Row { return { key: ++seq, name: i.name, amount: String(i.amount), unit: i.unit, food: i.food, candidates: i.candidates, estimate: i.estimate, clarify: i.clarify ?? null }; }
function blobToBase64(b: Blob): Promise<string> { return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(",")[1] ?? ""); r.onerror = rej; r.readAsDataURL(b); }); }
export function pickAudioType(): string { const MR = (globalThis as { MediaRecorder?: { isTypeSupported?: (t: string) => boolean } }).MediaRecorder; for (const t of ["audio/mp4;codecs=mp4a.40.2", "audio/mp4", "audio/webm;codecs=opus", "audio/webm"]) if (MR?.isTypeSupported?.(t)) return t; return ""; }
async function compressImage(file: File): Promise<Blob> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
    const scale = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement("canvas"); c.width = Math.round(img.naturalWidth * scale); c.height = Math.round(img.naturalHeight * scale);
    c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
    const out = await new Promise<Blob | null>(res => c.toBlob(res, "image/jpeg", 0.8));
    if (!out) throw new Error("encode");
    return out;
  } finally { URL.revokeObjectURL(url); }
}
export function MealScan({ clientId, date, meal: initialMeal, onSaved, compact }: { clientId: string; date: string; meal?: Meal; onSaved: () => Promise<void>; compact?: boolean }) {
  const scan = useServerFn(scanMeal), save = useServerFn(saveFood), search = useServerFn(searchFood), detail = useServerFn(getFood), barcodeLookup = useServerFn(lookupBarcode);
  const [barcodeOpen, setBarcodeOpen] = useState(false);
  const [stage, setStage] = useState<Stage>("idle");
  const [kind, setKind] = useState<"voice" | "photo">("voice");
  const [error, setError] = useState("");
  const [seconds, setSeconds] = useState(0);
  const [transcript, setTranscript] = useState<string | null>(null);
  const [thumb, setThumb] = useState<string | null>(null);
  const [rows, setRows] = useState<Row[]>([]);
  const [meal, setMeal] = useState<Meal>(initialMeal ?? "breakfast");
  const [editing, setEditing] = useState<number | null>(null);
  const [adding, setAdding] = useState<number | "new" | null>(null);
  const [custom, setCustom] = useState<number | "new" | null>(null);
  const [q, setQ] = useState(""); const [results, setResults] = useState<Candidate[]>([]);
  const [busy, setBusy] = useState(false);
  const rec = useRef<{ r: MediaRecorder; stream: MediaStream; timer: ReturnType<typeof setInterval>; auto: ReturnType<typeof setTimeout> } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  useEffect(() => { if (!initialMeal) setMeal(mealForTime()); }, [initialMeal]);
  useEffect(() => () => { const c = rec.current; if (c) { clearInterval(c.timer); clearTimeout(c.auto); c.stream.getTracks().forEach(t => t.stop()); } }, []);
  useEffect(() => () => { if (thumb) URL.revokeObjectURL(thumb); }, [thumb]);
  async function analyze(k: "voice" | "photo", blob: Blob) {
    setStage("processing"); setError("");
    try {
      const res = await scan({ data: { clientId, kind: k, mime: blob.type || (k === "voice" ? "audio/mp4" : "image/jpeg"), data: await blobToBase64(blob) } });
      if (!res.ok) { setError(res.message); setStage(rows.length ? "confirm" : "idle"); return; }
      setTranscript(res.transcript); setRows(prev => [...prev, ...res.items.map(toRow)]); setStage("confirm");
    } catch { setError("Couldn't analyze that. Check your connection and try again, or search / add a food."); setStage(rows.length ? "confirm" : "idle"); }
  }
  async function startVoice() {
    setError(""); setKind("voice");
    if (typeof window === "undefined" || !window.isSecureContext || !navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") { setError("Voice logging isn't supported in this browser. Update Safari or Chrome, or search / add a food."); return; }
    let stream: MediaStream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); }
    catch (e) { setError(e instanceof DOMException && (e.name === "NotAllowedError" || e.name === "SecurityError") ? MIC_DENIED : "No microphone was found. You can still search or add a food."); return; }
    const type = pickAudioType(); const chunks: Blob[] = [];
    const r = new MediaRecorder(stream, type ? { mimeType: type } : undefined);
    r.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
    r.onstop = () => {
      const c = rec.current; if (c) { clearInterval(c.timer); clearTimeout(c.auto); } rec.current = null; stream.getTracks().forEach(t => t.stop());
      const blob = new Blob(chunks, { type: (r.mimeType || type || "audio/mp4").split(";")[0] ?? "audio/mp4" });
      if (blob.size > MAX_AUDIO_BYTES) { setError("That recording is too long. Keep it under 30 seconds."); setStage(rows.length ? "confirm" : "idle"); return; }
      if (!blob.size) { setError("We didn't catch a meal. Try again, or search / add a food."); setStage(rows.length ? "confirm" : "idle"); return; }
      void analyze("voice", blob);
    };
    r.start(); setSeconds(0); setStage("recording");
    rec.current = { r, stream, timer: setInterval(() => setSeconds(s => s + 1), 1000), auto: setTimeout(() => { if (r.state === "recording") r.stop(); }, MAX_RECORD_SECONDS * 1000) };
  }
  function stopVoice() { const c = rec.current; if (c && c.r.state === "recording") c.r.stop(); }
  function cancelRecording() { const c = rec.current; if (c) { c.r.onstop = null; if (c.r.state === "recording") c.r.stop(); clearInterval(c.timer); clearTimeout(c.auto); c.stream.getTracks().forEach(t => t.stop()); rec.current = null; } setStage(rows.length ? "confirm" : "idle"); }
  async function onPhoto(file: File | undefined) {
    if (!file) return; setKind("photo"); setError("");
    if (!file.type.startsWith("image/") && !/\.(heic|heif)$/i.test(file.name)) { setError("This photo format isn't supported. Try taking a new photo or choosing a JPEG or PNG."); return; }
    let blob: Blob;
    try { blob = await compressImage(file); } catch { if (["image/jpeg", "image/png", "image/webp"].includes(file.type) && file.size <= MAX_IMAGE_BYTES) blob = file; else { setError("This photo format isn't supported. Try taking a new photo or choosing a JPEG or PNG."); return; } }
    if (blob.size > MAX_IMAGE_BYTES) { setError("That photo is too large. Try a new photo."); return; }
    setThumb(URL.createObjectURL(blob)); void analyze("photo", blob);
  }
  async function onBarcode(code: string) {
    setBarcodeOpen(false); setError(""); setBusy(true);
    let food: Food | null = null;
    try { const r = await barcodeLookup({ data: { code } }); food = r.food ?? null; } catch { food = null; }
    setBusy(false);
    if (food) { setFood("new", food); setStage("confirm"); return; }
    setError(`No exact barcode match for ${code}. Search by name below or add a custom food.`);
    setStage("confirm"); setAdding("new"); setQ(""); setResults([]);
  }
  function update(key: number, patch: Partial<Row>) { setRows(rs => rs.map(r => r.key === key ? { ...r, ...patch } : r)); }
  function setFood(target: number | "new", food: Food, amount?: number) {
    const unit = food.basis === "serving" ? "serving" : "g"; const a = String(amount ?? (food.basis === "serving" ? 1 : 100));
    if (target === "new") setRows(rs => [...rs, { key: ++seq, name: food.name, amount: a, unit, food, candidates: [], estimate: null, clarify: null }]);
    else update(target, { food, amount: a, unit, candidates: [], clarify: null });
    setAdding(null); setCustom(null); setResults([]); setQ(""); if (target !== "new") setEditing(target);
  }
  async function pick(target: number | "new", id: number) { setBusy(true); try { const d = await detail({ data: id }); if (d.food) setFood(target, d.food); else setError(d.error ?? "Food details unavailable."); } catch { setError("Food details unavailable."); } finally { setBusy(false); } }
  async function find() { setBusy(true); try { const r = await search({ data: { query: q, barcode: false } }); setResults(r.foods); if (r.error) setError(r.error); else if (!r.foods.length) setError("No foods found. Try another search or add a custom food."); } catch { setError("Search failed. Try again or add a custom food."); } finally { setBusy(false); } }
  function nutr(r: Row) { if (!r.food) return null; try { return scaleFood(r.food, Number(r.amount), r.unit); } catch { return null; } }
  function reset() { setRows([]); setTranscript(null); setThumb(null); setError(""); setEditing(null); setAdding(null); setCustom(null); setStage("idle"); }
  async function logAll() {
    setBusy(true); setError(""); const failed: Row[] = [];
    for (const r of rows) { try { await save({ data: { clientId, date, meal, food: r.food!, amount: Number(r.amount), unit: r.unit } }); } catch { failed.push(r); } }
    setBusy(false);
    if (failed.length) { setRows(failed); setError(`Couldn't log: ${failed.map(f => f.name).join(", ")}. The other items were logged. Try again.`); await onSaved(); return; }
    toast.success(`Logged ${rows.length} item${rows.length === 1 ? "" : "s"} to ${meal}`); reset(); await onSaved();
  }
  const finder = (target: number | "new") => <div className="mt-2 space-y-2">
    <form className="flex gap-2" onSubmit={e => { e.preventDefault(); if (q.trim()) void find(); }}><Input aria-label="Search USDA foods for this item" placeholder="Search USDA foods" value={q} onChange={e => setQ(e.target.value)} /><Button type="submit" disabled={busy || !q.trim()}>Search</Button></form>
    <ul className="divide-y">{results.map(c => <li key={c.id}><Button variant="ghost" className="h-auto w-full justify-start whitespace-normal text-left" disabled={busy} onClick={() => pick(target, c.id)}>{c.name}{c.brand && ` · ${c.brand}`}</Button></li>)}</ul>
    <Button variant="outline" size="sm" onClick={() => setCustom(target)}>Add as custom food</Button>
    {custom === target && <CustomFoodForm onReady={(f, quantity) => setFood(target, f, quantity)} />}
  </div>;
  const unmatched = rows.filter(r => !r.food).length, clarifying = rows.filter(r => !r.food && r.clarify).length, other = unmatched - clarifying;
  const big = compact ? "h-12 text-base" : "h-16 text-lg";
  return <section aria-label="Log by voice or photo" className="mb-4">
    <input ref={fileRef} type="file" accept="image/*" className="hidden" aria-label="Meal photo" onChange={e => { void onPhoto(e.target.files?.[0]); e.target.value = ""; }} />
    {(stage === "idle" || stage === "confirm") && <div className="grid grid-cols-2 gap-3">
      <Button className={big} onClick={() => fileRef.current?.click()}><Camera className="mr-2 h-6 w-6" />{stage === "confirm" && kind === "photo" ? "Retake photo" : "Scan photo"}</Button>
      <Button className={big} variant="secondary" onClick={startVoice}><Mic className="mr-2 h-6 w-6" />{stage === "confirm" && kind === "voice" ? "Re-record" : "Log by voice"}</Button>
      <Button className={`${big} col-span-2`} variant="outline" disabled={busy} onClick={() => setBarcodeOpen(o => !o)}><ScanBarcode className="mr-2 h-6 w-6" />Scan barcode</Button>
    </div>}
    {barcodeOpen && (stage === "idle" || stage === "confirm") && <BarcodeScanner onScan={code => void onBarcode(code)} onClose={() => setBarcodeOpen(false)} />}
    {stage === "recording" && <div className="rounded-lg border border-primary p-4 text-center" role="status">
      <p className="text-lg font-semibold">Say what you ate, like “2 eggs and toast”</p>
      <p className="my-2 flex items-center justify-center gap-2 text-2xl font-bold"><span className="h-3 w-3 animate-pulse rounded-full bg-destructive" aria-hidden />Recording 0:{String(seconds).padStart(2, "0")}</p>
      <p className="text-xs text-muted-foreground">Stops automatically at {MAX_RECORD_SECONDS} seconds.</p>
      <div className="mt-3 flex justify-center gap-2"><Button className="h-14 px-8 text-lg" onClick={stopVoice} aria-label="Stop recording"><Square className="mr-2" />Stop</Button><Button variant="ghost" onClick={cancelRecording}>Cancel</Button></div>
    </div>}
    {stage === "processing" && <p role="status" className="rounded-lg border p-4 text-center text-lg">{kind === "voice" ? "Transcribing your meal…" : "Looking at your meal…"}</p>}
    {error && <p role="alert" className="mt-3 text-sm text-warning">{error}</p>}
    {stage === "confirm" && <div className="mt-4 space-y-3 rounded-lg border border-primary p-3" aria-label="Confirm foods">
      <div className="flex items-center justify-between"><h3 className="text-xl font-bold">Check your meal</h3><Button variant="ghost" onClick={reset}>Cancel</Button></div>
      {transcript && <p className="text-sm"><span className="font-semibold">You said:</span> “{transcript}”</p>}
      {thumb && kind === "photo" && <img src={thumb} alt="Your meal photo" className="h-32 w-32 rounded object-cover" />}
      <div><Label htmlFor="scan-meal">Meal</Label><select id="scan-meal" className="mt-1 block w-full rounded-md border bg-background p-2 capitalize" value={meal} onChange={e => setMeal(e.target.value as Meal)}>{meals.map(m => <option key={m} value={m}>{m}</option>)}</select></div>
      {rows.length === 0 && <p className="text-sm text-muted-foreground">No items. Add one below or scan again.</p>}
      <ul className="divide-y">{rows.map(r => { const n = nutr(r); return <li key={r.key} className="py-3">
        <div className="flex items-start gap-2"><div className="min-w-0 flex-1">
          <p className="font-semibold capitalize">{r.name}{r.food?.brand && r.food.source === "Branded" && <span className="ml-1 text-xs font-normal normal-case text-muted-foreground">· {r.food.brand}</span>}</p>
          {r.food ? <button type="button" className="text-left text-xs text-muted-foreground underline-offset-2 hover:underline" aria-label={`Edit ${r.name}`} onClick={() => setEditing(editing === r.key ? null : r.key)}>{r.amount} {r.unit}{r.unit === "serving" && r.food.servingDescription ? ` (${r.food.servingDescription})` : ""}</button> : <p className="text-xs text-muted-foreground">{r.amount} {r.unit}</p>}
          {n ? <p className="text-sm">{r1(n.calories)} kcal · P {r1(n.protein)} · C {r1(n.carbs)} · F {r1(n.fat)}</p> : r.food && <p className="text-sm text-warning">Check amount and unit</p>}
          {r.food && <button type="button" className="text-xs font-semibold text-primary underline-offset-2 hover:underline" aria-label={`Change ${r.name}`} onClick={() => { setAdding(adding === r.key ? null : r.key); setQ(r.name); setResults([]); }}>Change</button>}
        </div><Button variant="ghost" size="icon" aria-label={`Delete ${r.name}`} onClick={() => setRows(rs => rs.filter(x => x.key !== r.key))}><Trash2 className="h-4 w-4" /></Button></div>
        {!r.food && r.clarify && <div className="mt-2 text-sm"><p>{r.clarify.prompt}</p><div className="mt-1 flex flex-wrap gap-2">{r.clarify.options.slice(0, 3).map(o => <Button key={o.label} size="sm" variant="outline" className="rounded-full" onClick={() => update(r.key, { food: o.food, name: o.name, amount: String(o.amount), unit: o.unit, clarify: null })}>{o.label}</Button>)}</div></div>}
        {!r.food && !r.clarify && <div className="mt-2 text-sm">
          <p className="text-muted-foreground">No USDA match yet.</p>
          <div className="mt-1 flex flex-wrap gap-2"><Button size="sm" variant="outline" onClick={() => { setAdding(r.key); setQ(r.name); setResults([]); }}>Search or add custom</Button>
          {r.estimate && r.candidates.length === 0 && <Button size="sm" variant="outline" onClick={() => { try { setFood(r.key, makeCustomFood({ name: `${r.name} (estimate)`, servingDescription: `${r.amount} ${r.unit}`, quantity: 1, calories: r.estimate!.calories ?? 0, protein: r.estimate!.protein ?? 0, carbs: r.estimate!.carbs ?? 0, fat: r.estimate!.fat ?? 0 }).food, 1); } catch { setError("Couldn't use that estimate."); } }}>Use AI estimate (~{r1(r.estimate.calories)} kcal)</Button>}</div>
        </div>}
        {adding === r.key && finder(r.key)}
        {r.food && editing === r.key && <div className="mt-2 grid grid-cols-2 gap-2">
          <div><Label htmlFor={`amt-${r.key}`}>Amount</Label><Input id={`amt-${r.key}`} type="number" min="0.001" step="any" value={r.amount} onChange={e => update(r.key, { amount: e.target.value })} /></div>
          <div><Label htmlFor={`unit-${r.key}`}>Unit</Label><select id={`unit-${r.key}`} className="mt-1 block w-full rounded-md border bg-background p-2" value={r.unit} onChange={e => update(r.key, { unit: e.target.value })}>{portionUnits(r.food).map(p => <option key={p.value} value={p.value}>{p.label}</option>)}</select></div>
        </div>}
      </li>; })}</ul>
      <Button variant="outline" onClick={() => { setAdding("new"); setQ(""); setResults([]); }}>Add another item</Button>
      {adding === "new" && finder("new")}
      {clarifying > 0 && <p className="text-sm text-warning">Choose a cut for {clarifying} item{clarifying === 1 ? "" : "s"}.</p>}
      {other > 0 && <p className="text-sm text-warning">Match or delete {other} item{other === 1 ? "" : "s"} before logging.</p>}
      <Button className="h-12 w-full text-lg" disabled={busy || !rows.length || unmatched > 0 || rows.some(r => !nutr(r))} onClick={logAll}>Log {rows.length} item{rows.length === 1 ? "" : "s"}</Button>
    </div>}
  </section>;
}

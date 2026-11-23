import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeftRight, Plus, X } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import type { Json } from "@/integrations/supabase/types";
import { libraryQuery } from "@/lib/library";
import type { SetTarget } from "@/lib/programs";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";

export type SwappableExercise = { id: string; name: string; exercise_id: string | null; notes: string; sets: SetTarget[] };

export function SwapExercise({ exercise, beforeOpen }: { exercise: SwappableExercise; beforeOpen?: () => Promise<void> }) {
  const [open, setOpen] = useState(false);
  return <><Button variant="ghost" size="sm" aria-label={`Swap ${exercise.name}`} onClick={async () => {
    try { await beforeOpen?.(); setOpen(true); } catch (error) { toast.error(error instanceof Error ? error.message : "Couldn't save progress"); }
  }}><ArrowLeftRight className="h-4 w-4" />Swap</Button>{open && <SwapPicker exercise={exercise} onClose={() => setOpen(false)} />}</>;
}

function SwapPicker({ exercise, onClose }: { exercise: SwappableExercise; onClose: () => void }) {
  const qc = useQueryClient();
  const library = useQuery(libraryQuery);
  const [search, setSearch] = useState("");
  const [custom, setCustom] = useState(false);
  const [name, setName] = useState("");
  const [picked, setPicked] = useState("");
  const [notes, setNotes] = useState(exercise.notes);
  const [editSets, setEditSets] = useState(false);
  const [sets, setSets] = useState(exercise.sets.map(s => ({ ...s })));
  const [busy, setBusy] = useState(false);
  const suggestions = new Set(library.data?.alternates.filter(a => a.exercise_id === exercise.exercise_id).map(a => a.alternate_id));
  const matches = (library.data?.exercises ?? []).filter(e => e.name.toLowerCase().includes(search.toLowerCase()));
  const patchSet = (index: number, field: "reps_min" | "reps_max" | "duration_sec" | "duration_max_sec", value: string) => setSets(rows => rows.map((s, i) => i === index ? { ...s, [field]: value === "" ? null : Number(value) } : s));
  async function confirm() {
    setBusy(true);
    try {
      const { error } = await supabase.rpc("swap_client_exercise", {
        p_exercise_row_id: exercise.id,
        ...(custom ? { p_custom_name: name.trim() } : { p_new_exercise_id: picked }),
        p_notes: notes,
        ...(editSets ? { p_sets: sets.map((s, i) => ({ ...s, set_number: i + 1 })) as Json } : {}),
      });
      if (error) throw error;
      await Promise.all(["training", "log", "session", "client", "coach-dashboard"].map(key => qc.invalidateQueries({ queryKey: [key] })));
      toast.success("Exercise swapped"); onClose();
    } catch (error) { toast.error(error instanceof Error ? error.message : (error as { message?: string }).message ?? "Couldn't swap exercise"); }
    finally { setBusy(false); }
  }
  return <Dialog open onOpenChange={value => !value && !busy && onClose()}><DialogContent className="max-h-[85dvh] overflow-y-auto"><DialogHeader><DialogTitle>Swap {exercise.name}</DialogTitle></DialogHeader>
    <div className="flex gap-2"><Button variant={custom ? "outline" : "secondary"} onClick={() => setCustom(false)}>Library</Button><Button variant={custom ? "secondary" : "outline"} onClick={() => setCustom(true)}><Plus />Add custom exercise</Button></div>
    {custom ? <Input aria-label="Custom exercise name" placeholder="Exercise name" value={name} onChange={e => setName(e.target.value)} /> : <>
      <Input aria-label="Search exercises" placeholder="Search exercises" value={search} onChange={e => setSearch(e.target.value)} />
      {library.isLoading && <p className="text-sm text-muted-foreground">Loading exercises…</p>}
      {library.error && <p role="alert" className="text-sm text-destructive">Couldn't load exercises.</p>}
      <div className="max-h-48 overflow-y-auto space-y-1">{[true, false].map(suggested => <div key={String(suggested)}>{suggested && matches.some(e => suggestions.has(e.id)) && <p className="text-xs font-semibold text-primary">Suggested alternates</p>}{matches.filter(e => suggestions.has(e.id) === suggested).map(e => <Button key={e.id} variant={picked === e.id ? "secondary" : "ghost"} className="h-auto w-full justify-start whitespace-normal text-left" aria-pressed={picked === e.id} onClick={() => setPicked(e.id)}>{e.name}</Button>)}</div>)}{!library.isLoading && matches.length === 0 && <p className="text-sm text-muted-foreground">No exercises found.</p>}</div>
    </>}
    <Textarea aria-label="Exercise notes" placeholder="Notes (optional)" value={notes} onChange={e => setNotes(e.target.value)} />
    <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={editSets} onChange={e => setEditSets(e.target.checked)} />Edit sets / reps / time</label>
    {editSets && <div className="space-y-3">{sets.map((s, i) => <div key={i} className="space-y-2 border-b border-border pb-3"><div className="flex items-center justify-between text-sm font-semibold">Set {i + 1}<Button size="icon" variant="ghost" aria-label={`Remove target set ${i + 1}`} onClick={() => setSets(rows => rows.filter((_, n) => n !== i))}><X /></Button></div><div className="grid grid-cols-2 gap-2">{([['reps_min','Reps min'],['reps_max','Reps max'],['duration_sec','Time seconds'],['duration_max_sec','Time max seconds']] as const).map(([field, label]) => <label key={field} className="text-xs text-muted-foreground">{label}<Input type="number" min={field.startsWith("reps") ? 1 : 0} aria-label={`Set ${i + 1} ${label}`} value={s[field] ?? ""} onChange={e => patchSet(i, field, e.target.value)} /></label>)}</div></div>)}<Button variant="outline" onClick={() => setSets(rows => [...rows, { ...(rows.at(-1) ?? exercise.sets[0] ?? { id: "", exercise_row_id: exercise.id, set_number: 1, note: "", reps_min: null, reps_max: null, duration_sec: null, duration_max_sec: null, target_weight_kg: null, rpe: null, rpe_max: null, rir: null, rir_max: null, pct_1rm: null, rest_sec: null, rest_max_sec: null, per_side: null }), set_number: rows.length + 1 }])}><Plus />Add target set</Button></div>}
    <Button disabled={busy || (custom ? !name.trim() : !picked)} onClick={() => void confirm()}>{busy ? "Swapping…" : "Confirm swap"}</Button>
  </DialogContent></Dialog>;
}
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { todayISO } from "@/lib/me";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Label } from "./ui/label";
import { Section } from "./AppShell";
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from "./ui/select";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "./ui/alert-dialog";

export function AssignWorkout({ clientId }: { clientId: string }) {
  const qc = useQueryClient();
  const [source, setSource] = useState("");
  const [date, setDate] = useState(todayISO());
  const [confirm, setConfirm] = useState(false);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState("");
  const options = useQuery({ queryKey: ["assignable-workouts"], queryFn: async () => {
    const r = await supabase.rpc("list_assignable_workouts");
    if (r.error) throw new Error(r.error.message);
    return r.data ?? [];
  } });
  const assign = useMutation({ mutationFn: async () => {
    const r = await supabase.rpc("copy_program_workout", { _source: source, _client: clientId, _date: date });
    if (r.error) throw new Error(r.error.message);
  }, onSuccess: async () => {
    toast.success("Workout assigned"); setError("");
    await Promise.all([qc.invalidateQueries({ queryKey: ["client", clientId] }), qc.invalidateQueries({ queryKey: ["coach-dashboard"] })]);
  }, onError: e => setError(e.message) });
  async function submit(e: React.FormEvent) {
    e.preventDefault(); setError(""); setChecking(true);
    try {
      const r = await supabase.from("client_workouts").select("id").eq("client_id", clientId).eq("scheduled_date", date).limit(1);
      if (r.error) throw new Error(r.error.message);
      if (r.data?.length) setConfirm(true); else assign.mutate();
    } catch(e) { setError(e instanceof Error ? e.message : "Could not check this date."); }
    finally { setChecking(false); }
  }
  return <Section title="Assign a workout for today">
    <form onSubmit={submit} className="grid gap-3 border-y py-4">
      <div><Label>Workout</Label><Select value={source} onValueChange={setSource}><SelectTrigger aria-label="Workout to assign"><SelectValue placeholder="Choose a workout" /></SelectTrigger><SelectContent>
        <SelectGroup><SelectLabel>Program days</SelectLabel>{options.data?.filter(w => !w.saved).map(w => <SelectItem key={w.id} value={w.id}>{w.program_name} · Week {w.week} · Day {w.day} · {w.title}</SelectItem>)}</SelectGroup>
        <SelectGroup><SelectLabel>Saved workouts</SelectLabel>{options.data?.filter(w => w.saved).map(w => <SelectItem key={w.id} value={w.id}>{w.title}</SelectItem>)}</SelectGroup>
      </SelectContent></Select></div>
      <div><Label htmlFor="single-workout-date">Workout date</Label><Input id="single-workout-date" type="date" required value={date} onChange={e => setDate(e.target.value)} /></div>
      {options.isLoading && <p role="status" className="text-sm text-muted-foreground">Loading workouts…</p>}
      {(error || options.error) && <p role="alert" className="text-sm text-destructive">{error || options.error?.message}</p>}
      {options.data?.length === 0 && <p className="text-sm text-muted-foreground">No workouts available.</p>}
      <Button type="submit" disabled={!source || !date || checking || assign.isPending}>{checking ? "Checking date…" : assign.isPending ? "Assigning…" : "Assign workout"}</Button>
    </form>
    <AlertDialog open={confirm} onOpenChange={setConfirm}><AlertDialogContent><AlertDialogHeader><AlertDialogTitle>Another workout on this date?</AlertDialogTitle><AlertDialogDescription>This client already has a workout on {date}. Assign an additional workout?</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel>Cancel</AlertDialogCancel><AlertDialogAction onClick={() => assign.mutate()}>Assign another workout</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog>
  </Section>;
}
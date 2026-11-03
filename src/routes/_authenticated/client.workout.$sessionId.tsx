import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { ArrowLeft, Check, MessageSquarePlus, Plus } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { AppShell, Loading, pageHead } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { cn } from "@/lib/utils";
import { useMe } from "@/lib/me";
import { displayWeight, toKg } from "@/lib/units";

export const Route = createFileRoute("/_authenticated/client/workout/$sessionId")({
  head: () => pageHead("Log workout"),
  component: LogWorkout,
});

type Cell = { weight: string; reps: string; comment: string; saved?: boolean; canonicalWeight?: number | null | undefined };
const key = (p: number, s: number) => `${p}-${s}`;

function LogWorkout() {
  const { data: me } = useMe();
  const unit = me?.unit ?? "lb";
  const { sessionId } = Route.useParams();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { data, isLoading } = useQuery({
    queryKey: ["log", sessionId],
    queryFn: async () => {
      const { data: s } = await supabase.from("workout_sessions").select("*, session_sets(*)").eq("id", sessionId).single();
      if (!s) return null;
      const { data: exs } = s.template_id
        ? await supabase.from("template_exercises").select("*").eq("template_id", s.template_id).order("position")
        : { data: [] };
      // last submitted session of same plan, for "last time" hints
      const { data: prev } = s.template_id
        ? await supabase.from("workout_sessions").select("session_sets(exercise_position, set_number, weight, reps)")
            .eq("template_id", s.template_id).eq("status", "submitted").neq("id", s.id)
            .order("session_date", { ascending: false }).limit(1).maybeSingle()
        : { data: null };
      return { session: s, exercises: exs ?? [], prev: prev?.session_sets ?? [] };
    },
  });

  const [cells, setCells] = useState<Record<string, Cell>>({});
  const [extra, setExtra] = useState<Record<number, number>>({});
  const [notes, setNotes] = useState<Record<string, boolean>>({});
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!data?.session) return;
    const c: Record<string, Cell> = {};
    const ex: Record<number, number> = {};
    for (const s of data.session.session_sets) {
      c[key(s.exercise_position, s.set_number)] = { weight: displayWeight(s.weight, unit), canonicalWeight: s.weight, reps: s.reps?.toString() ?? "", comment: s.comment, saved: true };
      ex[s.exercise_position] = Math.max(ex[s.exercise_position] ?? 0, s.set_number);
    }
    setCells(c);
    setExtra(ex);
    setComment(data.session.client_comment);
  }, [data, unit]);

  if (isLoading) return <AppShell title="Workout"><Loading /></AppShell>;
  if (!data) return <AppShell title="Workout"><p>Workout not found.</p></AppShell>;
  const { session, exercises, prev } = data;
  const locked = session.status === "submitted";

  const rowFor = (pos: number, name: string, set: number) => {
    const c = cells[key(pos, set)];
    return {
      session_id: sessionId, exercise_position: pos, exercise_name: name, set_number: set,
      weight: c?.canonicalWeight !== undefined ? c.canonicalWeight : c?.weight ? toKg(Number(c.weight.replace(",", ".")), unit) : null,
      reps: c?.reps ? parseInt(c.reps, 10) : null,
      comment: c?.comment ?? "",
    };
  };

  async function saveCell(pos: number, name: string, set: number) {
    const c = cells[key(pos, set)];
    if (!c || locked) return;
    const { error } = await supabase.from("session_sets").upsert(rowFor(pos, name, set), { onConflict: "session_id,exercise_position,set_number" });
    if (error) return void toast.error("Couldn't save set: " + error.message);
    setCells((cs) => ({ ...cs, [key(pos, set)]: { ...c, ...cs[key(pos, set)], saved: true } }));
  }

  async function saveAll() {
    const rows = exercises.flatMap((e) => {
      const n = Math.max(e.target_sets, extra[e.position] ?? 0);
      return Array.from({ length: n }, (_, i) => i + 1).filter((s) => cells[key(e.position, s)]).map((s) => rowFor(e.position, e.name, s));
    });
    if (rows.length) {
      const { error } = await supabase.from("session_sets").upsert(rows, { onConflict: "session_id,exercise_position,set_number" });
      if (error) throw error;
    }
    const { error } = await supabase.from("workout_sessions").update({ client_comment: comment }).eq("id", sessionId);
    if (error) throw error;
  }

  async function finish() {
    setBusy(true);
    try {
      await saveAll();
      const { error } = await supabase.from("workout_sessions").update({ status: "submitted" }).eq("id", sessionId);
      if (error) throw error;
      toast.success("Workout submitted to your coach 💪");
      qc.invalidateQueries();
      navigate({ to: "/client/history" });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't submit");
    } finally {
      setBusy(false);
    }
  }

  const setCell = (pos: number, set: number, patch: Partial<Cell>) =>
    setCells((cs) => ({ ...cs, [key(pos, set)]: { weight: "", reps: "", comment: "", ...cs[key(pos, set)], ...patch, ...("weight" in patch ? { canonicalWeight: undefined } : {}), saved: false } }));

  const back = (
    <Link to="/client" className="grid h-10 w-10 place-items-center rounded-full hover:bg-secondary" aria-label="Back"><ArrowLeft className="h-5 w-5" /></Link>
  );

  return (
    <AppShell title={session.name} back={back}>
      {locked && <p className="mb-4 rounded-lg bg-secondary p-3 text-sm">This workout was submitted and can no longer be edited.</p>}
      <div className="space-y-4">
        {exercises.map((e) => {
          const n = Math.max(e.target_sets, extra[e.position] ?? 0);
          return (
            <div key={e.id} className="rounded-2xl border bg-card p-4">
              <div className="flex items-baseline justify-between gap-2">
                <h2 className="text-2xl font-extrabold">{e.name}</h2>
                <span className="shrink-0 font-display text-lg font-bold text-muted-foreground">{e.target_sets} × {e.target_reps}</span>
              </div>
              {e.instructions && <p className="mt-1 text-sm text-muted-foreground">{e.instructions}</p>}
              <div className="mt-3 grid grid-cols-[2rem_1fr_1fr_2.5rem] items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                <span>Set</span><span>{unit}</span><span>Reps</span><span />
              </div>
              {Array.from({ length: n }, (_, i) => i + 1).map((set) => {
                const c = cells[key(e.position, set)];
                const p = prev.find((x) => x.exercise_position === e.position && x.set_number === set);
                const done = c?.saved && (c.weight || c.reps);
                return (
                  <div key={set} className="mt-2">
                    <div className="grid grid-cols-[2rem_1fr_1fr_2.5rem] items-center gap-2">
                      <span className={cn("grid h-8 w-8 place-items-center rounded-full font-display text-lg font-bold", done ? "bg-volt text-ink" : "bg-secondary")}>
                        {done ? <Check className="h-4 w-4" /> : set}
                      </span>
                      <Input
                        inputMode="decimal" disabled={locked} className="h-12 text-center text-lg font-semibold tabular"
                        placeholder={displayWeight(p?.weight, unit) || "–"} value={c?.weight ?? ""}
                        onChange={(ev) => setCell(e.position, set, { weight: ev.target.value })}
                        onBlur={() => saveCell(e.position, e.name, set)}
                        aria-label={`${e.name} set ${set} weight`}
                      />
                      <Input
                        inputMode="numeric" disabled={locked} className="h-12 text-center text-lg font-semibold tabular"
                        placeholder={p?.reps?.toString() ?? e.target_reps} value={c?.reps ?? ""}
                        onChange={(ev) => setCell(e.position, set, { reps: ev.target.value.replace(/\D/g, "") })}
                        onBlur={() => saveCell(e.position, e.name, set)}
                        aria-label={`${e.name} set ${set} reps`}
                      />
                      <Button size="icon" variant="ghost" disabled={locked} aria-label="Add note"
                        onClick={() => setNotes((x) => ({ ...x, [key(e.position, set)]: !x[key(e.position, set)] }))}>
                        <MessageSquarePlus className={cn(c?.comment && "text-foreground", !c?.comment && "text-muted-foreground")} />
                      </Button>
                    </div>
                    {(notes[key(e.position, set)] || c?.comment) && (
                      <Input className="ml-10 mt-1.5 w-[calc(100%-2.5rem)]" disabled={locked} placeholder="Note for this set"
                        value={c?.comment ?? ""} onChange={(ev) => setCell(e.position, set, { comment: ev.target.value })}
                        onBlur={() => saveCell(e.position, e.name, set)} />
                    )}
                  </div>
                );
              })}
              {!locked && (
                <Button variant="ghost" size="sm" className="mt-2" onClick={() => setExtra((x) => ({ ...x, [e.position]: n + 1 }))}>
                  <Plus /> Add set
                </Button>
              )}
            </div>
          );
        })}
      </div>

      <div className="mt-5 space-y-1.5">
        <label className="eyebrow">How did it go? (optional)</label>
        <Textarea rows={3} disabled={locked} value={comment} onChange={(e) => setComment(e.target.value)} placeholder="Energy, pain, anything your coach should know" />
      </div>

      {!locked && (
        <div className="mt-5 grid grid-cols-2 gap-2">
          <Button variant="outline" size="lg" disabled={busy}
            onClick={async () => { try { await saveAll(); toast.success("Progress saved"); qc.invalidateQueries({ queryKey: ["log", sessionId] }); } catch (e) { toast.error((e as Error).message); } }}>
            Save progress
          </Button>
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <Button variant="volt" size="lg" disabled={busy}>Finish workout</Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Submit this workout?</AlertDialogTitle>
                <AlertDialogDescription>Your results go to your coach and can't be edited afterwards.</AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Keep logging</AlertDialogCancel>
                <AlertDialogAction onClick={finish}>Submit</AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </div>
      )}
    </AppShell>
  );
}

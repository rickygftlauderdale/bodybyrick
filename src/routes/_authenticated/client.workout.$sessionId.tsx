import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { ArrowLeft, ArrowRight, Check, MessageSquarePlus, Plus, Minus, Timer } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { AppShell, Loading, pageHead } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { cn } from "@/lib/utils";
import { useMe } from "@/lib/me";
import { loadWorkout, loggerExercises, previousExerciseSets } from "@/lib/programs";
import { formatPrescription } from "@/lib/program-prescriptions";
import { formatTarget } from "@/lib/set-targets";
import { loggerTotals, removableExtra, savedSet, targetSummary } from "@/lib/logger-presentation";
import { ExerciseVideo } from "@/components/ExerciseVideo";
import { SwapExercise } from "@/components/SwapExercise";
import { libraryQuery } from "@/lib/library";
import { displayWeight } from "@/lib/units";
import { buildSessionSetRow, collectSessionSetRows, type SessionSetCell } from "@/lib/logger-sets";

export const Route = createFileRoute("/_authenticated/client/workout/$sessionId")({
  head: () => pageHead("Log workout"),
  component: LogWorkout,
});

type Cell = SessionSetCell;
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
      const copy = s.client_workout_id ? await loadWorkout(s.client_workout_id, true) : null;
      const exs = copy ? loggerExercises(copy) : [];
      const previous = await supabase.from("workout_sessions")
        .select("id, status, submitted_at, created_at, session_sets(exercise_name, set_number, weight, reps, client_sets(client_exercises(exercise_id)))")
        .eq("client_id", s.client_id).eq("status", "submitted").neq("id", sessionId)
        .order("submitted_at", { ascending: false, nullsFirst: false });
      if (previous.error) throw previous.error;
      return { session: s, exercises: exs, prev: previous.data, instructions: copy?.instructions ?? "" };

    },
  });

  const [cells, setCells] = useState<Record<string, Cell>>({});
  const [extra, setExtra] = useState<Record<number, number>>({});
  const [notes, setNotes] = useState<Record<string, boolean>>({});
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);
  const [page, setPage] = useState(0);
  const [timerRunning, setTimerRunning] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [confirming, setConfirming] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const { data: library } = useQuery(libraryQuery);
  useEffect(() => {
    if (!timerRunning) return;
    const interval = window.setInterval(() => setElapsed(value => value + 1), 1000);
    return () => window.clearInterval(interval);
  }, [timerRunning]);

  useEffect(() => {
    if (!data?.session) return;
    const c: Record<string, Cell> = {};
    const ex: Record<number, number> = {};
    for (const s of data.session.session_sets) {
      c[key(s.exercise_position, s.set_number)] = { weight: displayWeight(s.weight, unit), canonicalWeight: s.weight, reps: s.reps?.toString() ?? "", duration: s.duration_sec == null ? "" : formatPrescription({reps_min:null,reps_max:null,duration_sec:s.duration_sec}), comment: s.comment, saved: true };
      ex[s.exercise_position] = Math.max(ex[s.exercise_position] ?? 0, s.set_number);
    }
    setCells(c);
    setExtra(ex);
    setComment(data.session.client_comment);
  }, [data, unit]);

  if (isLoading) return <AppShell title="Workout"><Loading /></AppShell>;
  if (!data) return <AppShell title="Workout"><p>Workout not found.</p></AppShell>;
  const { session, exercises } = data;
  const locked = session.status === "submitted";

  const rowFor = (pos: number, name: string, set: number) => {
    const c = cells[key(pos, set)];
    return buildSessionSetRow(c ?? { weight: "", reps: "", comment: "" }, unit, {
      client_set_id: exercises.find(e=>e.position===pos)?.sets.find(s=>s.set_number===set)?.id ?? null,
      session_id: sessionId, exercise_position: pos, exercise_name: name, set_number: set,
    });
  };

  async function saveCell(pos: number, name: string, set: number) {
    const c = cells[key(pos, set)];
    if (!c || locked) return;
    let row; try { row=rowFor(pos,name,set); } catch(e) {toast.error(e instanceof Error?e.message:"Invalid set");return;}
    const { error } = await supabase.from("session_sets").upsert(row, { onConflict: "session_id,exercise_position,set_number" });
    if (error) return void toast.error("Couldn't save set: " + error.message);
    setCells((cs) => ({ ...cs, [key(pos, set)]: { ...c, ...cs[key(pos, set)], saved: true } }));
  }

  async function saveAll() {
    const rows = collectSessionSetRows(cells, exercises, extra, unit, sessionId);
    if (rows.length) {
      const { error } = await supabase.from("session_sets").upsert(rows, { onConflict: "session_id,exercise_position,set_number" });
      if (error) throw error;
    }
    const { error } = await supabase.from("workout_sessions").update({ client_comment: comment }).eq("id", sessionId);
    if (error) throw error;
  }

  async function finish() {
    setBusy(true);
    setSubmitError("");
    try {
      await saveAll();
      const { error } = await supabase.from("workout_sessions").update({ status: "submitted" }).eq("id", sessionId);
      if (error) throw error;
      toast.success("Workout submitted to your coach 💪");
      qc.invalidateQueries();
      setConfirming(false);
      navigate({ to: "/client/history" });
    } catch (e) {
      const message = e instanceof Error ? e.message : "Couldn't submit";
      setSubmitError(message);
      toast.error(message);
    } finally {
      setBusy(false);
    }
  }

  const setCell = (pos: number, set: number, patch: Partial<Cell>) =>
    setCells((cs) => ({ ...cs, [key(pos, set)]: { weight: "", reps: "", comment: "", ...cs[key(pos, set)], ...patch, ...("weight" in patch ? { canonicalWeight: undefined } : {}), saved: false } }));

  const back = (
    <Link to="/client" className="grid h-10 w-10 place-items-center rounded-full hover:bg-secondary" aria-label="Back"><ArrowLeft className="h-5 w-5" /></Link>
  );

  const totals = loggerTotals(cells);
  const current = exercises[Math.min(page, Math.max(0, exercises.length - 1))];
  const lastPage = page >= exercises.length - 1;
  return (
    <AppShell title={session.name} back={back}>
      {locked && <p className="mb-4 rounded-lg bg-secondary p-3 text-sm">This workout was submitted and can no longer be edited.</p>}
      <div className="mb-5 flex flex-wrap items-center justify-center gap-3" aria-label="Exercise progress">
        {exercises.map((exercise, index) => {
          const count = Math.max(exercise.target_sets, extra[exercise.position] ?? 0);
          const complete = count > 0 && Array.from({ length: count }, (_, i) => savedSet(cells[key(exercise.position, i + 1)])).every(Boolean);
          return <Button key={exercise.id} variant="ghost" size="icon" className="h-8 w-8" aria-label={`Go to exercise ${index + 1}: ${exercise.name}`} aria-pressed={index === page} onClick={() => setPage(index)}><span className={cn("block rounded-full border", index === page ? "h-4 w-4 border-primary bg-primary" : complete ? "h-2.5 w-2.5 border-success bg-success" : "h-2.5 w-2.5 border-muted-foreground")} /></Button>;
        })}
      </div>
      <div className="mb-6 grid grid-cols-2 border-y border-border py-4 text-center">
        <div><div className="text-[10px] font-semibold text-muted-foreground">TOTAL REPS</div><div className="font-display text-3xl font-bold tabular">{totals.reps}</div></div>
        <div className="border-l border-border"><div className="text-[10px] font-semibold text-muted-foreground">TOTAL VOLUME · {unit.toUpperCase()}</div><div className="font-display text-3xl font-bold tabular">{totals.volume.toLocaleString(undefined, { maximumFractionDigits: 1 })}</div></div>
      </div>
      {data.instructions && <p className="mb-5 whitespace-pre-line text-sm text-muted-foreground">{data.instructions}</p>}
      {current && (() => {
        const e = current;
        const n = Math.max(e.target_sets, extra[e.position] ?? 0);
        const previousSets = previousExerciseSets(e, data.prev, sessionId);
        const previousSession = data.prev.find(s => s.session_sets.some(set => previousSets.includes(set)));
        const media = library?.exercises.find(exercise => exercise.id === e.exercise_id);
        return <section key={e.id}>
          <div className="mb-4 flex items-start gap-3"><span className="exercise-badge mt-1">{String.fromCharCode(65 + page)}</span><div className="min-w-0 flex-1"><h2 className="text-3xl font-bold leading-tight">{e.name}</h2>{e.original_exercise_name && <p className="text-xs text-muted-foreground">Swapped from {e.original_exercise_name}</p>}<p className="mt-1 font-semibold text-primary">{targetSummary(e.sets)}</p></div>{!locked && <SwapExercise exercise={e} beforeOpen={saveAll} />}</div>
          {media && (media.video_url || media.video_path) && <div className="mb-5 overflow-hidden rounded-lg"><ExerciseVideo exercise={media} /></div>}
          {previousSets.length > 0 && <div className="mb-5 rounded-lg bg-card p-4"><div className="mb-2 text-[10px] font-bold text-muted-foreground">LAST TIME {previousSession && `· ${new Date(previousSession.submitted_at ?? previousSession.created_at).toLocaleDateString(undefined, { month: "short", day: "numeric" })}`}</div><p className="text-sm font-semibold">{previousSets.map(last => `${last.weight == null ? "–" : displayWeight(last.weight, unit)} ${unit} × ${last.reps ?? "–"}`).join(", ")}</p></div>}
          {e.notes && <p className="mb-2 whitespace-pre-line text-sm text-muted-foreground">{e.notes}</p>}
          {e.instructions && <p className="mb-4 text-sm text-muted-foreground">{e.instructions}</p>}
          <div className="mt-5 grid grid-cols-[2rem_minmax(0,1fr)_minmax(0,1fr)_2rem_1.5rem] gap-2 text-[10px] font-bold text-muted-foreground"><span>SETS</span><span>REPS</span><span>{unit.toUpperCase()}</span><span /><span /></div>
          {Array.from({ length: n }, (_, i) => i + 1).map(set => {
            const c = cells[key(e.position, set)];
            const prescription = e.sets.find(s => s.set_number === set);
            const last = previousSets.find(s => s.set_number === set);
            const done = savedSet(c);
            return <div key={set} className="mt-3">
              <div className="grid grid-cols-[2rem_minmax(0,1fr)_minmax(0,1fr)_2rem_1.5rem] items-center gap-2">
                <span className="text-center font-display text-xl font-bold">{set}</span>
                <Input inputMode="numeric" disabled={locked} className="h-12 min-w-0 rounded-lg text-center text-lg font-semibold tabular" placeholder={prescription?.duration_sec != null ? "–" : prescription ? formatPrescription(prescription) : e.target_reps} value={c?.reps ?? ""} onChange={ev => setCell(e.position, set, { reps: ev.target.value.replace(/\D/g, "") })} onBlur={() => saveCell(e.position, e.name, set)} aria-label={`${e.name} set ${set} reps`} />
                <Input inputMode="decimal" disabled={locked} className="h-12 rounded-lg text-center text-lg font-semibold tabular" placeholder={displayWeight(prescription?.target_weight_kg, unit) || "–"} value={c?.weight ?? ""} onChange={ev => setCell(e.position, set, { weight: ev.target.value })} onBlur={() => saveCell(e.position, e.name, set)} aria-label={`${e.name} set ${set} weight`} />
                <Button size="icon" variant="outline" className="set-check h-8 w-8 rounded-full p-0" data-complete={done} disabled={locked} aria-label={`Save ${e.name} set ${set}`} onClick={() => saveCell(e.position, e.name, set)}>{done && <Check className="h-4 w-4" />}</Button>
                <Button size="icon" variant="ghost" className="h-8 w-6 p-0" disabled={locked} aria-label="Add note" onClick={() => setNotes(x => ({ ...x, [key(e.position, set)]: !x[key(e.position, set)] }))}><MessageSquarePlus className={cn(c?.comment ? "text-primary" : "text-muted-foreground")} /></Button>
              </div>
              {prescription?.duration_sec != null && <div className="ml-10 mt-2 grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] items-center gap-2"><label htmlFor={`time-${e.position}-${set}`} className="text-xs font-semibold text-muted-foreground">TIME (optional)</label><Input id={`time-${e.position}-${set}`} inputMode="text" disabled={locked} className="h-10 min-w-0 text-center tabular" placeholder={formatPrescription(prescription)} value={c?.duration ?? ""} onChange={ev => setCell(e.position, set, { duration: ev.target.value })} onBlur={() => saveCell(e.position, e.name, set)} aria-label={`${e.name} set ${set} time (optional)`} /></div>}
              {last && (last.weight != null || last.reps != null) && <p className="ml-10 mt-1 text-xs text-muted-foreground">Last: {last.weight != null ? `${displayWeight(last.weight, unit)} ${unit}` : "–"} × {last.reps ?? "–"}</p>}
              {prescription && <p className="ml-10 mt-1 text-xs text-primary">{[formatTarget(prescription), prescription.note].filter(Boolean).join(" · ")}</p>}
              {(notes[key(e.position, set)] || c?.comment) && <Input className="mt-2" disabled={locked} placeholder="Note for this set" value={c?.comment ?? ""} onChange={ev => setCell(e.position, set, { comment: ev.target.value })} onBlur={() => saveCell(e.position, e.name, set)} />}
            </div>;
          })}
          {!locked && <div className="mt-5 flex justify-center gap-3"><Button variant="secondary" size="sm" className="rounded-full" disabled={!removableExtra(e.target_sets, n, cells[key(e.position, n)])} onClick={() => { setExtra(x => ({ ...x, [e.position]: n - 1 })); setCells(x => { const next = { ...x }; delete next[key(e.position, n)]; return next; }); }}><Minus /> − Set</Button><Button variant="secondary" size="sm" className="rounded-full" aria-label="Add set" onClick={() => setExtra(x => ({ ...x, [e.position]: n + 1 }))}><Plus /> + Set</Button></div>}
          <div className="mt-5"><label className="mb-2 block text-sm font-semibold" htmlFor="exercise-note">Note for set 1</label><Input id="exercise-note" disabled={locked} placeholder="Add a note" value={cells[key(e.position, 1)]?.comment ?? ""} onChange={ev => setCell(e.position, 1, { comment: ev.target.value })} onBlur={() => saveCell(e.position, e.name, 1)} /></div>
        </section>;
      })()}
      {lastPage && <div className="mt-6 space-y-2"><label className="text-sm font-semibold" htmlFor="session-comment">How did it go? (optional)</label><Textarea id="session-comment" rows={3} disabled={locked} value={comment} onChange={e => setComment(e.target.value)} placeholder="Energy, pain, anything your coach should know" /></div>}
      {!locked && <Button variant="ghost" className="mt-4 mb-6 w-full text-primary" disabled={busy} onClick={async () => { try { await saveAll(); toast.success("Progress saved"); qc.invalidateQueries({ queryKey: ["log", sessionId] }); } catch (e) { toast.error((e as Error).message); } }}>Save progress</Button>}
      <div className="logger-actions fixed inset-x-0 bottom-0 z-30 border-t bg-background px-4 pt-3"><div className="mx-auto flex max-w-3xl items-center justify-between gap-3"><Button variant="ghost" onClick={() => page > 0 ? setPage(page - 1) : navigate({ to: "/client" })}><ArrowLeft /> Back</Button><Button variant="secondary" className="rounded-full tabular" aria-label={timerRunning ? "Stop rest timer" : "Start rest timer"} aria-pressed={timerRunning} onClick={() => setTimerRunning(value => !value)}><Timer />{Math.floor(elapsed / 60).toString().padStart(2, "0")}:{(elapsed % 60).toString().padStart(2, "0")}</Button>{lastPage ? <Button className="rounded-full" disabled={locked || busy} onClick={() => setConfirming(true)}>Finish</Button> : <Button className="rounded-full" onClick={() => setPage(page + 1)}>Next <ArrowRight /></Button>}</div></div>
      <AlertDialog open={confirming} onOpenChange={setConfirming}><AlertDialogContent><AlertDialogHeader><AlertDialogTitle>Submit this workout?</AlertDialogTitle><AlertDialogDescription>Your results go to your coach and can't be edited afterwards.</AlertDialogDescription></AlertDialogHeader>{submitError && <p role="alert" className="text-sm font-semibold text-destructive">{submitError}</p>}<AlertDialogFooter><AlertDialogCancel disabled={busy}>Keep logging</AlertDialogCancel><AlertDialogAction disabled={locked || busy} onClick={event => { event.preventDefault(); void finish(); }}>Submit</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog>
    </AppShell>
  );
}

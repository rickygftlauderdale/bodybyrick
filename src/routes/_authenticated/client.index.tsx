import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { CalendarDays, ChevronDown, MessageSquare, MoreHorizontal, Play, Info, Plus, Utensils } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { AppShell, Empty, Loading, pageHead } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Textarea } from "@/components/ui/textarea";
import { fmtDate, todayISO, useMe } from "@/lib/me";
import { formatTarget } from "@/lib/set-targets";
import { dateFromIso, dotCount, exerciseLabel, isoFromDate, weekOf } from "@/lib/training";
import { cn } from "@/lib/utils";
import { SwapExercise } from "@/components/SwapExercise";
import { TutorialWelcome } from "@/components/Tutorial";

export const Route = createFileRoute("/_authenticated/client/")({
  head: () => pageHead("Training", "Your scheduled Body By Rick training sessions."),
  component: Training,
});

const DAY = ["M", "T", "W", "T", "F", "S", "S"];

function Training() {
  const { data: me } = useMe();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [selected, setSelected] = useState(todayISO());
  const [moving, setMoving] = useState<Workout | null>(null);
  const [commenting, setCommenting] = useState<Workout | null>(null);
  const { data, isLoading } = useQuery({
    queryKey: ["training", me?.id],
    enabled: !!me,
    queryFn: async () => {
      if (!me) throw new Error("Sign in to see workouts.");
      const [w, s] = await Promise.all([
        supabase.from("client_workouts").select("id, scheduled_date, original_date, status, title, instructions, week, day, program_name, cover_url, client_blocks(id, position, section_type, kind, client_exercises(id, position, name, exercise_id, notes, original_exercise_name, client_sets(*)))").eq("client_id", me.id).order("scheduled_date"),
        supabase.from("workout_sessions").select("id, status, client_comment, client_workout_id").eq("client_id", me.id).not("client_workout_id", "is", null),
      ]);
      if (w.error) throw w.error; if (s.error) throw s.error;
      return { workouts: w.data ?? [], sessions: s.data ?? [] };
    },
  });
  type Workout = NonNullable<typeof data>["workouts"][number];
  const refresh = () => qc.invalidateQueries({ queryKey: ["training"] });
  const session = (w: Workout) => data?.sessions.find((s) => s.client_workout_id === w.id);
  const week = weekOf(selected);
  const onDay = (d: string) => data?.workouts.filter((w) => w.scheduled_date === d) ?? [];

  async function update(w: Workout, patch: { scheduled_date?: string; status?: string }, msg: string) {
    const { error } = await supabase.from("client_workouts").update(patch).eq("id", w.id);
    if (error) return void toast.error(error.message);
    toast.success(msg); await refresh();
  }

  async function ensureSession(w: Workout) {
    const existing = session(w);
    if (existing) return existing.id;
    const { data: s, error } = await supabase.from("workout_sessions")
      .insert({ client_workout_id: w.id, name: w.title || `Week ${w.week} Day ${w.day}`, session_date: todayISO() }).select("id").single();
    if (!error) return s.id;
    if (error.code === "23505") {
      const again = await supabase.from("workout_sessions").select("id").eq("client_workout_id", w.id).maybeSingle();
      if (again.data) return again.data.id;
    }
    toast.error(error.message); return null;
  }

  async function start(w: Workout) {
    const id = await ensureSession(w);
    if (id) navigate({ to: "/client/workout/$sessionId", params: { sessionId: id } });
  }

  const header = (
    <div className="mb-4 flex items-center gap-2">
      <Popover>
        <PopoverTrigger asChild>
          <Button variant="ghost" className="px-2 font-display text-2xl font-bold" aria-label="Pick a month">{dateFromIso(selected).toLocaleDateString("en-US", { month: "short" }).toUpperCase()} '{selected.slice(2,4)} <ChevronDown /></Button>
        </PopoverTrigger>
        <PopoverContent className="w-auto p-0" align="start">
          <Calendar mode="single" selected={dateFromIso(selected)} defaultMonth={dateFromIso(selected)} onSelect={(d) => d && setSelected(isoFromDate(d))} className="p-3 pointer-events-auto" />
        </PopoverContent>
      </Popover>
      <Button variant="ghost" size="sm" className="ml-auto text-muted-foreground" onClick={() => setSelected(todayISO())}>Today</Button>
    </div>
  );

  return (
    <AppShell title="Training">
      <TutorialWelcome role={me?.role} />
      {header}
      <Link to="/client/diary" className="mb-5 flex items-center gap-3 rounded-lg border border-primary/40 bg-card p-4 hover:bg-secondary"><Utensils className="h-6 w-6 text-primary" /><span className="flex-1"><span className="block text-lg font-bold">Food diary</span><span className="block text-sm text-muted-foreground">Log a meal by photo, voice or search</span></span></Link>
      <div className="mb-5 grid grid-cols-7 gap-1 text-center">
        {week.map((d, i) => {
          const items = onDay(d);
          return (
            <Button variant="ghost" key={d} onClick={() => setSelected(d)} aria-label={fmtDate(d)} aria-pressed={d === selected}
              className={cn("h-auto flex flex-col items-center gap-1 rounded-none px-0 py-2")}>
              <span className="text-[11px] font-semibold text-muted-foreground">{DAY[i]}</span>
              <span className={cn("font-display text-xl font-bold", d === todayISO() && "text-primary", d === selected && "border-b-2 border-primary")}>{Number(d.slice(8))}</span>
              <span className="flex h-1.5 gap-1">
                {items.slice(0, dotCount(items.length)).map((w) => <span key={w.id} className={cn("h-1.5 w-1.5 rounded-full", w.status === "skipped" ? "bg-muted-foreground/40" : "bg-volt")} />)}
              </span>
            </Button>
          );
        })}
      </div>
      {isLoading ? <Loading /> : onDay(selected).length === 0 ? <Empty>No session on {fmtDate(selected)}.</Empty> : (
        <div className="space-y-4">
          {onDay(selected).map((w) => {
            const s = session(w);
            const skipped = w.status === "skipped", done = w.status === "submitted" || s?.status === "submitted";
            const blocks = [...w.client_blocks].sort((a, b) => a.position - b.position);
            return (
              <article key={w.id} className={cn("rounded-lg bg-card p-4", skipped && "opacity-60")}>
                <div className="flex items-start gap-3">
                  {w.cover_url ? <img src={w.cover_url} alt="" className="h-12 w-12 rounded-lg object-cover" /> :
                    <div className="grid h-12 w-12 place-items-center rounded-lg bg-ink font-display text-lg font-bold text-volt">{(w.program_name || "B").slice(0, 1)}</div>}
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-xs font-semibold uppercase tracking-wider text-muted-foreground">{w.program_name || "Program"}</div>
                    <h2 className="text-2xl font-bold leading-tight">{w.title || `Week ${w.week} Day ${w.day}`}</h2>
                    {w.original_date && w.original_date !== w.scheduled_date && <div className="text-xs text-muted-foreground">Moved from {w.original_date}</div>}
                    {skipped && <Badge variant="secondary" className="mt-1">Skipped</Badge>}
                    {done && <Badge className="mt-1">Submitted</Badge>}
                  </div>
                  {!done && (
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild><Button size="icon" variant="ghost" aria-label="Session options"><MoreHorizontal /></Button></DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem onSelect={() => setMoving(w)}><CalendarDays /> Move to another day</DropdownMenuItem>
                        <DropdownMenuItem onSelect={() => update(w, { status: skipped ? "assigned" : "skipped" }, skipped ? "Workout restored" : "Workout skipped")}>{skipped ? "Unskip" : "Skip"}</DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  )}
                </div>
                {done && s ? <Button asChild size="lg" variant="outline" className="mt-4 w-full rounded-full"><Link to="/client/history/$sessionId" params={{ sessionId: s.id }}>View session</Link></Button>
                  : !skipped && <Button variant="volt" size="lg" className="mt-4 w-full rounded-full" onClick={() => start(w)}><Play /> {s ? "Continue session" : "Start session"}</Button>}
                {!done && !skipped && <Button variant="link" className="mt-2 flex w-full items-center justify-center gap-1.5 text-sm font-semibold text-primary" onClick={() => setCommenting(w)}><MessageSquare className="h-4 w-4" /> {s?.client_comment ? "Edit comment" : "Comment on Session"}</Button>}
                {s?.client_comment && <p className="mt-1 text-sm text-muted-foreground">“{s.client_comment}”</p>}
                {w.instructions && <div className="mt-5"><div className="mb-2 flex items-center gap-2 font-bold"><Info className="h-4 w-4 text-primary" />Coach Instructions</div><p className="whitespace-pre-line text-sm text-muted-foreground">{w.instructions}</p></div>}
                <div className="mt-4 space-y-3">
                  {blocks.map((b, i) => (
                    <div key={b.id} className="training-block">
                      
                      {[...b.client_exercises].sort((x, y) => x.position - y.position).map((e, j) => {
                        const sets = [...e.client_sets].sort((x, y) => x.set_number - y.set_number);
                        const targets = sets.map(set => formatTarget(set, { repsWord: false, rest: false }));
                        const targetText = targets.every(t => t === targets[0]) ? `${sets.length} x ${targets[0] || "–"}` : targets.join(", ");
                        return (
                          <div key={e.id} className="flex items-start gap-3 border-b border-border py-4 last:border-0">
                            <span className="exercise-badge mt-1">{exerciseLabel(i, b.kind, j)}</span>
                            <div className="min-w-0 flex-1"><div className="mb-1 text-[10px] font-semibold uppercase text-muted-foreground">{b.section_type}</div><div className="font-bold">{e.name}</div>{e.original_exercise_name && <p className="text-xs text-muted-foreground">Swapped from {e.original_exercise_name}</p>}<div className="mt-1 text-sm font-semibold text-primary">{targetText}</div></div>
                            {!done && !skipped && <SwapExercise exercise={{ ...e, sets }} />}
                          </div>
                        );
                      })}
                    </div>
                  ))}
                </div>
              </article>
            );
          })}
        </div>
      )}
      {onDay(selected).find(w => w.status !== "submitted") && <Button size="icon" className="fixed bottom-[calc(5rem+env(safe-area-inset-bottom))] right-5 z-30 h-12 w-12 rounded-full" aria-label="Comment on Session" onClick={() => setCommenting(onDay(selected).find(w => w.status !== "submitted") ?? null)}><Plus className="h-6 w-6" /></Button>}
      <MoveDialog workout={moving} onClose={() => setMoving(null)} onMove={async (d) => { if (moving) await update(moving, { scheduled_date: d }, `Moved to ${fmtDate(d)}`); setSelected(d); setMoving(null); }} />
      <CommentDialog key={commenting?.id ?? "none"} initial={commenting ? session(commenting)?.client_comment ?? "" : ""} open={!!commenting} onClose={() => setCommenting(null)}
        onSave={async (text) => {
          if (!commenting) return;
          const id = await ensureSession(commenting); if (!id) return;
          const { error } = await supabase.from("workout_sessions").update({ client_comment: text }).eq("id", id);
          if (error) return void toast.error(error.message);
          toast.success("Comment saved"); setCommenting(null); await refresh();
        }} />
    </AppShell>
  );
}

function MoveDialog({ workout, onClose, onMove }: { workout: { scheduled_date: string } | null; onClose: () => void; onMove: (d: string) => void }) {
  return (
    <Dialog open={!!workout} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="w-auto">
        <DialogHeader><DialogTitle>Move to another day</DialogTitle></DialogHeader>
        {workout && <Calendar mode="single" selected={dateFromIso(workout.scheduled_date)} defaultMonth={dateFromIso(workout.scheduled_date)} onSelect={(d) => d && onMove(isoFromDate(d))} className="p-3 pointer-events-auto" />}
      </DialogContent>
    </Dialog>
  );
}

function CommentDialog({ open, initial, onClose, onSave }: { open: boolean; initial: string; onClose: () => void; onSave: (t: string) => void }) {
  const [text, setText] = useState(initial);
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader><DialogTitle>Comment on session</DialogTitle></DialogHeader>
        <Textarea rows={4} value={text} onChange={(e) => setText(e.target.value)} placeholder="Anything Coach Rick should know about this session" />
        <p className="text-xs text-muted-foreground">Saving a comment opens this session so your coach can see it.</p>
        <DialogFooter><Button onClick={() => onSave(text)}>Save comment</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

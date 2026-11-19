import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { removeClient } from "@/lib/coach.functions";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { ArrowLeft, ChevronRight, Trash2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { AppShell, Empty, Loading, Section, pageHead } from "@/components/AppShell";
import { CheckinCard } from "@/components/CheckinCard";
import { CoachBilling } from "@/components/CoachBilling";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { checkinDue, fmtDate, todayISO, useMe } from "@/lib/me";
import { displayVolume } from "@/lib/units";
import { AssignWorkout } from "@/components/AssignWorkout";
import { CoachNutritionSnapshot } from "@/components/CoachNutritionSnapshot";
import { workoutDayLabel } from "@/lib/coach-dashboard";
import { RICK_ID, selfClientName } from "@/lib/self-training";

export const Route = createFileRoute("/_authenticated/coach/clients/$clientId")({
  head: () => pageHead("Client"),
  component: ClientDetail,
});

function ClientDetail() {
  const { data: me } = useMe();
  const { clientId } = Route.useParams();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { data, isLoading } = useQuery({
    queryKey: ["client", clientId],
    queryFn: async () => {
      const [p, link, a, s, c, t] = await Promise.all([
        supabase.from("profiles").select("full_name, email").eq("id", clientId).single(),
        supabase.from("coach_clients").select("checkin_interval_weeks").eq("client_id", clientId).single(),
        supabase.from("client_workouts").select("id, scheduled_date, status, instructions, title, program_name, week, day").eq("client_id", clientId).eq("status", "assigned").order("scheduled_date"),
        supabase.from("workout_sessions").select("id, name, session_date, status, coach_feedback, session_sets(weight, reps)").eq("client_id", clientId).order("session_date", { ascending: false }),
        supabase.from("checkins").select("*").eq("client_id", clientId).order("created_at", { ascending: false }),
        supabase.from("programs").select("id, name").is("archived_at", null).eq("assistant_library", false).order("name"),
      ]);
      return { profile: p.data, interval: link.data?.checkin_interval_weeks ?? 1, assignments: a.data ?? [], sessions: s.data ?? [], checkins: c.data ?? [], templates: t.data ?? [] };
    },
  });
  const [tpl, setTpl] = useState("");
  const [date, setDate] = useState(todayISO());

  const refresh = () => qc.invalidateQueries({ queryKey: ["client", clientId] });

  const back = (
    <Link to="/coach" className="grid h-10 w-10 place-items-center rounded-full hover:bg-secondary" aria-label="Back"><ArrowLeft className="h-5 w-5" /></Link>
  );
  if (isLoading || !data) return <AppShell title="Client" back={back}><Loading /></AppShell>;
  const due = checkinDue(data.checkins[0]?.created_at ?? null, data.interval);

  async function assign(e: React.FormEvent) {
    e.preventDefault();
    if (!tpl) return void toast.error("Pick a program");
    const { error } = await supabase.rpc("assign_program", { _client: clientId, _program: tpl, _start_date: date });
    if (error) return void toast.error(error.message);
    toast.success("Program assigned");

    refresh();
    qc.invalidateQueries({ queryKey: ["coach-dashboard"] });
  }

  return (
    <AppShell title={selfClientName(clientId, data.profile?.full_name || "Client")} back={back}>
      <div className="mb-6 flex flex-wrap items-center gap-2 text-sm">
        <span className="text-muted-foreground">{data.profile?.email}</span>
        <div className="ml-auto flex items-center gap-2">
          <span className="text-muted-foreground">Check-in</span>
          <Select
            value={String(data.interval)}
            onValueChange={async (v) => {
              await supabase.from("coach_clients").update({ checkin_interval_weeks: Number(v) }).eq("client_id", clientId);
              refresh();
            }}
          >
            <SelectTrigger className="h-9 w-32"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="1">Weekly</SelectItem>
              <SelectItem value="2">Every 2 weeks</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      <AssignWorkout clientId={clientId} />
      <Section title="Assign a program">
        <p className="mb-3 text-sm text-muted-foreground">Entire program starting on the selected date.</p>
        <form onSubmit={assign} className="grid gap-2 rounded-xl border bg-card p-3 sm:grid-cols-[1fr_auto]">
          <Select value={tpl} onValueChange={setTpl}>
            <SelectTrigger><SelectValue placeholder="Choose program" /></SelectTrigger>
            <SelectContent>{data.templates.map((t) => <SelectItem key={t.id} value={t.id}>{t.name}</SelectItem>)}</SelectContent>
          </Select>
          <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />

          <Button type="submit" className="sm:col-span-2">Assign entire program</Button>
        </form>
        {data.assignments.length > 0 && (
          <ul className="mt-3 divide-y rounded-xl border bg-card">
            {data.assignments.map((a) => (
              <li key={a.id} className="flex items-center gap-2 p-3 text-sm">
                <Link to="/coach/workouts/$workoutId" params={{workoutId:a.id}} className="flex-1"><span className="font-semibold">{a.title || `Week ${a.week} Day ${a.day}`}</span> · {fmtDate(a.scheduled_date)}<span className="block text-xs text-muted-foreground">{a.program_name} · Edit client copy</span></Link>
                {workoutDayLabel(a.scheduled_date, todayISO()) && <Badge variant={a.scheduled_date < todayISO() ? "destructive" : "secondary"}>{workoutDayLabel(a.scheduled_date, todayISO())}</Badge>}
                <Button size="icon" variant="ghost" aria-label="Remove assignment"
                  onClick={async () => { await supabase.from("client_workouts").delete().eq("id", a.id); refresh(); }}><Trash2 /></Button>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <CoachNutritionSnapshot clientId={clientId} />
      <Button asChild variant="outline" className="mb-5"><Link to="/coach/diary/$clientId" params={{ clientId }}>Food diary & history</Link></Button>

      <div className="grid gap-6 md:grid-cols-2">
        <Section title="Workout history" className="mb-0">
          {data.sessions.length === 0 ? <Empty>No sessions yet.</Empty> : (
            <ul className="divide-y overflow-hidden rounded-xl border bg-card">
              {data.sessions.map((s) => {
                const vol = s.session_sets.reduce((t, x) => t + (Number(x.weight) || 0) * (x.reps || 0), 0);
                return (
                  <li key={s.id}>
                    <Link to="/coach/sessions/$sessionId" params={{ sessionId: s.id }} className="flex items-center gap-2 p-3">
                      <div className="flex-1">
                        <div className="font-semibold">{s.name}</div>
                        <div className="text-xs text-muted-foreground">{fmtDate(s.session_date)} · {displayVolume(vol, me?.unit ?? "lb")} {me?.unit ?? "lb"} volume</div>
                      </div>
                      {s.status === "in_progress" ? <Badge variant="outline">In progress</Badge> : !s.coach_feedback ? <Badge>Review</Badge> : null}
                      <ChevronRight className="h-4 w-4 text-muted-foreground" />
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </Section>
        <Section title="Nutrition check-ins" className="mb-0"
          action={due.due ? <Badge variant="outline">Due now</Badge> : <span className="text-xs text-muted-foreground">Next {fmtDate(due.dueDate.toISOString())}</span>}>
          {data.checkins.length === 0 ? <Empty>No check-ins yet.</Empty> : (
            <div className="space-y-3">{data.checkins.map((c) => <CheckinCard key={c.id} checkin={c} coachMode />)}</div>
          )}
        </Section>
      </div>

      {clientId !== RICK_ID && <div className="mt-7"><CoachBilling clientId={clientId} /></div>}

      {clientId !== RICK_ID && <div className="mt-10 border-t pt-6">
        <RemoveClientDialog
          clientId={clientId}
          name={data.profile?.full_name || "this client"}
          onDone={() => {
            qc.invalidateQueries({ queryKey: ["coach-dashboard"] });
            navigate({ to: "/coach" });
          }}
        />
      </div>}
    </AppShell>
  );
}

function RemoveClientDialog({ clientId, name, onDone }: { clientId: string; name: string; onDone: () => void }) {
  const remove = useServerFn(removeClient);
  const [busy, setBusy] = useState(false);
  const first = name.split(" ")[0];
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button variant="outline" className="w-full text-muted-foreground">
          Remove {first} from my clients
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Remove {first}?</AlertDialogTitle>
          <AlertDialogDescription>
            Paid plans and trials end at their current period end, with app access until then. Without an active paid period, removal is immediate. Pending session offers are withdrawn.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              try {
                const result = await remove({ data: { clientId } });
                if ("error" in result) throw new Error(result.error);
                toast.success(result.endsAt ? `${first} leaving on ${fmtDate(result.endsAt)}` : `${first} removed`);
                onDone();
              } catch (e) {
                toast.error(e instanceof Error ? e.message : "Could not remove them.");
                setBusy(false);
              }
            }}
          >
            {busy ? "Removing…" : "Yes, remove"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

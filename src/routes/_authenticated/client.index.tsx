import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { Play } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { AppShell, Empty, Loading, Section, pageHead } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { fmtDate, todayISO, useMe } from "@/lib/me";

export const Route = createFileRoute("/_authenticated/client/")({
  head: () => pageHead("Today's workout"),
  component: ClientHome,
});

function ClientHome() {
  const { data: me } = useMe();
  const navigate = useNavigate();
  const { data, isLoading } = useQuery({
    queryKey: ["client-home", me?.id],
    enabled: !!me,
    queryFn: async () => {
      if (!me) throw new Error("Sign in to see workouts.");
      const [a, s] = await Promise.all([
        supabase.from("client_workouts").select("id, scheduled_date, instructions, title, week, day, client_blocks(client_exercises(count))").eq("client_id", me.id).eq("status", "assigned").order("scheduled_date"),
        supabase.from("workout_sessions").select("id, client_workout_id").eq("client_id", me.id).eq("status", "in_progress"),
      ]);
      if (a.error) throw a.error; if (s.error) throw s.error;
      return { assignments: a.data ?? [], open: s.data ?? [] };
    },
  });

  async function start(a: { id: string; scheduled_date: string; title: string; week: number; day: number }) {
    const existing = data?.open.find((s) => s.client_workout_id === a.id);
    if (existing) return navigate({ to: "/client/workout/$sessionId", params: { sessionId: existing.id } });
    const { data: s, error } = await supabase
      .from("workout_sessions")
      .insert({ client_workout_id: a.id, name: a.title || `Week ${a.week} Day ${a.day}`, session_date: todayISO() })
      .select("id")
      .single();
    if (error) {
      if(error.code==="23505"){
        const existing=await supabase.from("workout_sessions").select("id").eq("client_workout_id",a.id).maybeSingle();
        if(existing.data){navigate({to:"/client/workout/$sessionId",params:{sessionId:existing.data.id}});return;}
      }
      toast.error(error.message);return;
    }
    navigate({ to: "/client/workout/$sessionId", params: { sessionId: s.id } });
  }

  const today = todayISO();
  const now = data?.assignments.filter((a) => a.scheduled_date <= today) ?? [];
  const later = data?.assignments.filter((a) => a.scheduled_date > today) ?? [];

  return (
    <AppShell title={`Hi ${me?.name?.split(" ")[0] ?? ""}`}>
      {isLoading ? <Loading /> : (
        <>
          <Section title="Ready to train">
            {now.length === 0 ? <Empty>No workout due today. Rest up!</Empty> : (
              <div className="space-y-3">
                {now.map((a) => {
                  const inProgress = data?.open.some((s) => s.client_workout_id === a.id);
                  return (
                    <div key={a.id} className="rounded-2xl bg-ink p-5 text-ink-foreground">
                      <div className="flex items-center gap-2">
                        <span className="eyebrow !text-ink-foreground/60">{fmtDate(a.scheduled_date)}</span>
                        {a.scheduled_date < today && <Badge variant="destructive">Overdue</Badge>}
                      </div>
                      <div className="mt-1 font-display text-3xl font-extrabold uppercase">{a.title || `Week ${a.week} Day ${a.day}`}</div>
                      <div className="text-sm opacity-70">{a.client_blocks.reduce((n,b)=>n+(b.client_exercises[0]?.count??0),0)} exercises</div>
                      {a.instructions && <p className="mt-3 rounded-lg bg-ink-foreground/10 p-3 text-sm">“{a.instructions}”</p>}
                      <Button variant="volt" size="lg" className="mt-4 w-full" onClick={() => start(a)}>
                        <Play /> {inProgress ? "Continue workout" : "Start workout"}
                      </Button>
                    </div>
                  );
                })}
              </div>
            )}
          </Section>
          <Section title="Coming up">
            {later.length === 0 ? <Empty>Nothing scheduled yet.</Empty> : (
              <ul className="divide-y rounded-xl border bg-card">
                {later.map((a) => (
                  <li key={a.id} className="flex justify-between p-3 text-sm">
                    <span className="font-semibold">{a.title || `Week ${a.week} Day ${a.day}`}</span>
                    <span className="text-muted-foreground">{fmtDate(a.scheduled_date)}</span>
                  </li>
                ))}
              </ul>
            )}
          </Section>
        </>
      )}
    </AppShell>
  );
}

import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ChevronRight } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { AppShell, Empty, Loading, pageHead } from "@/components/AppShell";
import { Badge } from "@/components/ui/badge";
import { fmtDate, useMe } from "@/lib/me";
import { displayVolume } from "@/lib/units";

export const Route = createFileRoute("/_authenticated/client/history/")({
  head: () => pageHead("Workout history"),
  component: History,
});

function History() {
  const { data: me } = useMe();
  const { data, isLoading } = useQuery({
    queryKey: ["history", me?.id],
    enabled: !!me,
    queryFn: async () => {
      if (!me) return [];
      return (await supabase.from("workout_sessions").select("id, name, session_date, status, coach_feedback, session_sets(weight, reps)")
        .eq("client_id", me.id).eq("status", "submitted").order("session_date", { ascending: false })).data ?? [];
    },
  });

  return (
    <AppShell title="History">
      {isLoading ? <Loading /> : !data?.length ? <Empty>Finished workouts show up here.</Empty> : (
        <ul className="divide-y overflow-hidden rounded-xl border bg-card">
          {data.map((s) => {
            const vol = s.session_sets.reduce((t, x) => t + (Number(x.weight) || 0) * (x.reps || 0), 0);
            return (
              <li key={s.id}>
                <Link to="/client/history/$sessionId" params={{ sessionId: s.id }} className="flex items-center gap-2 p-3">
                  <div className="flex-1">
                    <div className="font-semibold">{s.name}</div>
                    <div className="text-xs text-muted-foreground">{fmtDate(s.session_date)} · {displayVolume(vol, me?.unit ?? "lb")} {me?.unit ?? "lb"} volume</div>
                  </div>
                  {s.coach_feedback && <Badge>Feedback</Badge>}
                  <ChevronRight className="h-4 w-4 text-muted-foreground" />
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </AppShell>
  );
}

import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { AppShell, Loading, pageHead } from "@/components/AppShell";
import { SessionView } from "@/components/SessionView";
import { fmtDate } from "@/lib/me";

export const Route = createFileRoute("/_authenticated/client/history/$sessionId")({
  head: () => pageHead("Workout results"),
  component: PastSession,
});

function PastSession() {
  const { sessionId } = Route.useParams();
  const { data, isLoading } = useQuery({
    queryKey: ["session", sessionId],
    queryFn: async () => (await supabase.from("workout_sessions").select("*, session_sets(*)").eq("id", sessionId).single()).data,
  });
  const back = (
    <Link to="/client/history" className="grid h-10 w-10 place-items-center rounded-full hover:bg-secondary" aria-label="Back"><ArrowLeft className="h-5 w-5" /></Link>
  );
  if (isLoading || !data) return <AppShell title="Workout" back={back}><Loading /></AppShell>;
  return (
    <AppShell title={data.name} back={back}>
      <div className="eyebrow mb-3">{fmtDate(data.session_date)}</div>
      {data.coach_feedback ? (
        <div className="mb-4 rounded-xl bg-ink p-4 text-ink-foreground">
          <div className="eyebrow mb-1 !text-volt">Coach feedback</div>
          <p className="text-sm">{data.coach_feedback}</p>
        </div>
      ) : (
        <p className="mb-4 text-sm text-muted-foreground">Your coach hasn't left feedback yet.</p>
      )}
      <SessionView sets={data.session_sets} comment={data.client_comment} clientWorkoutId={data.client_workout_id} />
    </AppShell>
  );
}

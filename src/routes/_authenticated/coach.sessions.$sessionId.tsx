import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { AppShell, Loading, pageHead } from "@/components/AppShell";
import { SessionView } from "@/components/SessionView";
import { ReplyBox } from "@/components/ReplyBox";
import { fmtDate } from "@/lib/me";

export const Route = createFileRoute("/_authenticated/coach/sessions/$sessionId")({
  head: () => pageHead("Session results"),
  component: CoachSession,
});

function CoachSession() {
  const { sessionId } = Route.useParams();
  const qc = useQueryClient();
  const { data, isLoading } = useQuery({
    queryKey: ["session", sessionId],
    queryFn: async () => {
      const { data: s } = await supabase.from("workout_sessions").select("*, session_sets(*)").eq("id", sessionId).single();
      const { data: p } = s ? await supabase.from("profiles").select("full_name").eq("id", s.client_id).maybeSingle() : { data: null };
      return s ? { ...s, clientName: p?.full_name ?? "Client" } : null;
    },
  });
  const back = data ? (
    <Link to="/coach/clients/$clientId" params={{ clientId: data.client_id }} className="grid h-10 w-10 place-items-center rounded-full hover:bg-secondary" aria-label="Back">
      <ArrowLeft className="h-5 w-5" />
    </Link>
  ) : null;

  if (isLoading || !data) return <AppShell title="Session"><Loading /></AppShell>;

  return (
    <AppShell title={data.name} back={back}>
      <div className="eyebrow mb-3">
        {data.clientName} · {fmtDate(data.session_date)} · {data.status === "submitted" ? `submitted ${fmtDate(data.submitted_at)}` : "in progress"}
      </div>
      <SessionView sets={data.session_sets} comment={data.client_comment} clientWorkoutId={data.client_workout_id} />
      <p className="mt-3 text-xs text-muted-foreground">Results are client-reported.</p>
      {data.status === "submitted" && (
        <div className="mt-6">
          <h2 className="mb-2 text-xl font-bold">Your feedback</h2>
          <ReplyBox
            kind="session"
            id={data.id}
            initial={data.coach_feedback}
            onSave={async (text) => {
              const { error } = await supabase.from("workout_sessions").update({ coach_feedback: text }).eq("id", data.id);
              if (error) throw error;
              qc.invalidateQueries({ queryKey: ["session", sessionId] });
              qc.invalidateQueries({ queryKey: ["coach-dashboard"] });
            }}
          />
        </div>
      )}
    </AppShell>
  );
}

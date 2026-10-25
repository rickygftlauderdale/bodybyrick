import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { Tables } from "@/integrations/supabase/types";
import { supabase } from "@/integrations/supabase/client";
import { fmtDate } from "@/lib/me";
import { ReplyBox } from "./ReplyBox";

export function CheckinCard({ checkin, coachMode }: { checkin: Tables<"checkins">; coachMode?: boolean }) {
  const qc = useQueryClient();
  const { data: urls = [] } = useQuery({
    queryKey: ["checkin-photos", checkin.id],
    enabled: checkin.photo_paths.length > 0,
    staleTime: 30 * 60_000,
    queryFn: async () => {
      const { data } = await supabase.storage.from("checkin-photos").createSignedUrls(checkin.photo_paths, 3600);
      return (data ?? []).map((d) => d.signedUrl).filter(Boolean) as string[];
    },
  });

  return (
    <div className="rounded-xl border bg-card p-4">
      <div className="eyebrow">Check-in · {fmtDate(checkin.created_at)}</div>
      <p className="mt-1.5 whitespace-pre-wrap text-sm">{checkin.summary}</p>
      {urls.length > 0 && (
        <div className="mt-3 flex gap-2 overflow-x-auto">
          {urls.map((u) => (
            <a key={u} href={u} target="_blank" rel="noreferrer" className="shrink-0">
              <img src={u} alt="MyFitnessPal screenshot" className="h-28 w-20 rounded-md border object-cover" />
            </a>
          ))}
        </div>
      )}
      {coachMode ? (
        <div className="mt-3">
          <ReplyBox
            kind="checkin"
            id={checkin.id}
            initial={checkin.coach_reply}
            label="Reply"
            onSave={async (text) => {
              const { error } = await supabase.from("checkins").update({ coach_reply: text }).eq("id", checkin.id);
              if (error) throw error;
              qc.invalidateQueries({ queryKey: ["client", checkin.client_id] });
            }}
          />
        </div>
      ) : checkin.coach_reply ? (
        <div className="mt-3 rounded-lg bg-ink p-3 text-sm text-ink-foreground">
          <div className="eyebrow mb-1 !text-volt">Coach reply</div>
          {checkin.coach_reply}
        </div>
      ) : (
        <p className="mt-3 text-xs text-muted-foreground">Waiting for your coach's reply.</p>
      )}
    </div>
  );
}

import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { ImagePlus, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { AppShell, Empty, Loading, Section, pageHead } from "@/components/AppShell";
import { CheckinCard } from "@/components/CheckinCard";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { checkinDue, fmtDate, useMe } from "@/lib/me";

export const Route = createFileRoute("/_authenticated/client/checkins")({
  head: () => pageHead("Nutrition check-in"),
  component: Checkins,
});

function Checkins() {
  const { data: me } = useMe();
  const qc = useQueryClient();
  const { data, isLoading } = useQuery({
    queryKey: ["my-checkins", me?.id],
    enabled: !!me,
    queryFn: async () => {
      const [c, l] = await Promise.all([
        supabase.from("checkins").select("*").eq("client_id", me!.id).order("created_at", { ascending: false }),
        supabase.from("coach_clients").select("checkin_interval_weeks").eq("client_id", me!.id).maybeSingle(),
      ]);
      return { checkins: c.data ?? [], interval: l.data?.checkin_interval_weeks ?? 1 };
    },
  });
  const [summary, setSummary] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!me) return;
    setBusy(true);
    try {
      const id = crypto.randomUUID();
      const paths: string[] = [];
      for (const [i, f] of files.entries()) {
        const ext = (f.name.split(".").pop() || "jpg").toLowerCase().replace(/[^a-z0-9]/g, "");
        const path = `${me.id}/${id}/${i}.${ext}`;
        const { error } = await supabase.storage.from("checkin-photos").upload(path, f, { contentType: f.type });
        if (error) throw error;
        paths.push(path);
      }
      const { error } = await supabase.from("checkins").insert({ id, summary, photo_paths: paths });
      if (error) throw error;
      toast.success("Check-in sent to your coach");
      setSummary("");
      setFiles([]);
      qc.invalidateQueries({ queryKey: ["my-checkins"] });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't send check-in");
    } finally {
      setBusy(false);
    }
  }

  if (isLoading || !data) return <AppShell title="Check-in"><Loading /></AppShell>;
  const due = checkinDue(data.checkins[0]?.created_at ?? null, data.interval);

  return (
    <AppShell title="Check-in">
      <div className="mb-4 rounded-xl bg-secondary p-3 text-sm">
        {due.due ? <strong>Your check-in is due.</strong> : <>Next check-in due <strong>{fmtDate(due.dueDate.toISOString())}</strong>.</>}{" "}
        You check in {data.interval === 2 ? "every 2 weeks" : "weekly"}.
      </div>
      <Section title="New check-in">
        <form onSubmit={submit} className="space-y-3 rounded-xl border bg-card p-4">
          <label className="block">
            <span className="eyebrow">MyFitnessPal screenshots</span>
            <div className="mt-2 flex flex-wrap gap-2">
              {files.map((f, i) => (
                <div key={i} className="relative">
                  <img src={URL.createObjectURL(f)} alt="" className="h-24 w-16 rounded-md border object-cover" />
                  <button type="button" aria-label="Remove" className="absolute -right-2 -top-2 grid h-6 w-6 place-items-center rounded-full bg-ink text-ink-foreground"
                    onClick={(ev) => { ev.preventDefault(); setFiles((fs) => fs.filter((_, j) => j !== i)); }}>
                    <X className="h-3 w-3" />
                  </button>
                </div>
              ))}
              <span className="grid h-24 w-16 cursor-pointer place-items-center rounded-md border border-dashed text-muted-foreground">
                <ImagePlus className="h-5 w-5" />
              </span>
            </div>
            <input type="file" accept="image/*" multiple className="sr-only"
              onChange={(e) => { const list = Array.from(e.target.files ?? []).filter((f) => f.size <= 10 * 1024 * 1024); setFiles((fs) => [...fs, ...list].slice(0, 8)); e.target.value = ""; }} />
          </label>
          <div className="space-y-1.5">
            <span className="eyebrow">Summary</span>
            <Textarea rows={4} required maxLength={2000} value={summary} onChange={(e) => setSummary(e.target.value)}
              placeholder="Average calories & protein, how logging went, hunger, energy…" />
          </div>
          <Button type="submit" variant="volt" size="lg" className="w-full" disabled={busy || !summary.trim()}>
            {busy ? "Sending…" : "Send check-in"}
          </Button>
        </form>
      </Section>
      <Section title="Past check-ins">
        {data.checkins.length === 0 ? <Empty>No check-ins yet.</Empty> : (
          <div className="space-y-3">{data.checkins.map((c) => <CheckinCard key={c.id} checkin={c} />)}</div>
        )}
      </Section>
    </AppShell>
  );
}

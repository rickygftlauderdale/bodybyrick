import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { ImagePlus, Video, X } from "lucide-react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { CHECKIN_QUESTIONS, missingAnswers } from "@/lib/checkin-form";
import { supabase } from "@/integrations/supabase/client";
import { AppShell, Empty, Loading, Section, pageHead } from "@/components/AppShell";
import { CheckinCard } from "@/components/CheckinCard";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { checkinDue, fmtDate, useMe } from "@/lib/me";

export const Route = createFileRoute("/_authenticated/client/checkins")({
  head: () => pageHead("Nutrition check-in", "Log meals in Side Work and send your coach a weekly nutrition summary."),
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
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [progress, setProgress] = useState<File[]>([]);
  const [video, setVideo] = useState<File | null>(null);
  const setA = (id: string, v: string) => setAnswers((a) => ({ ...a, [id]: v }));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!me || me.personalCoachingAccess === false) return;
    const missing = missingAnswers(answers);
    if (missing.length) return void toast.error(`Please answer: ${missing[0]!.label}`);
    setBusy(true);
    try {
      const id = crypto.randomUUID();
      const paths: string[] = [];
      const ext = (f: File) => (f.name.split(".").pop() || "jpg").toLowerCase().replace(/[^a-z0-9]/g, "");
      for (const [i, f] of progress.entries()) {
        const path = `${me.id}/${id}/progress-${i}.${ext(f)}`;
        const { error } = await supabase.storage.from("checkin-photos").upload(path, f, { contentType: f.type });
        if (error) throw error;
        paths.push(path);
      }
      let videoPath: string | null = null;
      if (video) {
        videoPath = `${me.id}/${id}/video.${ext(video)}`;
        const { error } = await supabase.storage.from("checkin-photos").upload(videoPath, video, { contentType: video.type });
        if (error) throw error;
      }
      for (const [i, f] of files.entries()) {
        const ext = (f.name.split(".").pop() || "jpg").toLowerCase().replace(/[^a-z0-9]/g, "");
        const path = `${me.id}/${id}/${i}.${ext}`;
        const { error } = await supabase.storage.from("checkin-photos").upload(path, f, { contentType: f.type });
        if (error) throw error;
        paths.push(path);
      }
      const { error } = await supabase.from("checkins").insert({ id, summary, photo_paths: paths, answers, video_path: videoPath });
      if (error) throw error;
      toast.success("Check-in sent to your coach");
      setSummary("");
      setFiles([]);
      setAnswers({});
      setProgress([]);
      setVideo(null);
      qc.invalidateQueries({ queryKey: ["my-checkins"] });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't send check-in");
    } finally {
      setBusy(false);
    }
  }

  if (isLoading || !data) return <AppShell title="Check-in"><Loading /></AppShell>;
  if (me?.personalCoachingAccess === false) return <AppShell title="Check-in"><Empty>Your self-guided membership has no weekly coaching check-ins. Your workouts and logging are still available.</Empty></AppShell>;
  const due = checkinDue(data.checkins[0]?.created_at ?? null, data.interval);

  return (
    <AppShell title="Check-in">
      <div className="mb-4 rounded-xl bg-secondary p-3 text-sm">
        {due.due ? <strong>Your check-in is due.</strong> : <>Next check-in due <strong>{fmtDate(due.dueDate.toISOString())}</strong>.</>}{" "}
        You check in {data.interval === 2 ? "every 2 weeks" : "weekly"}.
      </div>
      <Section title="New check-in">
        <form onSubmit={submit} className="space-y-4 rounded-xl border bg-card p-4">
          {CHECKIN_QUESTIONS.map((q) => (
            <div key={q.id} className="space-y-1.5">
              <span className="block text-sm font-semibold">{q.label}{q.required && <span className="text-primary"> *</span>}</span>
              {q.options ? (
                <div className="flex flex-col gap-1.5">
                  {q.options.map((o) => (
                    <button type="button" key={o} onClick={() => setA(q.id, o)}
                      className={cn("rounded-lg border px-3 py-2 text-left text-sm", answers[q.id] === o ? "border-primary bg-primary text-primary-foreground" : "bg-background")}>
                      {o}
                    </button>
                  ))}
                </div>
              ) : q.long ? (
                <Textarea rows={3} maxLength={2000} value={answers[q.id] ?? ""} onChange={(e) => setA(q.id, e.target.value)} />
              ) : (
                <Input maxLength={200} value={answers[q.id] ?? ""} onChange={(e) => setA(q.id, e.target.value)} />
              )}
            </div>
          ))}
          <label className="block">
            <span className="eyebrow">Progress photos</span>
            <div className="mt-2 flex flex-wrap gap-2">
              {progress.map((f, i) => (
                <div key={i} className="relative">
                  <img src={URL.createObjectURL(f)} alt="" className="h-24 w-16 rounded-md border object-cover" />
                  <button type="button" aria-label="Remove" className="absolute -right-2 -top-2 grid h-6 w-6 place-items-center rounded-full bg-ink text-ink-foreground"
                    onClick={(ev) => { ev.preventDefault(); setProgress((fs) => fs.filter((_, j) => j !== i)); }}>
                    <X className="h-3 w-3" />
                  </button>
                </div>
              ))}
              <span className="grid h-24 w-16 cursor-pointer place-items-center rounded-md border border-dashed text-muted-foreground"><ImagePlus className="h-5 w-5" /></span>
            </div>
            <input type="file" accept="image/*" multiple className="sr-only"
              onChange={(e) => { const list = Array.from(e.target.files ?? []).filter((f) => f.size <= 10 * 1024 * 1024); setProgress((fs) => [...fs, ...list].slice(0, 8)); e.target.value = ""; }} />
          </label>
          <label className="block">
            <span className="eyebrow">30-second posing / progress video</span>
            <div className="mt-2 flex items-center gap-2 rounded-md border border-dashed p-3 text-sm text-muted-foreground">
              <Video className="h-5 w-5" />{video ? video.name : "Tap to add a video (up to 150 MB)"}
            </div>
            <input type="file" accept="video/*" className="sr-only"
              onChange={(e) => { const f = e.target.files?.[0]; if (f && f.size > 150 * 1024 * 1024) toast.error("Video is too big (max 150 MB)"); else setVideo(f ?? null); e.target.value = ""; }} />
          </label>
          <label className="block">
            <span className="eyebrow">Food log screenshots</span>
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
            <span className="eyebrow">Nutrition summary</span>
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

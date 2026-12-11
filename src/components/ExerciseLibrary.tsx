import { displaySystemCopy } from "@/lib/display-copy";
import { useEffect, useState } from "react";
import { useSuspenseQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, Search, Play, Dumbbell, Pencil, Trash2, Upload, X } from "lucide-react";
import { toast } from "sonner";
import { AppShell, Empty } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { ExerciseVideo } from "@/components/ExerciseVideo";
import { useMe } from "@/lib/me";
import { useTrainingView } from "@/lib/use-training-view";
import { libraryQuery, type Exercise } from "@/lib/library";
import { validateVideo, videoLink } from "@/lib/exercise-media";
import { supabase } from "@/integrations/supabase/client";
import { useServerFn } from "@tanstack/react-start";
import { prepareExerciseVideoUpload } from "@/lib/exercise-videos.functions";

const trackingLabels: Record<string, string> = { reps_weight: "Reps + weight", time: "Time", reps: "Reps only" };
export function ExerciseLibrary() {
  const { data: me } = useMe();
  const { selfTraining } = useTrainingView();
  const { data } = useSuspenseQuery(libraryQuery);
  const qc = useQueryClient();
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("all");
  const [selected, setSelected] = useState<Exercise | null>(null);
  const [editing, setEditing] = useState<Exercise | "new" | null>(null);
  const [busy, setBusy] = useState(false);
  const coach = me?.role === "coach" && !selfTraining;
  const visible = data.exercises.filter(e => e.name.toLowerCase().includes(search.toLowerCase()) && (filter !== "mine" || e.created_by === me?.id));
  const recent = [...visible].sort((a, b) => Date.parse(b.last_used_at ?? b.created_at) - Date.parse(a.last_used_at ?? a.created_at)).slice(0, 5);
  const open = (exercise: Exercise) => {
    setSelected(exercise);
    // Opening a coach-owned exercise marks it as recently used, without client writes.
    if (coach && exercise.created_by === me?.id) void supabase.from("exercises").update({ last_used_at: new Date().toISOString() }).eq("id", exercise.id).then(() => qc.invalidateQueries({ queryKey: libraryQuery.queryKey }));
  };
  const rows = (exercises: Exercise[]) => <ul className="divide-y border-y">{exercises.map(e => {
    const thumb = e.video_url ? videoLink(e.video_url)?.thumbnail : null;
    return <li key={e.id}><Button variant="ghost" className="h-auto w-full justify-start gap-3 whitespace-normal rounded-none px-0 py-3 text-left" onClick={() => open(e)}>
      <span className="relative grid h-14 w-20 shrink-0 place-items-center overflow-hidden rounded-md bg-secondary text-primary">
        {thumb ? <img src={thumb} alt="" className="h-full w-full object-cover" loading="lazy" /> : e.video_path || e.video_url ? <Play /> : <Dumbbell />}
      </span><span className="min-w-0 flex-1"><span className="block break-words text-base font-semibold">{e.name}</span><span className="text-xs text-muted-foreground">{trackingLabels[e.tracking_type]}</span></span>
    </Button></li>;
  })}</ul>;
  return <AppShell title="Library">
    <div className="mb-5 flex items-center justify-between gap-3"><h2 className="text-3xl font-bold">Exercises</h2>{coach && <Button onClick={() => setEditing("new")}><Plus />Create exercise</Button>}</div>
    <div className="relative"><Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" /><Input aria-label="Search exercises" placeholder="Search exercises" className="pl-9" value={search} onChange={e => setSearch(e.target.value)} /></div>
    {coach && <ToggleGroup type="single" value={filter} onValueChange={v => v && setFilter(v)} className="my-4 justify-start" variant="outline"><ToggleGroupItem value="all">All</ToggleGroupItem><ToggleGroupItem value="mine">My Exercises</ToggleGroupItem></ToggleGroup>}
    {!visible.length ? <div className="mt-5"><Empty>{search ? "No exercises found." : "No exercises yet."}</Empty></div> : <>
      {!search && <section className="my-6"><h3 className="mb-2 text-xl font-bold">Recent</h3>{rows(recent)}</section>}
      <section className="my-6"><h3 className="mb-2 text-xl font-bold">All exercises <span className="text-muted-foreground">{visible.length}</span></h3>{rows([...visible].sort((a,b) => a.name.localeCompare(b.name)))}</section>
    </>}
    <Dialog open={!!selected} onOpenChange={v => !v && setSelected(null)}><DialogContent className="max-h-[90dvh] overflow-y-auto"><DialogHeader><DialogTitle className="break-words pr-6">{selected?.name}</DialogTitle></DialogHeader>{selected && <>
      <ExerciseVideo exercise={selected} /><p className="text-sm text-primary">{trackingLabels[selected.tracking_type]}</p>
      {selected.cues && <section><h3 className="text-lg font-bold">Coach cues</h3><p className="whitespace-pre-wrap text-sm">{selected.cues}</p></section>}
      {selected.instructions && <section><h3 className="text-lg font-bold">Instructions</h3><p className="whitespace-pre-wrap text-sm text-muted-foreground">{selected.instructions}</p></section>}
      {data.alternates.some(a => a.exercise_id === selected.id) && <section><h3 className="text-lg font-bold">Alternate exercises</h3>{data.alternates.filter(a => a.exercise_id === selected.id).map(a => {
        const alternate = data.exercises.find(e => e.id === a.alternate_id);
        return alternate ? <Button key={a.alternate_id} variant="link" className="block h-auto whitespace-normal px-0 py-2 text-left" onClick={() => open(alternate)}>{alternate.name}</Button> : null;
      })}</section>}
      {coach && selected.created_by === me?.id && <div className="flex gap-2 border-t pt-4"><Button variant="outline" onClick={() => { setEditing(selected); setSelected(null); }}><Pencil />Edit</Button><Button variant="ghost" disabled={busy} onClick={async () => {
        if (!window.confirm(`Delete ${selected.name}?`)) return;
        setBusy(true);
        try {
          const { error } = await supabase.from("exercises").delete().eq("id", selected.id);
          if (error) throw error;
          if (selected.video_path) { const path = selected.video_path; const result = await supabase.storage.from("exercise-videos").remove([path]); if (result.error) toast.error("Exercise deleted, but video cleanup failed.", { action: { label: "Retry", onClick: async () => { const retry = await supabase.storage.from("exercise-videos").remove([path]); if (retry.error) toast.error("Couldn't delete the video. Please try again."); else toast.success("Video deleted"); } } }); }
          setSelected(null); await qc.invalidateQueries({ queryKey: libraryQuery.queryKey });
        } catch { toast.error("Couldn't delete the exercise."); } finally { setBusy(false); }
      }}><Trash2 />Delete</Button></div>}
    </>}</DialogContent></Dialog>
    {editing && coach && me && <ExerciseEditor key={editing === "new" ? "new" : editing.id} exercise={editing === "new" ? null : editing} owner={me.id} exercises={data.exercises} alternates={data.alternates.filter(a => a.exercise_id === (editing === "new" ? null : editing.id)).map(a => a.alternate_id)} close={() => setEditing(null)} />}
  </AppShell>;
}

function ExerciseEditor({ exercise, owner, exercises, alternates, close }: { exercise: Exercise | null; owner: string; exercises: Exercise[]; alternates: string[]; close: () => void }) {
  const prepareUpload = useServerFn(prepareExerciseVideoUpload);
  const qc = useQueryClient();
  const [name, setName] = useState(exercise?.name ?? "");
  const [cues, setCues] = useState(exercise?.cues ?? "");
  const [instructions, setInstructions] = useState(exercise?.instructions ?? "");
  const [tracking, setTracking] = useState(exercise?.tracking_type ?? "reps_weight");
  const [mode, setMode] = useState(exercise?.video_path ? "upload" : "link");
  const [link, setLink] = useState(exercise?.video_url ?? "");
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [removeVideo, setRemoveVideo] = useState(false);
  const [alternateIds, setAlternateIds] = useState(alternates);
  const [alternateSearch, setAlternateSearch] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!file) { setPreview(null); return; }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);
  async function save(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    let uploaded: string | null = null;
    let persisted = false;
    try {
      const parsed = mode === "link" && link.trim() && !removeVideo ? videoLink(link.trim()) : null;
      if (mode === "link" && link.trim() && !removeVideo && !parsed) throw new Error("Enter a valid HTTPS YouTube or Vimeo video link.");
      const id = exercise?.id ?? crypto.randomUUID();
      let path = mode === "upload" && !removeVideo ? exercise?.video_path ?? null : null;
      if (mode === "upload" && file && !removeVideo) {
        validateVideo(file);
        await prepareUpload();
        path = `${owner}/${id}/${crypto.randomUUID()}.${file.name.split(".").pop()?.replace(/[^a-z0-9]/gi, "") || "mp4"}`;
        const { error } = await supabase.storage.from("exercise-videos").upload(path, file, { contentType: file.type, upsert: false });
        if (error) throw new Error("Couldn't upload your video. Check the file and try again.");
        uploaded = path;
      }
      const { error } = await supabase.from("exercises").upsert({ id, created_by: owner, name: name.trim(), cues, instructions, tracking_type: tracking, video_url: parsed?.url ?? null, video_path: path, updated_at: new Date().toISOString() });
      if (error) throw error;
      persisted = true;
      if (exercise?.video_path && exercise.video_path !== path) {
        const cleanup = await supabase.storage.from("exercise-videos").remove([exercise.video_path]);
        if (cleanup.error) { const oldPath = exercise.video_path; toast.error("Saved, but the previous video couldn't be deleted.", { action: { label: "Retry", onClick: async () => { const retry = await supabase.storage.from("exercise-videos").remove([oldPath]); if (retry.error) toast.error("Couldn't delete the previous video."); else toast.success("Previous video deleted"); } } }); }
      }
      const result = await supabase.rpc("save_exercise_alternates", { _exercise: id, _alternates: alternateIds });
      if (result.error) throw new Error("Exercise saved, but alternates couldn't be saved. Reopen Edit to try again.");
      toast.success("Exercise saved");
      await qc.invalidateQueries({ queryKey: libraryQuery.queryKey }); close();
    } catch (error) {
      if (uploaded && !persisted) await supabase.storage.from("exercise-videos").remove([uploaded]);
      if (persisted) { await qc.invalidateQueries({ queryKey: libraryQuery.queryKey }); close(); }
      toast.error(error instanceof Error ? displaySystemCopy(error.message) : "Couldn't save exercise.");
    } finally { setBusy(false); }
  }
  return <Dialog open onOpenChange={v => !v && !busy && close()}><DialogContent className="max-h-[90dvh] overflow-y-auto"><DialogHeader><DialogTitle>{exercise ? "Edit exercise" : "Create exercise"}</DialogTitle></DialogHeader><form onSubmit={save} className="space-y-4">
    <div className="space-y-1.5"><Label htmlFor="exercise-name">Name</Label><Input id="exercise-name" required maxLength={120} value={name} onChange={e => setName(e.target.value)} /></div>
    <div className="space-y-1.5"><Label>Tracking type</Label><Select value={tracking} onValueChange={setTracking}><SelectTrigger aria-label="Tracking type"><SelectValue /></SelectTrigger><SelectContent>{Object.entries(trackingLabels).map(([v,l]) => <SelectItem key={v} value={v}>{l}</SelectItem>)}</SelectContent></Select></div>
    <div><Label>Exercise video</Label><ToggleGroup type="single" value={mode} className="my-2 justify-start" variant="outline" onValueChange={v => { if(v) { setMode(v); setRemoveVideo(false); } }}><ToggleGroupItem value="link"><Play className="mr-2 h-4 w-4" />YouTube / Vimeo</ToggleGroupItem><ToggleGroupItem value="upload"><Upload className="mr-2 h-4 w-4" />Upload</ToggleGroupItem></ToggleGroup>
      {mode === "link" ? <Input aria-label="Video link" placeholder="https://www.youtube.com/watch?v=…" value={removeVideo ? "" : link} onChange={e => { setLink(e.target.value); setRemoveVideo(false); }} /> : <div className="space-y-2"><Input aria-label="Upload exercise video" type="file" accept="video/mp4,video/webm,video/quicktime,video/ogg,video/x-m4v" onChange={e => { const selected = e.target.files?.[0]; if (!selected) return; try { validateVideo(selected); setFile(selected); setRemoveVideo(false); } catch (error) { toast.error((error as Error).message); e.target.value = ""; } }} /><p className="text-xs text-muted-foreground">MP4, WebM, MOV, Ogg or M4V · up to 50 MB</p>{exercise?.video_path && !removeVideo && !file && <p className="text-sm text-muted-foreground">Current uploaded video</p>}</div>}
      {(link || file || exercise?.video_path) && !removeVideo && <Button variant="ghost" size="sm" type="button" onClick={() => { setRemoveVideo(true); setFile(null); setLink(""); }}><X />Remove video</Button>}
      {mode === "link" && !removeVideo && videoLink(link)?.thumbnail && <img className="mt-2 aspect-video w-full rounded-md object-cover" src={videoLink(link)?.thumbnail} alt="Video preview" />}
      {mode === "upload" && !removeVideo && preview && <video className="mt-2 aspect-video w-full rounded-md bg-secondary" src={preview} controls playsInline preload="metadata" />}
      {mode === "upload" && !removeVideo && !file && exercise?.video_path && <ExerciseVideo exercise={exercise} />}
    </div>
    <div className="space-y-1.5"><Label htmlFor="exercise-cues">Coach cues</Label><Textarea id="exercise-cues" rows={2} value={cues} onChange={e => setCues(e.target.value)} /></div>
    <div className="space-y-1.5"><Label htmlFor="exercise-instructions">Instructions</Label><Textarea id="exercise-instructions" rows={3} value={instructions} onChange={e => setInstructions(e.target.value)} /></div>
    <fieldset className="space-y-2"><legend className="mb-2 text-sm font-medium">Alternate exercises</legend><Input aria-label="Search alternate exercises" placeholder="Search alternates" value={alternateSearch} onChange={e => setAlternateSearch(e.target.value)} /><div className="max-h-36 space-y-2 overflow-y-auto">{exercises.filter(e => e.id !== exercise?.id && e.created_by === owner && e.name.toLowerCase().includes(alternateSearch.toLowerCase())).map(e => <Label key={e.id} className="flex items-center gap-2 py-1"><Checkbox checked={alternateIds.includes(e.id)} onCheckedChange={v => setAlternateIds(ids => v ? [...ids, e.id] : ids.filter(id => id !== e.id))} />{e.name}</Label>)}</div></fieldset>
    <div className="flex justify-end gap-2 border-t pt-4"><Button type="button" variant="outline" disabled={busy} onClick={close}>Cancel</Button><Button type="submit" disabled={busy || !name.trim()}>{busy ? "Saving…" : "Save exercise"}</Button></div>
  </form></DialogContent></Dialog>;
}
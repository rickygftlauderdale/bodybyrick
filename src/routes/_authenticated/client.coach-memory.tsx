import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { ArrowLeft, Pencil, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { AppShell, Empty, Loading, pageHead } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { useMe } from "@/lib/me";
import { MEMORY_CATEGORIES, memoryLabels, type MemoryCategory } from "@/lib/coach-chat";

export const Route = createFileRoute("/_authenticated/client/coach-memory")({
  head: () => pageHead("What my coach remembers", "View, edit and delete what your Side Work AI coach remembers about you."),
  component: CoachMemory,
});

type Memory = { id: string; category: string; content: string; source: string; updated_at: string };
const field = "w-full rounded-lg border bg-background px-3 py-2 text-base";

function CoachMemory() {
  const { data: me } = useMe();
  const qc = useQueryClient();
  const key = ["coach-memory", me?.id];
  const [editing, setEditing] = useState<{ id: string | null; category: MemoryCategory; content: string } | null>(null);
  const [removing, setRemoving] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const data = useQuery({
    queryKey: key, enabled: !!me,
    queryFn: async () => {
      const [memories, profile] = await Promise.all([
        supabase.from("coach_memories").select("id,category,content,source,updated_at").eq("user_id", me!.id).is("archived_at", null).order("created_at"),
        supabase.from("coach_profiles").select("*").eq("user_id", me!.id).maybeSingle(),
      ]);
      if (memories.error) throw memories.error;
      return { memories: (memories.data ?? []) as Memory[], profile: profile.data };
    },
  });
  const refresh = () => qc.invalidateQueries({ queryKey: key });
  async function save() {
    if (!editing || !me) return;
    const content = editing.content.trim();
    if (!content) { toast.error("Write something for your coach to remember."); return; }
    setBusy(true);
    const r = editing.id
      ? await supabase.from("coach_memories").update({ category: editing.category, content, updated_at: new Date().toISOString() }).eq("id", editing.id).eq("user_id", me.id)
      : await supabase.from("coach_memories").insert({ user_id: me.id, category: editing.category, content, source: "member" });
    setBusy(false);
    if (r.error) { toast.error("Couldn't save that. Try again."); return; }
    setEditing(null); toast.success("Saved"); await refresh();
  }
  async function remove(id: string) {
    if (!me) return;
    setBusy(true);
    const r = await supabase.from("coach_memories").delete().eq("id", id).eq("user_id", me.id);
    setBusy(false); setRemoving(null);
    if (r.error) { toast.error("Couldn't delete that. Try again."); return; }
    toast.success("Deleted"); await refresh();
  }
  const p = data.data?.profile;
  const facts = p ? [
    ["Goals", p.goals], ["Diet preferences", p.diet_prefs], ["Injuries", p.injuries], ["Equipment", p.equipment], ["Coaching style", p.coaching_style ?? ""],
    ["My calorie target", p.calories_target === null ? "" : String(p.calories_target)], ["My protein target", p.protein_target === null ? "" : `${p.protein_target} g`],
    ["My total carbs target", p.carbs_target === null ? "" : `${p.carbs_target} g`], ["My fat target", p.fat_target === null ? "" : `${p.fat_target} g`],
    ["Timezone", p.timezone], ["My day ends at", p.day_cutoff_hour === 0 ? "Midnight" : `${p.day_cutoff_hour}:00 am`],
  ].filter((f): f is [string, string] => !!f[1]) : [];
  const form = editing && <form className="home-card mb-4 space-y-3 p-4" onSubmit={e => { e.preventDefault(); void save(); }}>
    <label className="block text-sm font-semibold">Type
      <select className={`${field} mt-1`} value={editing.category} onChange={e => setEditing({ ...editing, category: e.target.value as MemoryCategory })}>{MEMORY_CATEGORIES.map(c => <option key={c} value={c}>{memoryLabels[c]}</option>)}</select>
    </label>
    <label className="block text-sm font-semibold">What to remember
      <textarea className={`${field} mt-1`} rows={3} maxLength={1000} value={editing.content} onChange={e => setEditing({ ...editing, content: e.target.value })} />
    </label>
    <div className="grid grid-cols-2 gap-2"><Button type="submit" variant="volt" disabled={busy}>Save</Button><Button type="button" variant="outline" disabled={busy} onClick={() => setEditing(null)}>Cancel</Button></div>
  </form>;
  return <AppShell title="Coach memory" back={<Button asChild variant="ghost" size="icon"><Link to="/client/chat" aria-label="Back to chat"><ArrowLeft className="h-5 w-5" /></Link></Button>}>
    <p className="mb-4 text-sm text-muted-foreground">This is everything your AI coach keeps about you between chats. Edit or delete anything — it's yours.</p>
    {!me || data.isLoading ? <Loading /> : data.isError ? <Empty>Couldn't load your coach's memory. Try again shortly.</Empty> : <>
      {editing && !editing.id && form}
      <div className="mb-3 flex items-center justify-between"><h2 className="text-xl font-bold">Memories</h2>{!editing && <Button size="sm" variant="outline" onClick={() => setEditing({ id: null, category: "other", content: "" })}>Add a note</Button>}</div>
      {data.data?.memories.length === 0 && !editing && <Empty>Nothing saved yet. Tell your coach things like your goals, injuries or food rules and they'll show up here.</Empty>}
      <ul className="space-y-3">
        {data.data?.memories.map(m => editing?.id === m.id ? <li key={m.id}>{form}</li> : <li key={m.id} className="home-card p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-primary">{memoryLabels[m.category as MemoryCategory] ?? "Other"}<span className="ml-2 font-normal normal-case text-muted-foreground">{m.source === "inferred" ? "your coach picked this up" : "you told your coach"}</span></p>
          <p className="mt-1 whitespace-pre-wrap break-words text-sm">{m.content}</p>
          {removing === m.id
            ? <div className="mt-3 grid grid-cols-2 gap-2"><Button size="sm" variant="destructive" disabled={busy} onClick={() => void remove(m.id)}>Delete for good</Button><Button size="sm" variant="outline" disabled={busy} onClick={() => setRemoving(null)}>Keep</Button></div>
            : <div className="mt-3 flex gap-2"><Button size="sm" variant="outline" onClick={() => { setRemoving(null); setEditing({ id: m.id, category: (MEMORY_CATEGORIES as readonly string[]).includes(m.category) ? m.category as MemoryCategory : "other", content: m.content }); }}><Pencil /> Edit</Button><Button size="sm" variant="ghost" onClick={() => setRemoving(m.id)} aria-label={`Delete memory: ${m.content.slice(0, 40)}`}><Trash2 /> Delete</Button></div>}
        </li>)}
      </ul>
      {facts.length > 0 && <section className="mt-8"><h2 className="mb-2 text-xl font-bold">My coach profile</h2>
        <dl className="home-card divide-y divide-border px-4 text-sm">{facts.map(([label, value]) => <div key={label} className="py-3"><dt className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{label}</dt><dd className="mt-0.5 whitespace-pre-wrap break-words">{value}</dd></div>)}</dl>
        <p className="mt-2 text-xs text-muted-foreground">To change these, just tell your coach in chat.</p>
      </section>}
    </>}
  </AppShell>;
}

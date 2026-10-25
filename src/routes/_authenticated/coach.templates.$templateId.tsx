import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { ArrowDown, ArrowLeft, ArrowUp, Plus, Trash2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { AppShell, Loading, pageHead } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

export const Route = createFileRoute("/_authenticated/coach/templates/$templateId")({
  head: () => pageHead("Edit plan"),
  component: EditTemplate,
});

type Ex = { name: string; target_sets: number; target_reps: string; instructions: string };

function EditTemplate() {
  const { templateId } = Route.useParams();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { data, isLoading } = useQuery({
    queryKey: ["template", templateId],
    queryFn: async () =>
      (await supabase.from("workout_templates").select("*, template_exercises(*)").eq("id", templateId).single()).data,
  });
  const [name, setName] = useState("");
  const [desc, setDesc] = useState("");
  const [exs, setExs] = useState<Ex[]>([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!data) return;
    setName(data.name);
    setDesc(data.description);
    setExs(
      [...data.template_exercises]
        .sort((a, b) => a.position - b.position)
        .map(({ name, target_sets, target_reps, instructions }) => ({ name, target_sets, target_reps, instructions })),
    );
  }, [data]);

  const upd = (i: number, patch: Partial<Ex>) => setExs((xs) => xs.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const move = (i: number, d: number) =>
    setExs((xs) => {
      const j = i + d;
      if (j < 0 || j >= xs.length) return xs;
      const c = [...xs];
      [c[i], c[j]] = [c[j]!, c[i]!];
      return c;
    });

  async function save() {
    setSaving(true);
    const { error } = await supabase.from("workout_templates").update({ name, description: desc }).eq("id", templateId);
    const { error: e2 } = await supabase.from("template_exercises").delete().eq("template_id", templateId);
    const rows = exs.filter((x) => x.name.trim()).map((x, i) => ({ ...x, template_id: templateId, position: i }));
    const { error: e3 } = rows.length ? await supabase.from("template_exercises").insert(rows) : { error: null };
    setSaving(false);
    const err = error || e2 || e3;
    if (err) return void toast.error(err.message);
    toast.success("Plan saved");
    qc.invalidateQueries({ queryKey: ["templates"] });
    qc.invalidateQueries({ queryKey: ["template", templateId] });
  }

  async function remove() {
    if (!confirm("Delete this template? Assigned workouts using it will be removed.")) return;
    await supabase.from("workout_templates").delete().eq("id", templateId);
    navigate({ to: "/coach/templates" });
  }

  const back = (
    <Link to="/coach/templates" className="grid h-10 w-10 place-items-center rounded-full hover:bg-secondary" aria-label="Back">
      <ArrowLeft className="h-5 w-5" />
    </Link>
  );

  if (isLoading) return <AppShell title="Plan" back={back}><Loading /></AppShell>;

  return (
    <AppShell title="Edit plan" back={back}>
      <div className="space-y-3">
        <div className="space-y-1.5"><Label>Name</Label><Input value={name} onChange={(e) => setName(e.target.value)} /></div>
        <div className="space-y-1.5"><Label>Description</Label><Textarea rows={2} value={desc} onChange={(e) => setDesc(e.target.value)} /></div>
      </div>
      <h2 className="mb-2 mt-6 text-xl font-bold">Exercises</h2>
      <div className="space-y-3">
        {exs.map((x, i) => (
          <div key={i} className="rounded-xl border bg-card p-3">
            <div className="flex items-center gap-1">
              <span className="w-6 font-display text-xl font-bold text-muted-foreground">{i + 1}</span>
              <Input value={x.name} placeholder="Exercise name" onChange={(e) => upd(i, { name: e.target.value })} />
              <Button size="icon" variant="ghost" onClick={() => move(i, -1)} aria-label="Move up"><ArrowUp /></Button>
              <Button size="icon" variant="ghost" onClick={() => move(i, 1)} aria-label="Move down"><ArrowDown /></Button>
              <Button size="icon" variant="ghost" onClick={() => setExs((xs) => xs.filter((_, j) => j !== i))} aria-label="Remove"><Trash2 /></Button>
            </div>
            <div className="mt-2 grid grid-cols-2 gap-2">
              <div className="space-y-1"><Label className="text-xs">Sets</Label>
                <Input type="number" inputMode="numeric" min={1} max={20} value={x.target_sets} onChange={(e) => upd(i, { target_sets: Number(e.target.value) || 1 })} /></div>
              <div className="space-y-1"><Label className="text-xs">Reps</Label>
                <Input value={x.target_reps} placeholder="8-10" onChange={(e) => upd(i, { target_reps: e.target.value })} /></div>
            </div>
            <Textarea className="mt-2" rows={2} placeholder="Coaching instructions" value={x.instructions} onChange={(e) => upd(i, { instructions: e.target.value })} />
          </div>
        ))}
        <Button variant="outline" className="w-full" onClick={() => setExs((xs) => [...xs, { name: "", target_sets: 3, target_reps: "10", instructions: "" }])}>
          <Plus /> Add exercise
        </Button>
      </div>
      <div className="mt-6 flex gap-2">
        <Button variant="ghost" onClick={remove}><Trash2 /> Delete</Button>
        <Button className="ml-auto" size="lg" onClick={save} disabled={saving}>{saving ? "Saving…" : "Save plan"}</Button>
      </div>
    </AppShell>
  );
}

import { displaySystemCopy } from "@/lib/display-copy";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { toast } from "sonner";
import { ChevronRight, Plus, RotateCcw } from "lucide-react";
import { restoreStarterTemplates } from "@/lib/coach.functions";
import { supabase } from "@/integrations/supabase/client";
import { AppShell, Empty, Loading, pageHead } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { programsQuery } from "@/lib/programs";
import { sideWorkLogo as logo } from "@/lib/brand";
import { Input } from "@/components/ui/input";

export const Route = createFileRoute("/_authenticated/coach/templates/")({
  head: () => pageHead("Programs"),
  component: Templates,
});

function Templates() {
  const navigate = useNavigate();
  const [name, setName] = useState("");
  const { data, isLoading } = useQuery(programsQuery);
  const qc = useQueryClient();
  const restoreFn = useServerFn(restoreStarterTemplates);
  const [restoring, setRestoring] = useState(false);
  async function restore() {
    if (!confirm("Restore missing v2 starter exercises and programs? Older templates will be archived; client workouts and history stay unchanged.")) return;
    setRestoring(true);
    try {
      const r = await restoreFn();
      toast.success(`Added ${r.exercisesAdded} exercises and ${r.programsAdded} programs; archived ${r.programsArchived} older templates`);
      await qc.invalidateQueries();
    } catch (e) { toast.error(e instanceof Error ? displaySystemCopy(e.message) : "Couldn't restore templates"); }
    finally { setRestoring(false); }
  }

  async function create(e: React.FormEvent) {
    e.preventDefault();
    const { data: t, error } = await supabase.from("programs").insert({ name }).select("id").single();
    if (error) return void toast.error(error.message);
    navigate({ to: "/coach/templates/$templateId", params: { templateId: t.id } });
  }

  return (
    <AppShell title="Programs">
      <form onSubmit={create} className="mb-5 flex gap-2">
        <Input placeholder="New program name, e.g. Physique" value={name} onChange={(e) => setName(e.target.value)} required />
        <Button type="submit" variant="volt"><Plus /> Create</Button>
      </form>
      <div className="mb-4 flex justify-end">
        <Button variant="ghost" size="sm" disabled={restoring} onClick={restore}><RotateCcw /> {restoring ? "Restoring…" : "Restore starter templates"}</Button>
      </div>
      {isLoading ? <Loading /> : !data?.length ? <Empty>No programs yet.</Empty> : (
        <ul className="divide-y overflow-hidden rounded-xl border bg-card">
          {data.map((t) => (
            <li key={t.id}>
              <Link to="/coach/templates/$templateId" params={{ templateId: t.id }} className="flex items-center gap-3 p-3">
                <img src={t.cover_url || logo} alt="" className="h-12 w-12 rounded-lg object-cover" />
                <div className="min-w-0 flex-1">
                  <div className="font-semibold">{t.name}</div>
                  <div className="truncate text-xs text-muted-foreground">
                    {t.program_workouts.length} workouts{t.description ? ` · ${t.description}` : ""}
                  </div>
                </div>
                <ChevronRight className="h-4 w-4 text-muted-foreground" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </AppShell>
  );
}

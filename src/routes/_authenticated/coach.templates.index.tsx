import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { ChevronRight, Plus } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { AppShell, Empty, Loading, pageHead } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { programsQuery } from "@/lib/programs";
import logo from "@/assets/logo.png";
import { Input } from "@/components/ui/input";

export const Route = createFileRoute("/_authenticated/coach/templates/")({
  head: () => pageHead("Programs"),
  component: Templates,
});

function Templates() {
  const navigate = useNavigate();
  const [name, setName] = useState("");
  const { data, isLoading } = useQuery(programsQuery);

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

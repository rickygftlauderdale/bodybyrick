import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { ChevronRight, Plus } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { AppShell, Empty, Loading, pageHead } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export const Route = createFileRoute("/_authenticated/coach/templates/")({
  head: () => pageHead("Workout plans"),
  component: Templates,
});

function Templates() {
  const navigate = useNavigate();
  const [name, setName] = useState("");
  const { data, isLoading } = useQuery({
    queryKey: ["templates"],
    queryFn: async () =>
      (await supabase.from("workout_templates").select("id, name, description, template_exercises(count)").order("created_at")).data ?? [],
  });

  async function create(e: React.FormEvent) {
    e.preventDefault();
    const { data: t, error } = await supabase.from("workout_templates").insert({ name }).select("id").single();
    if (error) return void toast.error(error.message);
    navigate({ to: "/coach/templates/$templateId", params: { templateId: t.id } });
  }

  return (
    <AppShell title="Plans">
      <form onSubmit={create} className="mb-5 flex gap-2">
        <Input placeholder="New template name, e.g. Push Day" value={name} onChange={(e) => setName(e.target.value)} required />
        <Button type="submit" variant="volt"><Plus /> Create</Button>
      </form>
      {isLoading ? <Loading /> : !data?.length ? <Empty>No templates yet.</Empty> : (
        <ul className="divide-y overflow-hidden rounded-xl border bg-card">
          {data.map((t) => (
            <li key={t.id}>
              <Link to="/coach/templates/$templateId" params={{ templateId: t.id }} className="flex items-center gap-3 p-3">
                <div className="min-w-0 flex-1">
                  <div className="font-semibold">{t.name}</div>
                  <div className="truncate text-xs text-muted-foreground">
                    {(t.template_exercises as any)?.[0]?.count ?? 0} exercises{t.description ? ` · ${t.description}` : ""}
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

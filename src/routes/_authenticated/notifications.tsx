import { displaySystemCopy } from "@/lib/display-copy";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { AppShell, Empty, Loading, pageHead } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/notifications")({
  head: () => pageHead("Notifications"),
  component: Notifications,
});

function Notifications() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { data, isLoading } = useQuery({
    queryKey: ["notifications"],
    queryFn: async () =>
      (await supabase.from("notifications").select("*").order("created_at", { ascending: false }).limit(100)).data ?? [],
  });

  async function markAll() {
    await supabase.from("notifications").update({ read_at: new Date().toISOString() }).is("read_at", null);
    qc.invalidateQueries({ queryKey: ["notifications"] });
    qc.invalidateQueries({ queryKey: ["unread"] });
  }

  async function open(n: { id: string; link: string; read_at: string | null }) {
    if (!n.read_at) {
      await supabase.from("notifications").update({ read_at: new Date().toISOString() }).eq("id", n.id);
      qc.invalidateQueries({ queryKey: ["unread"] });
      qc.invalidateQueries({ queryKey: ["notifications"] });
    }
    if (n.link) navigate({ to: n.link as any });
  }

  return (
    <AppShell title="Notifications">
      <div className="mb-3 flex justify-end">
        <Button variant="ghost" size="sm" onClick={markAll}>Mark all read</Button>
      </div>
      {isLoading ? (
        <Loading />
      ) : !data?.length ? (
        <Empty>No notifications yet.</Empty>
      ) : (
        <ul className="space-y-2">
          {data.map((n) => (
            <li key={n.id}>
              <button
                onClick={() => open(n)}
                className={cn("w-full rounded-xl border bg-card p-3 text-left", !n.read_at && "border-ink")}
              >
                <div className="flex items-center gap-2">
                  {!n.read_at && <span className="h-2 w-2 rounded-full bg-destructive" />}
                  <span className="font-semibold">{displaySystemCopy(n.title)}</span>
                </div>
                {n.body && <p className="mt-0.5 line-clamp-2 text-sm text-muted-foreground">{displaySystemCopy(n.body)}</p>}
                <div className="mt-1 text-xs text-muted-foreground">{new Date(n.created_at).toLocaleString()}</div>
              </button>
            </li>
          ))}
        </ul>
      )}
    </AppShell>
  );
}

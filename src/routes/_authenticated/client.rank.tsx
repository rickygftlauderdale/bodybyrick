import { createFileRoute } from "@tanstack/react-router";
import { Trophy } from "lucide-react";
import { AppShell, pageHead } from "@/components/AppShell";
import { CommunityNav } from "@/components/CommunityNav";

export const Route = createFileRoute("/_authenticated/client/rank")({
  head: () => pageHead("Rank", "Side Work community rankings."),
  component: () => (
    <AppShell title="Rank">
      <CommunityNav />
      <section className="py-12 text-center">
        <Trophy className="mx-auto mb-4 h-10 w-10 text-primary" aria-hidden="true" />
        <h2 className="font-display text-2xl font-bold">No rankings yet</h2>
        <p className="mt-2 text-sm text-muted-foreground">Keep building your streak with workouts and food logs.</p>
      </section>
    </AppShell>
  ),
});

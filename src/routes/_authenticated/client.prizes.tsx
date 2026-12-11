import { createFileRoute } from "@tanstack/react-router";
import { Award } from "lucide-react";
import { AppShell, pageHead } from "@/components/AppShell";

export const Route = createFileRoute("/_authenticated/client/prizes")({
  head: () => pageHead("Prizes", "Side Work community rewards."),
  component: () => (
    <AppShell title="Prizes">
      <section className="py-12 text-center">
        <Award className="mx-auto mb-4 h-10 w-10 text-primary" aria-hidden="true" />
        <h2 className="font-display text-2xl font-bold">Rewards are coming soon</h2>
      </section>
    </AppShell>
  ),
});

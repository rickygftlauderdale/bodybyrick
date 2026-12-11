import { createFileRoute } from "@tanstack/react-router";
import { Calendar } from "lucide-react";
import { AppShell, pageHead } from "@/components/AppShell";
import { CommunityNav } from "@/components/CommunityNav";

export const Route = createFileRoute("/_authenticated/client/events")({
  head: () => pageHead("Meetups", "Upcoming Side Work community meetups."),
  component: () => (
    <AppShell title="Meetups">
      <CommunityNav />
      <section className="py-12 text-center">
        <Calendar className="mx-auto mb-4 h-10 w-10 text-primary" aria-hidden="true" />
        <h2 className="font-display text-2xl font-bold">No meetups yet</h2>
        <p className="mt-2 text-sm text-muted-foreground">Check back for upcoming community meetups.</p>
      </section>
    </AppShell>
  ),
});

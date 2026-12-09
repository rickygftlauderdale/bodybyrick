import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { Calendar, Check, MapPin } from "lucide-react";
import { toast } from "sonner";
import { AppShell, pageHead } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { demoEvents, demoSponsor } from "@/lib/client-home-demo";

export const Route = createFileRoute("/_authenticated/client/events")({
  head: () => pageHead("Events", "Monthly Side Work sober events and RSVPs."),
  component: ClientEvents,
});

function ClientEvents() {
  const [goingMap, setGoingMap] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(demoEvents.map((e) => [e.title, e.going])),
  );

  function toggleRsvp(title: string) {
    setGoingMap((prev) => {
      const next = !prev[title];
      toast.success(next ? `RSVP'd for ${title} (Demo)` : `Canceled RSVP for ${title} (Demo)`);
      return { ...prev, [title]: next };
    });
  }

  return (
    <AppShell title="Events">
      <div className="space-y-4">
        <div className="flex items-center gap-2">
          <h2 className="font-display text-3xl font-bold uppercase tracking-wide">Events</h2>
          <span className="rounded-full border border-[var(--home-track)] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Demo</span>
        </div>

        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-[var(--home-calories)]">Invite only · Monthly sober events</p>
          <p className="mt-1 text-sm text-muted-foreground">Hit your weekly goals to earn your spot. Top performers get automatic invites. 🏆</p>
        </div>

        <div className="space-y-3">
          {demoEvents.map((ev) => {
            const going = !!goingMap[ev.title];
            return (
              <article key={ev.title} className="home-card p-4">
                <div className="flex items-start gap-3">
                  <span className="text-3xl leading-none" aria-hidden="true">{ev.emoji}</span>
                  <div className="min-w-0 flex-1">
                    <h3 className="font-display text-xl font-bold uppercase leading-tight">{ev.title}</h3>
                    <p className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground"><Calendar className="h-3.5 w-3.5" /> {ev.when}</p>
                    <p className="mt-0.5 flex items-center gap-1.5 text-xs text-muted-foreground"><MapPin className="h-3.5 w-3.5" /> {ev.where}</p>
                  </div>
                </div>
                <div className="mt-3 flex items-center justify-between gap-3 border-t border-[var(--border)] pt-3">
                  <span className="text-xs text-muted-foreground">{ev.spots}</span>
                  {going ? (
                    <Button type="button" size="sm" variant="outline" className="going-pill rounded-xl px-4 font-bold" onClick={() => toggleRsvp(ev.title)}>
                      <Check className="h-3.5 w-3.5" /> Going
                    </Button>
                  ) : (
                    <Button type="button" size="sm" variant="volt" className="rounded-xl px-5 font-bold" onClick={() => toggleRsvp(ev.title)}>
                      RSVP
                    </Button>
                  )}
                </div>
              </article>
            );
          })}
        </div>

        <section className="home-card flex items-center gap-3 p-4">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-[var(--secondary)] font-display text-lg font-bold text-[var(--home-calories)]" aria-hidden="true">{demoSponsor.initials}</span>
          <div className="min-w-0">
            <p className="eyebrow">Presented by</p>
            <p className="truncate font-display text-xl font-bold uppercase leading-tight">{demoSponsor.name}</p>
            <p className="text-xs text-muted-foreground">{demoSponsor.role}</p>
          </div>
        </section>
      </div>
    </AppShell>
  );
}
import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { Check } from "lucide-react";
import { toast } from "sonner";
import { AppShell, pageHead } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { demoEngagement, demoPrizes } from "@/lib/client-home-demo";

export const Route = createFileRoute("/_authenticated/client/prizes")({
  head: () => pageHead("Rewards", "Redeem Side Work points for merch and event perks."),
  component: ClientPrizes,
});

function ClientPrizes() {
  const [points, setPoints] = useState(demoEngagement.points);
  const [claimed, setClaimed] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(demoPrizes.map((p) => [p.id, !!p.claimed])),
  );

  function redeem(id: string, title: string, cost: number) {
    if (claimed[id] || points < cost) return;
    setPoints((p) => p - cost);
    setClaimed((prev) => ({ ...prev, [id]: true }));
    toast.success(`Redeemed ${title} (Demo)`);
  }

  return (
    <AppShell title="Rewards">
      <div className="space-y-4">
        <div className="flex items-center gap-2">
          <h2 className="font-display text-3xl font-bold uppercase tracking-wide">Rewards</h2>
          <span className="rounded-full border border-[var(--home-track)] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Demo</span>
        </div>

        <section className="home-card p-6 text-center">
          <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Your Points</p>
          <p className="mt-1 font-display text-5xl font-bold leading-none text-[var(--home-calories)] tabular">{points.toLocaleString("en-US")}</p>
          <p className="mt-2 text-xs text-muted-foreground">Earn points by completing workouts, logging meals, and attending events</p>
        </section>

        <div className="grid grid-cols-2 gap-3">
          {demoPrizes.map((prize) => {
            const isClaimed = !!claimed[prize.id];
            const short = prize.points - points;
            return (
              <article key={prize.id} className={`home-card flex flex-col items-center p-4 text-center ${isClaimed ? "opacity-75" : ""}`}>
                <span className="text-3xl" aria-hidden="true">{prize.emoji}</span>
                <h3 className="mt-2.5 text-sm font-bold leading-tight">{prize.title}</h3>
                <p className="mt-1 text-xs font-bold text-[var(--home-calories)] tabular">{prize.cost}</p>
                <div className="mt-3 w-full">
                  {isClaimed ? (
                    <span className="inline-flex items-center gap-1 text-xs font-bold text-[var(--home-carbs)]"><Check className="h-3.5 w-3.5" /> Claimed</span>
                  ) : short > 0 ? (
                    <span className="text-xs text-muted-foreground tabular">{short.toLocaleString("en-US")} more needed</span>
                  ) : (
                    <Button type="button" variant="volt" size="sm" className="w-full rounded-xl font-bold" onClick={() => redeem(prize.id, prize.title, prize.points)}>
                      Redeem
                    </Button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      </div>
    </AppShell>
  );
}
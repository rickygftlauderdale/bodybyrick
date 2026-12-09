import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { AppShell, pageHead } from "@/components/AppShell";
import { useMe } from "@/lib/me";
import { demoBarRankings, demoPlayerRankings, demoRankCategories, type RankCategory } from "@/lib/client-home-demo";

export const Route = createFileRoute("/_authenticated/client/rank")({
  head: () => pageHead("Stats", "Side Work member and bar leaderboards."),
  component: ClientRank,
});

function ClientRank() {
  const { data: me } = useMe();
  const [board, setBoard] = useState<"players" | "bars">("players");
  const [category, setCategory] = useState<RankCategory>("workouts");
  const firstName = (me?.name || "").split(/[\s@]+/).filter(Boolean)[0] || "You";
  const rows = board === "players" ? demoPlayerRankings[category] : demoBarRankings[category];

  return (
    <AppShell title="Stats">
      <div className="space-y-4">
        <div className="flex items-center gap-2">
          <h2 className="font-display text-3xl font-bold uppercase tracking-wide">Stats</h2>
          <span className="rounded-full border border-[var(--home-track)] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Demo</span>
        </div>

        <div className="grid grid-cols-2 gap-1 rounded-2xl bg-[var(--card)] p-1 border border-[var(--border)]">
          <button type="button" onClick={() => setBoard("players")} className={`rounded-xl py-2.5 font-display text-base font-bold uppercase tracking-wider transition ${board === "players" ? "bg-[var(--home-calories)] text-background" : "text-muted-foreground hover:text-foreground"}`}>
            🏃 Players
          </button>
          <button type="button" onClick={() => setBoard("bars")} className={`rounded-xl py-2.5 font-display text-base font-bold uppercase tracking-wider transition ${board === "bars" ? "bg-[var(--home-calories)] text-background" : "text-muted-foreground hover:text-foreground"}`}>
            🍺 Bars
          </button>
        </div>

        <div className="flex gap-2 overflow-x-auto pb-1">
          {demoRankCategories.map((c) => (
            <button key={c.id} type="button" onClick={() => setCategory(c.id)} className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-bold transition ${category === c.id ? "bg-[var(--home-calories)] text-background" : "bg-[var(--card)] text-muted-foreground border border-[var(--border)] hover:text-foreground"}`}>
              {c.label}
            </button>
          ))}
        </div>

        <div className="space-y-2.5">
          {rows.map((row) => {
            const medal = row.rank === 1 ? "rank-gold" : row.rank === 2 ? "rank-silver" : row.rank === 3 ? "rank-bronze" : "bg-[var(--secondary)] text-muted-foreground";
            return (
              <div key={`${board}-${category}-${row.rank}`} className={`home-card flex items-center gap-3 p-4 ${row.isYou ? "border-[var(--home-calories)]/60" : ""}`}>
                <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-full font-display text-sm font-bold ${medal}`}>{row.rank}</span>
                <span className="text-xl" aria-hidden="true">{row.emoji}</span>
                <div className="min-w-0 flex-1">
                  <p className={`truncate text-sm font-bold ${row.isYou ? "text-[var(--home-calories)]" : ""}`}>{row.isYou ? `${firstName} (You)` : row.name}</p>
                  <p className="truncate text-xs text-muted-foreground">{row.bar}</p>
                </div>
                <div className="shrink-0 text-right">
                  <p className={`font-display text-2xl font-bold leading-none tabular ${row.isYou ? "text-[var(--home-calories)]" : ""}`}>{row.value}</p>
                  <p className="mt-0.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">{row.unit}</p>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </AppShell>
  );
}
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Camera, ChevronRight, History, MessageCircle, Play, Utensils } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { AppShell, Loading, pageHead } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { useMe, todayISO } from "@/lib/me";
import { getDiary } from "@/lib/food-diary.functions";
import { totalNutrients, type Nutrients } from "@/lib/food-diary";
import { diaryProgress } from "@/lib/diary-progress";
import { dayStreak, goalLabel, uniqueDays, weeklyGoal } from "@/lib/client-home";
import { demoEngagement, demoEvents, demoFeed, demoPrizes, demoSponsor } from "@/lib/client-home-demo";
import { weekOf } from "@/lib/training";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/client/home")({
  head: () => pageHead("Home", "Your Side Work day at a glance: workouts, food and streak."),
  component: ClientHome,
});

type HomeWorkout = {
  id: string;
  scheduled_date: string;
  status: string;
  title: string | null;
  week: number | null;
  day: number | null;
  program_name: string | null;
  cover_url: string | null;
  client_blocks: { id: string; client_exercises: { id: string }[] }[];
};

const exerciseCount = (w: HomeWorkout) =>
  w.client_blocks.reduce((total, block) => total + (block.client_exercises?.length ?? 0), 0);

/** Marks owner-requested sample content so it is never read as a client's real result. */
function DemoTag() {
  return <span className="ml-2 rounded-full border border-[var(--home-track)] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Demo</span>;
}

function Ring({ progress, label, value, sub }: { progress: number | null; label: string; value: string; sub: string }) {
  const size = 116;
  const stroke = 9;
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const filled = progress === null ? 0 : Math.min(100, Math.max(0, progress));
  return (
    <div className="relative grid shrink-0 place-items-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true" className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke="var(--home-track)" strokeWidth={stroke} />
        <circle
          cx={size / 2} cy={size / 2} r={radius} fill="none" stroke="var(--home-calories)" strokeWidth={stroke}
          strokeLinecap="round" strokeDasharray={circumference}
          strokeDashoffset={circumference * (1 - filled / 100)}
        />
      </svg>
      <div className="absolute inset-0 grid place-items-center text-center">
        <div>
          <p className="font-display text-3xl font-bold tabular leading-none">{value}</p>
          <p className="mt-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{sub}</p>
        </div>
      </div>
      <span className="sr-only">{label}</span>
    </div>
  );
}

function Macro({ label, value, target, color }: { label: string; value: number | null; target: number | null; color: string }) {
  const shown = value === null ? "—" : Math.round(value);
  return (
    <div className="min-w-0">
      <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
        <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: color }} aria-hidden="true" />{label}
      </p>
      <p className="mt-0.5 font-display text-2xl font-bold tabular leading-none">{shown}<span className="text-sm">g</span></p>
      <p className="mt-1 text-[11px] text-muted-foreground tabular">{target === null ? "No target" : `${Math.round(target)}g target`}</p>
    </div>
  );
}

function ClientHome() {
  const { data: me } = useMe();
  const navigate = useNavigate();
  const readDiary = useServerFn(getDiary);
  const today = todayISO();
  const week = weekOf(today);

  const { data, isLoading } = useQuery({
    queryKey: ["client-home", me?.id, today],
    enabled: !!me,
    queryFn: async () => {
      if (!me) throw new Error("Sign in to see your dashboard.");
      const [w, s, d] = await Promise.all([
        supabase.from("client_workouts")
          .select("id, scheduled_date, status, title, week, day, program_name, cover_url, client_blocks(id, client_exercises(id))")
          .eq("client_id", me.id).gte("scheduled_date", week[0]).lte("scheduled_date", week[6]).order("scheduled_date"),
        supabase.from("workout_sessions").select("id, status, session_date, client_workout_id").eq("client_id", me.id),
        supabase.from("food_diary_entries").select("diary_date").eq("client_id", me.id),
      ]);
      if (w.error) throw w.error;
      if (s.error) throw s.error;
      if (d.error) throw d.error;
      return { workouts: (w.data ?? []) as unknown as HomeWorkout[], sessions: s.data ?? [], diaryRows: d.data ?? [] };
    },
  });

  const diary = useQuery({
    queryKey: ["client-home-diary", me?.id, today],
    enabled: !!me,
    queryFn: () => readDiary({ data: { clientId: me!.id, date: today } }),
  });

  const workouts = data?.workouts ?? [];
  const sessions = data?.sessions ?? [];
  const submitted = (w: HomeWorkout) =>
    w.status === "submitted" || sessions.some((s) => s.client_workout_id === w.id && s.status === "submitted");

  const streak = data
    ? dayStreak([
        ...uniqueDays(sessions.filter((s) => s.status === "submitted"), "session_date"),
        ...uniqueDays(data.diaryRows, "diary_date"),
      ], today)
    : 0;

  const goal = weeklyGoal(workouts.map((w) => ({ date: w.scheduled_date, done: submitted(w) })), week);
  const todays = workouts.filter((w) => w.scheduled_date === today);
  const next = todays.find((w) => !submitted(w)) ?? todays[0] ?? null;

  const totals: Nutrients = diary.data ? totalNutrients(diary.data.entries).values : { calories: null, protein: null, carbs: null, fat: null };
  const targets = diary.data?.targets ?? null;
  const calories = diaryProgress(totals.calories, targets?.calories ?? null);
  const firstName = (me?.name || "").split(/[\s@]+/).filter(Boolean)[0] || "there";

  async function start(w: HomeWorkout) {
    const existing = sessions.find((s) => s.client_workout_id === w.id);
    const id = existing?.id ?? (await (async () => {
      const { data: created, error } = await supabase.from("workout_sessions")
        .insert({ client_workout_id: w.id, name: w.title || `Week ${w.week} Day ${w.day}`, session_date: today })
        .select("id").single();
      if (error) { toast.error(error.message); return null; }
      return created.id;
    })());
    if (id) navigate({ to: "/client/workout/$sessionId", params: { sessionId: id } });
  }

  return (
    <AppShell title="Home">
      <div className="space-y-4">
        <section className="home-card p-5">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 className="font-display text-3xl font-bold uppercase leading-none">Hey {firstName} 👋</h2>
              <p className="mt-1 text-sm text-muted-foreground">Let's crush it today</p>
            </div>
            <div className="home-stat shrink-0 px-3 py-2 text-center">
              <p className="font-display text-2xl font-bold leading-none tabular">{streak}</p>
              <p className="mt-0.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">day streak</p>
            </div>
          </div>
        </section>

        <section className="home-card p-5">
          <p className="eyebrow">Weekly goal</p>
          <div className="mt-2 flex items-end justify-between gap-3">
            <p className="font-display text-4xl font-bold leading-none tabular">{goalLabel(goal.done, goal.target)}</p>
            <p className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">Workouts</p>
          </div>
          <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-[var(--home-track)]">
            <div className="h-full rounded-full bg-[var(--home-calories)]" style={{ width: `${goal.target === 0 ? 0 : Math.min(100, (goal.done / goal.target) * 100)}%` }} />
          </div>
        </section>

        <section className="home-card p-5">
          <p className="eyebrow">Today's nutrition</p>
          <div className="mt-3 flex flex-wrap items-center gap-5">
            <Ring progress={calories.progress} value={totals.calories === null ? "—" : String(Math.round(totals.calories))} sub={targets?.calories ? `of ${Math.round(targets.calories)}` : "cal"} label={`Calories: ${totals.calories === null ? "not available" : Math.round(totals.calories)} of ${targets?.calories ?? "no"} target`} />
            <div className="grid min-w-0 flex-1 grid-cols-3 gap-3">
              <Macro label="Protein" value={totals.protein} target={targets?.protein ?? null} color="var(--home-protein)" />
              <Macro label="Carbs" value={totals.carbs} target={targets?.carbs ?? null} color="var(--home-carbs)" />
              <Macro label="Fat" value={totals.fat} target={targets?.fat ?? null} color="var(--home-fat)" />
            </div>
          </div>
          {diary.isPending && <p role="status" className="mt-2 text-xs text-muted-foreground">Loading today's food…</p>}
          {!diary.isPending && (diary.data?.entries.length ?? 0) === 0 && <p className="mt-2 text-xs text-muted-foreground">Nothing logged yet today.</p>}
        </section>

        <section className="home-card p-5">
          <p className="eyebrow">Today's workout</p>
          {isLoading ? <Loading /> : next ? (
            <>
              <h3 className="mt-2 font-display text-2xl font-bold uppercase leading-tight">{next.title || `Week ${next.week} Day ${next.day}`}</h3>
              <p className="mt-1 text-sm text-muted-foreground">
                {next.program_name || "Program"} · {exerciseCount(next)} exercise{exerciseCount(next) === 1 ? "" : "s"}
                {submitted(next) ? " · submitted" : ""}
              </p>
              <Button variant="volt" size="lg" className="mt-4 w-full rounded-full" onClick={() => start(next)}>
                <Play /> {submitted(next) ? "View session" : "Start"}
              </Button>
            </>
          ) : <p className="mt-2 text-sm text-muted-foreground">No workout scheduled for today.</p>}
          <div className="mt-3 flex flex-wrap gap-2">
            <Button asChild variant="outline" size="sm"><Link to="/client">All training <ChevronRight /></Link></Button>
            <Button asChild variant="outline" size="sm"><Link to="/client/history">History</Link></Button>
          </div>
        </section>

        <section className="grid grid-cols-2 gap-3">
          <Button asChild variant="volt" className="h-auto flex-col items-start gap-1 rounded-xl p-4 text-left">
            <Link to="/client/diary"><Camera className="h-5 w-5" />Scan meal</Link>
          </Button>
          <Button asChild variant="outline" className="home-action h-auto flex-col items-start gap-1 rounded-xl p-4 text-left">
            <Link to="/client/diary"><Utensils className="h-5 w-5" />Food diary</Link>
          </Button>
          <Button asChild variant="outline" className="home-action h-auto flex-col items-start gap-1 rounded-xl p-4 text-left">
            <Link to="/client/history"><History className="h-5 w-5" />History</Link>
          </Button>
          <Button asChild variant="outline" className="home-action h-auto flex-col items-start gap-1 rounded-xl p-4 text-left">
            <Link to="/client/chat"><MessageCircle className="h-5 w-5" />Chat</Link>
          </Button>
        </section>

        <section className="home-card flex items-center gap-3 p-4">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-[var(--secondary)] font-display text-lg font-bold text-[var(--home-calories)]" aria-hidden="true">{demoSponsor.initials}</span>
          <div className="min-w-0">
            <p className="eyebrow">Presented by<DemoTag /></p>
            <p className="truncate font-display text-xl font-bold uppercase leading-tight">{demoSponsor.name}</p>
            <p className="text-xs text-muted-foreground">{demoSponsor.role}</p>
          </div>
        </section>

        <section className="home-card p-5">
          <div className="flex items-center justify-between gap-2">
            <p className="eyebrow">Points & rank<DemoTag /></p>
            <Link to="/client/rank" className="text-xs font-semibold text-[var(--home-calories)]">See all</Link>
          </div>
          <div className="mt-2 flex items-end justify-between gap-3">
            <p className="font-display text-4xl font-bold leading-none tabular">{demoEngagement.points.toLocaleString("en-US")}</p>
            <p className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">Rank #{demoEngagement.rank} {demoEngagement.rankNote}</p>
          </div>
        </section>

        <section className="home-card p-5">
          <div className="flex items-center justify-between gap-2">
            <p className="eyebrow">Next event<DemoTag /></p>
            <Link to="/client/events" className="text-xs font-semibold text-[var(--home-calories)]">See all</Link>
          </div>
          {demoEvents.slice(0, 2).map((event) => (
            <div key={event.title} className="mt-3 flex items-start gap-3 border-t border-[var(--border)] pt-3 first:border-0 first:pt-0">
              <span className="text-2xl" aria-hidden="true">{event.emoji}</span>
              <div className="min-w-0 flex-1">
                <p className="truncate font-display text-lg font-bold uppercase leading-tight">{event.title}</p>
                <p className="text-xs text-muted-foreground">{event.when} · {event.where}</p>
                <p className="text-xs text-muted-foreground">{event.spots}</p>
              </div>
              <span className="home-stat shrink-0 px-2 py-1 text-[10px] font-bold uppercase tracking-wider">{event.going ? "Going" : "RSVP"}</span>
            </div>
          ))}
        </section>

        <section className="home-card p-5">
          <div className="flex items-center justify-between gap-2">
            <p className="eyebrow">Community<DemoTag /></p>
            <Link to="/client/feed" className="text-xs font-semibold text-[var(--home-calories)]">See all</Link>
          </div>
          {demoFeed.slice(0, 2).map((post) => (
            <div key={post.author} className="mt-3 border-t border-[var(--border)] pt-3 first:border-0 first:pt-0">
              <p className="text-sm font-semibold"><span aria-hidden="true">{post.emoji} </span>{post.author}<span className="ml-2 text-xs font-normal text-muted-foreground">{post.when}</span></p>
              <p className="mt-1 text-sm text-muted-foreground">{post.text}</p>
              <p className="mt-1 text-xs text-muted-foreground tabular">{post.likes} likes · {post.comments} comments</p>
            </div>
          ))}
        </section>

        <section className="home-card p-5">
          <div className="flex items-center justify-between gap-2">
            <p className="eyebrow">Prizes<DemoTag /></p>
            <Link to="/client/prizes" className="text-xs font-semibold text-[var(--home-calories)]">See all</Link>
          </div>
          {demoPrizes.slice(0, 2).map((prize) => (
            <div key={prize.title} className="mt-3 flex items-center gap-3 border-t border-[var(--border)] pt-3 first:border-0 first:pt-0">
              <span className="text-2xl" aria-hidden="true">{prize.emoji}</span>
              <div className="min-w-0 flex-1">
                <p className="truncate font-display text-lg font-bold uppercase leading-tight">{prize.title}</p>
                <p className="text-xs text-muted-foreground">{prize.detail}</p>
              </div>
              <span className="shrink-0 font-display text-lg font-bold text-[var(--home-calories)] tabular">{prize.cost}</span>
            </div>
          ))}
        </section>
      </div>
    </AppShell>
  );
}

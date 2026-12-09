import { Link, Navigate, useNavigate, useRouterState } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { Bell, Dumbbell, Home, LayoutList, LogOut, History, BookOpen, User, MessageCircle, Utensils } from "lucide-react";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { useMe } from "@/lib/me";
import { cn } from "@/lib/utils";
import { sideWorkLogo as logo } from "@/lib/brand";
import { noCardTrialState } from "@/lib/billing";
import { useTrainingView } from "@/lib/use-training-view";
import { TrainingSwitch } from "./TrainingSwitch";

export function pageHead(title: string, description = "Side Work coaching workspace.") {
  return {
    meta: [
      { title: `${title} — Side Work` },
      { name: "description", content: description },
      { property: "og:title", content: `${title} — Side Work` },
      { property: "og:description", content: description },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  };
}

export function AppShell({ title, back, children }: { title: string; back?: ReactNode; children: ReactNode }) {
  const { data: me } = useMe();
  const { clientView } = useTrainingView();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const path = useRouterState({ select: s => s.location.pathname });
  const billingLocked = me?.role === "client" && !me.coachingAccess;
  const billingAllowed = ["/client/plans", "/me", "/notifications"].includes(path);
  const { data: unread = 0 } = useQuery({
    queryKey: ["unread", me?.id],
    enabled: !!me,
    refetchInterval: 30_000,
    queryFn: async () => {
      const { count } = await supabase
        .from("notifications")
        .select("id", { count: "exact", head: true })
        .is("read_at", null);
      return count ?? 0;
    },
  });

  async function signOut() {
    await qc.cancelQueries();
    qc.clear();
    await supabase.auth.signOut();
    navigate({ to: "/auth", replace: true });
  }

  const pending = me?.role === "client" && !["active", "leaving"].includes(me.linkStatus ?? "");
  const trial = noCardTrialState(me?.trialEndsAt);
  if (!pending && billingLocked && trial?.expired && !billingAllowed) return <Navigate to="/client/plans" replace />;
  const nav = pending
    ? []
    : me?.role === "coach" && !clientView
      ? [
          { to: "/coach", label: "Dashboard", icon: Home },
          { to: "/coach/templates", label: "Programs", icon: LayoutList },
          { to: "/library", label: "Library", icon: BookOpen },
        ]
      : billingLocked ? [
          { to: "/client/plans", label: "Plan", icon: LayoutList },
          { to: "/me", label: "Me", icon: User },
        ] : [
          { to: "/client/home", label: "Home", icon: Home },
          { to: "/client", label: "Training", icon: Dumbbell },
          { to: "/client/diary", label: "Food diary", icon: Utensils },
          { to: "/client/history", label: "History", icon: History },
          { to: "/client/chat", label: "Chat", icon: MessageCircle },
          { to: "/library", label: "Library", icon: BookOpen },
          { to: "/me", label: "Me", icon: User },
        ];

  const client = clientView;
  const initials = (me?.name || me?.email || "Me").split(/[\s@]+/).filter(Boolean).slice(0, 2).map(part => part[0]).join("").toUpperCase();
  return (
    <div className={cn("min-h-screen pb-[calc(6rem+env(safe-area-inset-bottom))]", client && "client-theme", client && path === "/client/home" && "home-theme", client && path.startsWith("/client/workout/") && "client-logger")}>
      <header className="sticky top-0 z-20 border-b bg-background/90 pt-[env(safe-area-inset-top)] backdrop-blur">
        <div className="mx-auto flex h-14 max-w-3xl items-center gap-2 px-4">
          {back}
          {client && <img src={logo} alt="Side Work" className="h-8 w-8 rounded-lg object-cover" />}
          <h1 className="truncate text-2xl font-bold">{title}</h1>
          <div className="ml-auto flex items-center gap-1">
            <TrainingSwitch />
            <Button asChild variant="ghost" size="icon"><Link to="/me" aria-label="My profile" title="My profile"><User className="h-5 w-5" /></Link></Button>
            <Link to="/notifications" className="relative grid h-10 w-10 place-items-center rounded-full hover:bg-secondary" aria-label="Notifications">
              <Bell className="h-5 w-5" />
              {unread > 0 && (
                <span className="absolute right-1 top-1 grid h-4 min-w-4 place-items-center rounded-full bg-destructive px-1 text-[10px] font-bold text-destructive-foreground">
                  {unread}
                </span>
              )}
            </Link>
            <Button variant="ghost" size="icon" onClick={signOut} aria-label="Sign out" title="Sign out">
              <LogOut className="h-5 w-5" />
            </Button>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-3xl px-4 py-5">
        {!pending && me?.role === "client" && trial && me.noCardTrialBanner && <section role="status" className="trial-banner mb-4 flex flex-wrap items-center justify-between gap-3 border-y border-primary/40 bg-primary/10 p-3 text-sm"><p className="min-w-0 flex-1">{trial.expired ? "Your free trial has ended — add a card to continue after your free trial." : `Free trial: ${trial.daysLeft} days left — no card needed`}</p><Button asChild size="sm"><Link to="/client/plans">{trial.expired ? "Add card to continue" : "Add card (optional)"}</Link></Button></section>}
        {!me ? <Loading /> : pending ? me.linkStatus === "pending" ? <PendingNotice /> : <Empty>This account is no longer active. Please contact Coach Rick.</Empty> : billingLocked && !billingAllowed ? <section className="py-8 text-center"><h2 className="text-3xl font-bold">Choose your plan</h2><p className="my-4 text-muted-foreground">Choose a plan and complete checkout to unlock your workouts. Already paid Rick directly? Ask him to enable your access.</p><Button asChild><Link to="/client/plans">Plan & billing</Link></Button></section> : children}
      </main>
      <nav className="client-tabs fixed inset-x-0 bottom-0 z-20 border-t bg-ink pb-[env(safe-area-inset-bottom)] text-ink-foreground">
        <div className="mx-auto flex max-w-3xl">
          {nav.map((n) => (
            <Link
              key={n.to}
              to={n.to}
              activeOptions={{ exact: ["/coach", "/client", "/client/home"].includes(n.to) }}
              className="flex flex-1 flex-col items-center min-w-0 gap-0.5 px-0.5 py-2.5 text-[10px] font-semibold uppercase tracking-tight opacity-60 sm:text-[11px] sm:tracking-wider"
              activeProps={{ className: "!opacity-100 text-volt" }}
            >
              {client && n.label === "Me" ? <span className="grid h-5 w-5 place-items-center rounded-full bg-secondary text-[9px] font-bold" aria-hidden="true">{initials}</span> : <n.icon className="h-5 w-5" />}
              {n.label}
            </Link>
          ))}
        </div>
      </nav>
    </div>
  );
}

export function Section({ title, action, children, className }: { title: string; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cn("mb-7", className)}>
      <div className="mb-2 flex items-center justify-between">
        <h2 className="text-xl font-bold">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="rounded-xl border border-dashed p-5 text-center text-sm text-muted-foreground">{children}</div>;
}

export function Loading() {
  return <div className="py-10 text-center text-sm text-muted-foreground">Loading…</div>;
}

export function PendingNotice() {
  return (
    <div className="mx-auto max-w-sm rounded-2xl border bg-card p-6 text-center">
      <div className="font-display text-2xl font-bold uppercase">Almost there</div>
      <p className="mt-2 text-sm text-muted-foreground">
        Coach Rick needs to approve your account. You'll get a notification here as soon as you're in. After approval, choose a plan and complete checkout to start training.
      </p>
    </div>
  );
}

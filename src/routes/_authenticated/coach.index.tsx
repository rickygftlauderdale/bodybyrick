import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { QRCodeCanvas } from "qrcode.react";
import { toast } from "sonner";
import { ChevronRight, Copy, Download, Share2, UserPlus } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { AppShell, Empty, Loading, Section, pageHead } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { billingFlag, verifiedSubscriptionAccess, type CheckoutMode } from "@/lib/billing";
import { BillingBadge, paymentsEnv } from "@/components/Billing";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { decideClient, getShareLink, inviteClient, updateShareLink, undoClientRemoval } from "@/lib/coach.functions";
import { checkClientRemovals } from "@/lib/client-access.functions";
import { checkinDue, fmtDate, todayISO, useMe } from "@/lib/me";
import { currentBoardRows, workoutCounts } from "@/lib/coach-dashboard";
import { freeTrialJoinUrl, inviteJoinUrl } from "@/lib/coach-invite";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { RICK_ID, selfClientName } from "@/lib/self-training";

export const Route = createFileRoute("/_authenticated/coach/")({
  head: () => pageHead("Coach dashboard"),
  component: CoachDashboard,
});

function useDashboard(coachId?: string) {
  const checkRemovals = useServerFn(checkClientRemovals);
  return useQuery({
    queryKey: ["coach-dashboard", coachId],
    enabled: !!coachId,
    refetchInterval: 30_000,
    queryFn: async () => {
      if (!coachId) throw new Error("Sign in to view clients.");
      await checkRemovals();
      const [links, assignments, sessions, checkins] = await Promise.all([
        supabase.from("coach_clients").select("client_id, checkin_interval_weeks, status, ends_at, trial_ends_at").eq("coach_id", coachId),
        supabase
          .from("client_workouts")
          .select("id, client_id, scheduled_date, status, title, week, day")
          .eq("coach_id", coachId)
          .eq("status", "assigned")
          .order("scheduled_date"),
        supabase
          .from("workout_sessions")
          .select("id, client_id, name, session_date, status, coach_feedback, submitted_at")
          .eq("status", "submitted")
          .order("submitted_at", { ascending: false })
          .limit(30),
        supabase.from("checkins").select("id, client_id, created_at, coach_reply").order("created_at", { ascending: false }),
      ]);
      const ids = (links.data ?? []).map((l) => l.client_id);
      const [{ data: profiles }, { data: subs }, { data: liveSubs }, { data: exceptions }, { data: diary }] = ids.length
        ? await Promise.all([
            supabase.from("profiles").select("id, full_name, email").in("id", ids),
            supabase.from("subscriptions").select("user_id, status, current_period_end, cancel_at, created_at").in("user_id", ids).eq("environment", paymentsEnv()).order("created_at", { ascending: false }),
            supabase.from("subscriptions").select("*").in("user_id", ids).eq("environment", "live"),
            supabase.from("client_billing_exceptions").select("client_id").in("client_id", ids),
            supabase.from("food_diary_entries").select("client_id, diary_date").in("client_id", ids).order("diary_date", { ascending: false }),
          ])
        : [{ data: [] }, { data: [] }, { data: [] }, { data: [] }, { data: [] }];
      const names = Object.fromEntries((profiles ?? []).map((p) => [p.id, selfClientName(p.id, p.full_name || p.email)]));
      const billing: Record<string, ReturnType<typeof billingFlag>> = {};
      for (const id of ids) billing[id] = billingFlag((subs ?? []).find((s) => s.user_id === id));
      const covered = Object.fromEntries(ids.map(id => [id, !!exceptions?.some(e => e.client_id === id) || !!liveSubs?.some(s => s.user_id === id && verifiedSubscriptionAccess(s))]));
      const all = links.data ?? [];
      return { pending: all.filter((l) => l.status === "pending" && l.client_id !== RICK_ID), links: all.filter((l) => ["active", "leaving"].includes(l.status)), allAssignments: assignments.data ?? [], allCheckins: checkins.data ?? [], diary: diary ?? [], assignments: currentBoardRows(assignments.data ?? [], all), sessions: currentBoardRows(sessions.data ?? [], all), checkins: currentBoardRows(checkins.data ?? [], all), names, billing, covered };
    },
  });
}

function CoachDashboard() {
  const { data: me } = useMe();
  const { data, isLoading } = useDashboard(me?.id);
  const today = todayISO();

  if (isLoading || !data) return <AppShell title="Dashboard"><Loading /></AppShell>;
  const { names } = data;
  const needsFeedback = data.sessions.filter((s) => !s.coach_feedback);
  const notSubmitted = data.assignments.filter((a) => a.scheduled_date <= today);
  const upcoming = data.assignments.filter((a) => a.scheduled_date > today);
  const unreplied = data.checkins.filter((c) => !c.coach_reply);

  return (
    <AppShell title="Dashboard">
      <Tabs defaultValue="clients"><TabsList className="mb-5 grid w-full grid-cols-2"><TabsTrigger value="clients">Clients</TabsTrigger><TabsTrigger value="inbox">Inbox</TabsTrigger></TabsList>
      <TabsContent value="clients">
      {me?.role === "coach" && <FreeTrialQrCard />}
      <Section title="Clients" action={<div className="flex gap-2"><ShareLinkDialog /><InviteDialog /></div>}>
        {data.links.length === 0 ? <Empty>Invite your first client to get started.</Empty> : (
          <List>
            {data.links.map((l) => {
              const last = data.allCheckins.find((c) => c.client_id === l.client_id);
              const counts = workoutCounts(data.allAssignments, l.client_id, today);
              const diary = data.diary.find(d => d.client_id === l.client_id);
              const due = checkinDue(last?.created_at ?? null, l.checkin_interval_weeks);
              return (
                <li key={l.client_id}>
                <Link to="/coach/clients/$clientId" params={{ clientId: l.client_id }} className="flex flex-wrap items-center justify-between gap-2 p-3">
                  <div className="min-w-0 flex-1"><span className="font-semibold">{names[l.client_id] ?? "Client"}</span><p className="mt-1 text-xs text-muted-foreground">{counts.today} due today · {counts.overdue} overdue</p><p className="mt-1 text-xs text-muted-foreground">{diary ? `Diary ${fmtDate(diary.diary_date)}` : "No diary yet"} · {last ? `Check-in ${fmtDate(last.created_at)}` : "No check-in yet"}</p></div>
                  {l.client_id !== RICK_ID && (l.status === "leaving" ? <Badge variant="outline">Leaving on {fmtDate(l.ends_at)}</Badge> : <BillingBadge flag={data.billing[l.client_id]} trialEndsAt={l.trial_ends_at} covered={data.covered[l.client_id]} />)}
                </Link>
                {l.client_id !== RICK_ID && l.status === "leaving" && <UndoRemoval clientId={l.client_id} />}
                {l.client_id !== RICK_ID && <div className="px-3 pb-3 text-xs text-muted-foreground">Check-in every {l.checkin_interval_weeks === 2 ? "2 weeks" : "week"}{due.due ? " · Check-in due" : ""}</div>}
                </li>
              );
            })}
          </List>
        )}
      </Section>

      </TabsContent><TabsContent value="inbox">
      <div className="mb-6 grid grid-cols-3 gap-2">
        <Stat n={needsFeedback.length} label="To review" />
        <Stat n={notSubmitted.length} label="Not submitted" />
        <Stat n={unreplied.length} label="Check-ins" />
      </div>
      <p className="mb-6 text-xs text-muted-foreground">
        Submitted sessions are what clients report — use them for coaching, not as proof the workout happened.
      </p>

      {data.pending.length > 0 && <PendingRequests pending={data.pending} names={names} />}

      <Section title="Submitted — needs feedback">
        {needsFeedback.length === 0 ? <Empty>All caught up.</Empty> : (
          <List>
            {needsFeedback.map((s) => (
              <Row key={s.id} to="/coach/sessions/$sessionId" params={{ sessionId: s.id }}
                title={`${names[s.client_id] ?? "Client"} · ${s.name}`} sub={`Submitted ${fmtDate(s.submitted_at)}`} />
            ))}
          </List>
        )}
      </Section>

      <Section title="Not yet submitted">
        {notSubmitted.length === 0 ? <Empty>Nothing outstanding.</Empty> : (
          <List>
            {notSubmitted.map((a) => (
              <Row key={a.id} to="/coach/clients/$clientId" params={{ clientId: a.client_id }}
                title={`${names[a.client_id] ?? "Client"} · ${a.title || `Week ${a.week} Day ${a.day}`}`}
                sub={fmtDate(a.scheduled_date)}
                badge={a.scheduled_date < today ? <Badge variant="destructive">Overdue</Badge> : <Badge>Today</Badge>} />
            ))}
          </List>
        )}
      </Section>

      <Section title="Upcoming assigned">
        {upcoming.length === 0 ? <Empty>No upcoming workouts.</Empty> : (
          <List>
            {upcoming.map((a) => (
              <Row key={a.id} to="/coach/clients/$clientId" params={{ clientId: a.client_id }}
                title={`${names[a.client_id] ?? "Client"} · ${a.title || `Week ${a.week} Day ${a.day}`}`} sub={fmtDate(a.scheduled_date)} />
            ))}
          </List>
        )}
      </Section>
      </TabsContent></Tabs>
    </AppShell>
  );
}

function UndoRemoval({ clientId }: { clientId: string }) {
  const undo = useServerFn(undoClientRemoval);
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  return <Button className="mx-3 mb-2" variant="outline" size="sm" disabled={busy} onClick={async () => {
    setBusy(true);
    try {
      const result = await undo({ data: { clientId } });
      if ("error" in result) throw new Error(result.error);
      toast.success("Removal undone — their plan will continue");
      await qc.invalidateQueries({ queryKey: ["coach-dashboard"] });
    } catch (error) { toast.error(error instanceof Error ? error.message : "Could not undo removal."); }
    finally { setBusy(false); }
  }}>Undo removal</Button>;
}

function Stat({ n, label }: { n: number; label: string }) {
  return (
    <div className="rounded-xl bg-ink p-3 text-ink-foreground">
      <div className="font-display text-4xl font-extrabold text-volt tabular">{n}</div>
      <div className="text-[11px] font-semibold uppercase tracking-wider opacity-70">{label}</div>
    </div>
  );
}

function List({ children }: { children: React.ReactNode }) {
  return <ul className="divide-y overflow-hidden rounded-xl border bg-card">{children}</ul>;
}

function Row(props: { to: any; params: any; title: string; sub?: string; badge?: React.ReactNode }) {
  return (
    <li>
      <Link to={props.to} params={props.params} className="flex items-center gap-3 p-3 active:bg-secondary">
        <div className="min-w-0 flex-1">
          <div className="truncate font-semibold">{props.title}</div>
          {props.sub && <div className="text-xs text-muted-foreground">{props.sub}</div>}
        </div>
        {props.badge}
        <ChevronRight className="h-4 w-4 text-muted-foreground" />
      </Link>
    </li>
  );
}

function FreeTrialQrCard() {
  const share = useServerFn(getShareLink);
  const qrContainer = useRef<HTMLDivElement>(null);
  const { data, isLoading, isError } = useQuery({
    queryKey: ["coach-share-link"],
    queryFn: () => share(),
  });
  const link = data ? freeTrialJoinUrl(data.code) : "";

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(link);
      toast.success("Free-trial link copied.");
    } catch {
      toast.error("Couldn't copy. Long-press the link to copy it.");
    }
  }

  function downloadPng() {
    const canvas = qrContainer.current?.querySelector("canvas");
    if (!canvas) {
      toast.error("The QR code isn't ready yet.");
      return;
    }
    try {
      const anchor = document.createElement("a");
      anchor.href = canvas.toDataURL("image/png");
      anchor.download = "body-by-rick-free-trial.png";
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      toast.success("QR code downloaded.");
    } catch {
      toast.error("Couldn't download the QR code.");
    }
  }

  return (
    <Section title="Free trial: scan to join">
      <div className="rounded-xl border bg-card p-4">
        {isLoading ? (
          <p className="text-sm text-muted-foreground">Loading your free-trial QR code…</p>
        ) : isError || !data ? (
          <p className="text-sm text-muted-foreground">Your invite link couldn't be loaded. Try again shortly.</p>
        ) : !data.active ? (
          <p className="text-sm text-muted-foreground">Your invite link is off. Use the Share link control below to turn it back on.</p>
        ) : (
          <div className="flex flex-col items-center gap-4 sm:flex-row sm:items-start">
            <div ref={qrContainer} className="shrink-0 overflow-hidden rounded-lg">
              <QRCodeCanvas
                value={link}
                size={256}
                marginSize={4}
                level="M"
                className="block h-40 w-40"
                title="Free-trial sign-up QR code"
                data-testid="free-trial-qr"
              />
            </div>
            <div className="w-full min-w-0 flex-1 space-y-3">
              <p className="text-sm text-muted-foreground">New clients can scan this code to start their 14-day free trial. No card needed.</p>
              <p className="break-all font-mono text-xs">{link}</p>
              <div className="grid grid-cols-2 gap-2">
                <Button variant="outline" onClick={copyLink}><Copy />Copy</Button>
                <Button variant="outline" onClick={downloadPng}><Download />Download PNG</Button>
              </div>
            </div>
          </div>
        )}
      </div>
    </Section>
  );
}

function ShareLinkDialog() {
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<CheckoutMode>("trial");
  const share = useServerFn(getShareLink);
  const update = useServerFn(updateShareLink);
  const qc = useQueryClient();
  const { data, isLoading } = useQuery({
    queryKey: ["coach-share-link"],
    enabled: open,
    queryFn: () => share(),
  });

  const link = data ? inviteJoinUrl(data.code, mode) : "";
  const message = link ? `Train with me! ${mode === "trial" ? "Start your 14-day free trial now. No card needed." : "Choose a monthly plan and pay now without a trial after approval."} ${link}` : "";

  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
      toast.success("Link copied — paste it into a text message.");
    } catch {
      toast.error("Couldn't copy. Long-press the link to copy it.");
    }
  }

  function change(action: "disable" | "enable" | "regenerate") {
    return async () => {
      try {
        await update({ data: { action } });
        qc.invalidateQueries({ queryKey: ["coach-share-link"] });
        toast.success(action === "regenerate" ? "New link created." : action === "enable" ? "Link is on." : "Link is off.");
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Couldn't update the link.");
      }
    };
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" variant="outline"><Share2 /> Share link</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader><DialogTitle>Invite by text</DialogTitle></DialogHeader>
        {isLoading || !data ? (
          <p className="py-4 text-sm text-muted-foreground">Loading your link…</p>
        ) : (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-2" role="group" aria-label="Invite offer">
              <Button variant={mode === "trial" ? "default" : "outline"} aria-pressed={mode === "trial"} onClick={() => setMode("trial")}>14-day trial</Button>
              <Button variant={mode === "pay_now" ? "default" : "outline"} aria-pressed={mode === "pay_now"} onClick={() => setMode("pay_now")}>Pay now</Button>
            </div>
            <p className="text-xs text-muted-foreground">{mode === "trial" ? "Eligible new clients start 14 days free immediately. No card needed. You can remove them from their client page." : "New clients need your approval first. The first monthly payment is due at checkout, with no free trial."} Existing clients sign in with their current account.</p>
            <div className="rounded-xl border bg-secondary p-3 text-xs break-all font-mono">{link}</div>
            <div className="grid grid-cols-3 gap-2">
              <Button onClick={copy}>Copy</Button>
              <Button variant="outline" asChild>
                <a href={`sms:?&body=${encodeURIComponent(message)}`}>Text</a>
              </Button>
              <Button variant="outline" asChild>
                <a href={`https://wa.me/?text=${encodeURIComponent(message)}`} target="_blank" rel="noreferrer">WhatsApp</a>
              </Button>
            </div>
            <div className="flex gap-2 pt-2">
              {data.active ? (
                <Button variant="outline" className="flex-1" onClick={change("disable")}>Turn off link</Button>
              ) : (
                <Button variant="outline" className="flex-1" onClick={change("enable")}>Turn back on</Button>
              )}
              <Button variant="outline" className="flex-1" onClick={change("regenerate")}>Make a new link</Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

function InviteDialog() {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const invite = useServerFn(inviteClient);
  const qc = useQueryClient();

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" variant="volt"><UserPlus /> Invite</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader><DialogTitle>Invite a client</DialogTitle></DialogHeader>
        <form
          className="space-y-3"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            try {
              await invite({ data: { name, email, redirectTo: window.location.origin } });
              toast.success(`Invite sent to ${email}`);
              setOpen(false); setName(""); setEmail("");
              qc.invalidateQueries({ queryKey: ["coach-dashboard"] });
            } catch (err) {
              toast.error(err instanceof Error ? err.message : "Invite failed");
            } finally {
              setBusy(false);
            }
          }}
        >
          <div className="space-y-1.5"><Label>Name</Label><Input value={name} onChange={(e) => setName(e.target.value)} required /></div>
          <div className="space-y-1.5"><Label>Email</Label><Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required /></div>
          <p className="text-xs text-muted-foreground">They'll get an email link to set a password and join as your client.</p>
          <Button type="submit" className="w-full" disabled={busy}>{busy ? "Sending…" : "Send invite"}</Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function PendingRequests({ pending, names }: { pending: { client_id: string }[]; names: Record<string, string> }) {
  const decide = useServerFn(decideClient);
  const qc = useQueryClient();
  const [busy, setBusy] = useState<string | null>(null);
  async function act(clientId: string, approve: boolean) {
    if (!approve && !confirm("Decline this sign-up? They won't be able to sign in.")) return;
    setBusy(clientId);
    try {
      await decide({ data: { clientId, approve } });
      toast.success(approve ? "Approved — their app is unlocked" : "Declined");
      qc.invalidateQueries({ queryKey: ["coach-dashboard"] });
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(null);
    }
  }
  return (
    <Section title="Pending requests">
      <ul className="divide-y rounded-xl border border-volt/40 bg-card">
        {pending.map((p) => (
          <li key={p.client_id} className="flex items-center gap-2 p-3">
            <span className="min-w-0 flex-1 truncate font-semibold">{names[p.client_id] ?? "New sign-up"}</span>
            <Button size="sm" variant="ghost" disabled={busy === p.client_id} onClick={() => act(p.client_id, false)}>Decline</Button>
            <Button size="sm" variant="volt" disabled={busy === p.client_id} onClick={() => act(p.client_id, true)}>Approve</Button>
          </li>
        ))}
      </ul>
    </Section>
  );
}

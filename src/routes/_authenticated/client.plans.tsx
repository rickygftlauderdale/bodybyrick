import { displaySystemCopy } from "@/lib/display-copy";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { AppShell, Empty, Loading, Section, pageHead } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { EmbeddedPay, PaymentTestModeBanner, paymentsEnv } from "@/components/Billing";
import { PLANS, TRIAL_DAYS, noCardTrialOptions, planName, checkoutMode, type CheckoutMode } from "@/lib/billing";
import { getStripeEnvironment } from "@/lib/stripe";
import { fmtDate, useMe } from "@/lib/me";
import { TutorialWelcome } from "@/components/Tutorial";
import { cancelPlan, changePlan, createPlanCheckout, createSessionOfferCheckout, keepPlan, openBillingPortal } from "@/lib/payments.functions";

export const Route = createFileRoute("/_authenticated/client/plans")({
  head: () => pageHead("Your plan"),
  validateSearch: (s: Record<string, unknown>): { checkout?: string | undefined; mode?: CheckoutMode | undefined } => ({ checkout: typeof s["checkout"] === "string" ? s["checkout"] : undefined, mode: checkoutMode(s["mode"]) }),
  component: PlansPage,
});

const LIVE = ["active", "trialing", "past_due", "unpaid", "incomplete", "paused"];

function PlansPage() {
  const { data: me } = useMe();
  const { checkout, mode } = Route.useSearch();
  const [selectedMode, setSelectedMode] = useState<CheckoutMode>(checkoutMode(mode));
  useEffect(() => { setSelectedMode(checkoutMode(mode)); }, [mode]);
  const qc = useQueryClient();
  const [pay, setPay] = useState<null | { key: string; fetch: () => Promise<string> }>(null);
  const [busy, setBusy] = useState(false);
  const startPlan = useServerFn(createPlanCheckout);
  const payOffer = useServerFn(createSessionOfferCheckout);
  const cancel = useServerFn(cancelPlan);
  const keep = useServerFn(keepPlan);
  const change = useServerFn(changePlan);
  const portal = useServerFn(openBillingPortal);

  const { data, isLoading } = useQuery({
    queryKey: ["my-billing", me?.id],
    enabled: !!me,
    refetchInterval: checkout ? 3000 : false,
    queryFn: async () => {
      if (!me) throw new Error("Sign in to view your plan.");
      const env = paymentsEnv();
      const [s, r] = await Promise.all([
        supabase.from("subscriptions").select("*").eq("user_id", me.id).eq("environment", env).order("created_at", { ascending: false }),
        supabase.from("payment_requests").select("*").eq("client_id", me.id).order("created_at", { ascending: false }),
      ]);
      return { subs: s.data ?? [], offers: r.data ?? [] };
    },
  });
  useEffect(() => { if (checkout) { toast.info("Checking your payment or trial confirmation…"); qc.invalidateQueries({ queryKey: ["me"] }); } }, [checkout, qc]);
  useEffect(() => { if (data?.subs.some(s => s.checkout_verified)) qc.invalidateQueries({ queryKey: ["me"] }); }, [data, qc]);

  if (isLoading || !data) return <AppShell title="Your plan"><Loading /></AppShell>;
  const sub = data.subs.find((s) => LIVE.includes(s.status)) ?? null;
  const usedTrial = data.subs.length > 0;
  const remainingTrial = noCardTrialOptions(selectedMode, !usedTrial, me?.trialEndsAt).trial_end;
  const returnUrl = `${window.location.origin}/client/plans?checkout=done`;
  const refresh = () => qc.invalidateQueries({ queryKey: ["my-billing"] });

  async function run<T>(fn: () => Promise<T | { error: string }>, ok: string) {
    setBusy(true);
    try {
      const r = await fn();
      if (r && typeof r === "object" && "error" in r) throw new Error(displaySystemCopy(r.error));
      toast.success(ok);
      setTimeout(refresh, 1500);
    } catch (e) { toast.error(displaySystemCopy((e as Error).message)); } finally { setBusy(false); }
  }

  if (pay) {
    return (
      <AppShell title="Checkout">
        <PaymentTestModeBanner />
        <Button variant="ghost" className="mb-3" onClick={() => setPay(null)}>← Back to plans</Button>
        <EmbeddedPay key={pay.key} fetchClientSecret={pay.fetch} />
      </AppShell>
    );
  }

  const secret = (r: { clientSecret: string } | { error: string }) => {
    if ("error" in r) throw new Error(displaySystemCopy(r.error));
    return r.clientSecret;
  };
  const pendingOffers = data.offers.filter((o) => o.status === "pending");

  return (
    <AppShell title="Your plan">
      <TutorialWelcome role={me?.role} />
      <PaymentTestModeBanner />
      {me?.coachingAccess && <p className="mb-4 text-sm text-primary">Your coaching access is enabled.</p>}
      {!me?.coachingAccess && <p className="mb-4 text-sm text-muted-foreground">Choose a plan and complete checkout to unlock your workouts. Your account and workout history are kept.</p>}
      {sub && (
        <Section title="Current plan">
          <div className="rounded-xl border bg-card p-4">
            <div className="flex items-center gap-2">
              <div className="text-xl font-bold">{planName(sub.price_id)}</div>
              {sub.status === "trialing" && <Badge variant="secondary">Free trial</Badge>}
              {["past_due", "unpaid", "incomplete"].includes(sub.status) && <Badge variant="destructive">Payment failed</Badge>}
            </div>
            <p className="mt-1 text-sm text-muted-foreground">
              {sub.cancel_at
                ? `Ends ${fmtDate(sub.cancel_at)}. Your last bill only covers the days up to then.`
                : sub.status === "trialing"
                  ? `Trial ends ${fmtDate(sub.trial_end)} — your first monthly payment is scheduled then.`
                  : `Renews ${fmtDate(sub.current_period_end)}.`}
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              {sub.cancel_at ? (
                <Button disabled={busy} onClick={() => run(() => keep({ data: { environment: getStripeEnvironment() } }), "Your plan will continue")}>Keep my plan</Button>
              ) : (
                <Button variant="outline" disabled={busy}
                  onClick={() => {
                    const msg = sub.status === "trialing"
                      ? "Cancel your trial? You won't be charged."
                      : "Cancel with 30 days' notice? You'll be billed only for the days until then.";
                    if (confirm(msg)) run(() => cancel({ data: { environment: getStripeEnvironment() } }), "Cancellation scheduled");
                  }}>Cancel plan</Button>
              )}
              <Button variant="ghost" disabled={busy}
                onClick={async () => {
                  const r = await portal({ data: { environment: getStripeEnvironment(), returnUrl: window.location.href } });
                  if ("error" in r) return void toast.error(displaySystemCopy(r.error));
                  window.open(r.url, "_blank");
                }}>Update card & receipts</Button>
            </div>
          </div>
        </Section>
      )}

      {pendingOffers.length > 0 && (
        <Section title="In-person session offers">
          <div className="space-y-2">
            {pendingOffers.map((o) => (
              <div key={o.id} className="flex items-center gap-3 rounded-xl border bg-card p-4">
                <div className="flex-1">
                  <div className="font-semibold">{o.sessions} in-person session{o.sessions > 1 ? "s" : ""}</div>
                  <div className="text-sm text-muted-foreground">${(o.amount_cents / 100).toFixed(2)}{o.note ? ` · ${o.note}` : ""}</div>
                </div>
                <Button onClick={() => setPay({ key: o.id, fetch: async () => secret(await payOffer({ data: { requestId: o.id, returnUrl, environment: getStripeEnvironment() } })) })}>Pay</Button>
              </div>
            ))}
          </div>
        </Section>
      )}

      <Section title={sub ? "Switch plan" : "Choose a plan"}>
        {!sub && !usedTrial && !me?.trialEndsAt && <div className="mb-3">
          <div className="mb-3 grid grid-cols-2 gap-2" role="group" aria-label="Payment start">
            <Button variant={selectedMode === "trial" ? "default" : "outline"} aria-pressed={selectedMode === "trial"} onClick={() => setSelectedMode("trial")}>{TRIAL_DAYS}-day trial</Button>
            <Button variant={selectedMode === "pay_now" ? "default" : "outline"} aria-pressed={selectedMode === "pay_now"} onClick={() => setSelectedMode("pay_now")}>Pay now</Button>
          </div>
          <p className="text-sm text-muted-foreground">{selectedMode === "trial" ? `Eligible new trial-link signups start ${TRIAL_DAYS} days free immediately, with no card needed. Choose a plan to continue after your free trial. The trial covers online coaching only.` : "No free trial. Your first monthly payment is due at checkout, then renews monthly. Cancellation requires 30 days’ notice."}</p>
          <p className="mt-2 text-sm font-semibold text-primary">Cancel at any time!</p>
        </div>}
        {!sub && me?.trialEndsAt && <p className="mb-3 text-sm text-muted-foreground">{remainingTrial ? `No card needed during your free trial. If you choose checkout now, your first charge is on ${fmtDate(me.trialEndsAt)}. This keeps your original trial deadline, not another 14 days.` : "Checkout is for continued training after your free trial. If you choose checkout now, your first monthly payment is due immediately because fewer than 48 hours remain or your trial has ended. There is no second free trial."}</p>}
        <div className="space-y-3">
          {PLANS.map((p) => {
            const current = sub?.price_id === p.priceId;
            return (
              <div key={p.priceId} className="rounded-xl border bg-card p-4">
                <div className="flex items-baseline justify-between">
                  <div className="text-xl font-bold">{p.name}</div>
                  <div className="text-xl font-bold text-primary">${p.price}<span className="text-sm text-muted-foreground">/mo</span></div>
                </div>
                <p className="mt-1 text-sm text-muted-foreground">{p.blurb}</p>
                <div className="mt-3">
                  {current ? <Badge>Your plan</Badge> : sub ? (
                    <Button variant="outline" disabled={busy}
                      onClick={() => { if (confirm(`Switch to ${p.name}? The new price starts at your next renewal.`)) run(() => change({ data: { priceId: p.priceId, environment: getStripeEnvironment() } }), "Plan switched"); }}>
                      Switch to this plan
                    </Button>
                  ) : (
                    <Button onClick={() => setPay({ key: `${p.priceId}-${selectedMode}`, fetch: async () => secret(await startPlan({ data: { priceId: p.priceId, mode: usedTrial ? "pay_now" : selectedMode, returnUrl, environment: getStripeEnvironment() } })) })}>
                      {me?.trialEndsAt ? remainingTrial ? "Choose plan for after trial" : `Pay $${p.price} & continue` : usedTrial || selectedMode === "pay_now" ? `Pay $${p.price} & join now` : "Choose plan for after trial"}
                    </Button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
        <p className="mt-3 text-center text-sm font-semibold text-primary">Cancel at any time!</p>
      </Section>
      {data.offers.some((o) => o.status === "paid") && (
        <Section title="Paid sessions">
          <ul className="divide-y rounded-xl border bg-card text-sm">
            {data.offers.filter((o) => o.status === "paid").map((o) => (
              <li key={o.id} className="p-3">{o.sessions} session{o.sessions > 1 ? "s" : ""} · ${(o.amount_cents / 100).toFixed(2)} · paid {fmtDate(o.paid_at)}</li>
            ))}
          </ul>
        </Section>
      )}
      {!sub && data.subs.length === 0 && pendingOffers.length === 0 && <Empty>No card needed during an eligible free trial. Choose a monthly plan to continue afterward. If you paid your coach directly, ask your coach to enable your access.</Empty>}
    </AppShell>
  );
}

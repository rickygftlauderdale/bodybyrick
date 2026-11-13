import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { Trash2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Section } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { BillingBadge, paymentsEnv } from "@/components/Billing";
import { STANDARD_SESSION_PRICE, billingFlag, planName, verifiedSubscriptionAccess } from "@/lib/billing";
import { fmtDate } from "@/lib/me";

export function CoachBilling({ clientId }: { clientId: string }) {
  const qc = useQueryClient();
  const key = ["client-billing", clientId];
  const { data } = useQuery({
    queryKey: key,
    queryFn: async () => {
      const [s, r, exception, link, live] = await Promise.all([
        supabase.from("subscriptions").select("*").eq("user_id", clientId).eq("environment", paymentsEnv()).order("created_at", { ascending: false }).limit(1).maybeSingle(),
        supabase.from("payment_requests").select("*").eq("client_id", clientId).order("created_at", { ascending: false }),
        supabase.from("client_billing_exceptions").select("client_id").eq("client_id", clientId).maybeSingle(),
        supabase.from("coach_clients").select("trial_ends_at").eq("client_id", clientId).maybeSingle(),
        supabase.from("subscriptions").select("*").eq("user_id", clientId).eq("environment", "live"),
      ]);
      if (exception.error) throw exception.error;
      return { sub: s.data, offers: r.data ?? [], exception: !!exception.data, trialEndsAt: link.data?.trial_ends_at, covered: !!exception.data || (live.data ?? []).some(s => verifiedSubscriptionAccess(s)) };
    },
  });
  const [sessions, setSessions] = useState("1");
  const [amount, setAmount] = useState(String(STANDARD_SESSION_PRICE));
  const [note, setNote] = useState("");

  async function send(e: React.FormEvent) {
    e.preventDefault();
    const n = Math.round(Number(sessions));
    const cents = Math.round(Number(amount) * 100);
    if (!(n >= 1 && n <= 100)) return void toast.error("Sessions must be 1–100");
    if (!(cents >= 50)) return void toast.error("Enter a price");
    const { error } = await supabase.from("payment_requests").insert({ client_id: clientId, sessions: n, amount_cents: cents, note });
    if (error) return void toast.error(error.message);
    toast.success("Offer sent — they'll see it under Plan");
    setNote("");
    qc.invalidateQueries({ queryKey: key });
  }

  const sub = data?.sub;
  const flag = billingFlag(sub);
  return (
    <Section title="Billing" action={<BillingBadge flag={flag} trialEndsAt={data?.trialEndsAt} covered={data?.covered} />}>
      <div className="rounded-xl border bg-card p-3 text-sm">
        {!sub ? <span className="text-muted-foreground">No monthly plan yet. Access requires an unexpired free trial, completed checkout or your exception.</span> : (
          <span>
            <b>{planName(sub.price_id)}</b>{" · "}
            {flag === "trial" && `trial ends ${fmtDate(sub.trial_end)}`}
            {flag === "paid" && `renews ${fmtDate(sub.current_period_end)}`}
            {flag === "unpaid" && "payment failed — follow up with them"}
            {flag === "ending" && `cancelling, ends ${fmtDate(sub.cancel_at)}`}
            {flag === "ended" && "cancelled"}
          </span>
        )}
      </div>
      <label className="mt-3 flex items-center justify-between gap-3 border-y py-3 text-sm"><span><b>Allow access without Stripe</b><span className="block text-muted-foreground">Paid by Zelle/cash, or an exception you approve.</span></span><Switch aria-label="Allow access without Stripe" checked={data?.exception ?? false} disabled={!data} onCheckedChange={async enabled => {
        if (!confirm(enabled ? "Allow this client to access workouts without Stripe payment?" : "Remove this exception? The client will need a paid plan or an unexpired free trial.")) return;
        const { data: auth } = await supabase.auth.getUser();
        if (!auth.user) return;
        const result = enabled ? await supabase.from("client_billing_exceptions").insert({ client_id: clientId, coach_id: auth.user.id }) : await supabase.from("client_billing_exceptions").delete().eq("client_id", clientId);
        if (result.error) return void toast.error(result.error.message);
        await qc.invalidateQueries({ queryKey: key });
        await qc.invalidateQueries({ queryKey: ["me"] });
        toast.success(enabled ? "Access exception enabled" : "Access exception removed");
      }} /></label>
      <form onSubmit={send} className="mt-3 grid grid-cols-2 gap-2 rounded-xl border bg-card p-3">
        <div className="col-span-2 text-sm font-semibold">Send an in-person session offer</div>
        <label className="text-xs text-muted-foreground">Sessions<Input type="number" min={1} max={100} value={sessions}
          onChange={(e) => { setSessions(e.target.value); const n = Number(e.target.value); if (n >= 1) setAmount(String(n * STANDARD_SESSION_PRICE)); }} /></label>
        <label className="text-xs text-muted-foreground">Total price ($)<Input type="number" min={1} step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} /></label>
        <Input className="col-span-2" placeholder="Note (e.g. 10-pack deal)" value={note} onChange={(e) => setNote(e.target.value)} />
        <Button type="submit" className="col-span-2">Send offer</Button>
      </form>
      {(data?.offers.length ?? 0) > 0 && (
        <ul className="mt-3 divide-y rounded-xl border bg-card text-sm">
          {data?.offers.map((o) => (
            <li key={o.id} className="flex items-center gap-2 p-3">
              <div className="flex-1">{o.sessions} session{o.sessions > 1 ? "s" : ""} · ${(o.amount_cents / 100).toFixed(2)}{o.note ? ` · ${o.note}` : ""}</div>
              {o.status === "paid" ? <span className="text-primary">Paid {fmtDate(o.paid_at)}</span> : (
                <>
                  <span className="text-muted-foreground">Waiting</span>
                  <Button size="icon" variant="ghost" aria-label="Withdraw offer"
                    onClick={async () => { await supabase.from("payment_requests").delete().eq("id", o.id); qc.invalidateQueries({ queryKey: key }); }}><Trash2 /></Button>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

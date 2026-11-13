import { EmbeddedCheckout, EmbeddedCheckoutProvider } from "@stripe/react-stripe-js";
import { Badge } from "@/components/ui/badge";
import { getStripe, getStripeEnvironment, paymentsReady } from "@/lib/stripe";
import { noCardTrialState, type billingFlag } from "@/lib/billing";

/** Environment for DB filters; falls back to sandbox only for display when payments aren't configured. */
export const paymentsEnv = () => (paymentsReady() ? getStripeEnvironment() : "sandbox");

export function BillingBadge({ flag, trialEndsAt, covered = false }: { flag: ReturnType<typeof billingFlag> | undefined; trialEndsAt?: string | null | undefined; covered?: boolean | undefined }) {
  const trial = noCardTrialState(trialEndsAt);
  if (trial && !covered) return <Badge variant={trial.expired ? "outline" : "secondary"}>{trial.expired ? "Trial ended" : `Free trial · ${trial.daysLeft} days left`}</Badge>;
  if (!flag) return null;
  const map = {
    none: ["No plan", "outline"],
    trial: ["Trial", "secondary"],
    paid: ["Paid", "default"],
    unpaid: ["Unpaid", "destructive"],
    ending: ["Cancelling", "outline"],
    ended: ["Cancelled", "outline"],
  } as const;
  const [label, variant] = map[flag];
  return <Badge variant={variant}>{label}</Badge>;
}

export function EmbeddedPay({ fetchClientSecret }: { fetchClientSecret: () => Promise<string> }) {
  return (
    <div id="checkout" className="overflow-hidden rounded-xl bg-white">
      <EmbeddedCheckoutProvider stripe={getStripe()} options={{ fetchClientSecret }}>
        <EmbeddedCheckout />
      </EmbeddedCheckoutProvider>
    </div>
  );
}

export function PaymentTestModeBanner() {
  const token = import.meta.env["VITE_PAYMENTS_CLIENT_TOKEN"] as string | undefined;
  if (token?.startsWith("pk_live_")) return null;
  if (!token?.startsWith("pk_test_")) {
    return (
      <div className="w-full border-b border-destructive/40 bg-destructive/15 px-4 py-2 text-center text-sm">
        Online payments aren't switched on for the live site yet.
      </div>
    );
  }
  return (
    <div className="w-full border-b border-primary/40 bg-primary/15 px-4 py-2 text-center text-sm">
      Test mode — payments here are not real. No payment is needed during your eligible free trial.
    </div>
  );
}

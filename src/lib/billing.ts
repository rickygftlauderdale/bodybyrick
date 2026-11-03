/** Shared billing rules (browser + server safe). */
export const PLANS = [
  { priceId: "workouts_monthly", name: "Workouts", price: 100, blurb: "Custom workout plans, logging and coach feedback." },
  { priceId: "workouts_nutrition_monthly", name: "Workouts + Nutrition", price: 200, blurb: "Everything in Workouts plus nutrition check-ins and guidance." },
  { priceId: "all_inclusive_monthly", name: "All Inclusive", price: 600, blurb: "Workouts, nutrition and one in-person session every week." },
] as const;

export type PlanPriceId = (typeof PLANS)[number]["priceId"];
export const PLAN_IDS: readonly string[] = PLANS.map((p) => p.priceId);
export const TRIAL_DAYS = 14;
export type CheckoutMode = "trial" | "pay_now";
export const checkoutMode = (value: unknown): CheckoutMode => value === "pay_now" ? "pay_now" : "trial";
export function planTrialOptions(mode: CheckoutMode, firstTime: boolean): { trial_period_days?: number } {
  return mode === "trial" && firstTime ? { trial_period_days: TRIAL_DAYS } : {};
}
export const CANCEL_NOTICE_DAYS = 30;
export const STANDARD_SESSION_PRICE = 150;

export const planName = (priceId: string | null | undefined) =>
  PLANS.find((p) => p.priceId === priceId)?.name ?? "Plan";

/** When a cancellation requested at `now` ends the subscription. Trials just stop at trial end. */
export function cancellationDate(now: Date, trialEnd: Date | null): { at: Date; endOfTrial: boolean } {
  if (trialEnd && trialEnd.getTime() > now.getTime()) return { at: trialEnd, endOfTrial: true };
  return { at: new Date(now.getTime() + CANCEL_NOTICE_DAYS * 86400000), endOfTrial: false };
}

export type SubRow = { status: string; current_period_end: string | null; cancel_at: string | null };

/** Billing state shown to the coach. Access is never locked — this only flags. */
export function billingFlag(sub: SubRow | null | undefined, now = new Date()): "none" | "trial" | "paid" | "unpaid" | "ending" | "ended" {
  if (!sub) return "none";
  if (sub.status === "canceled" || sub.status === "incomplete_expired") return "ended";
  if (["past_due", "unpaid", "incomplete", "paused"].includes(sub.status)) return "unpaid";
  if (sub.cancel_at && new Date(sub.cancel_at).getTime() > now.getTime()) return "ending";
  if (sub.status === "trialing") return "trial";
  return "paid";
}

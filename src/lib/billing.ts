/** Shared billing rules (browser + server safe). */
export const PLANS = [
  { priceId: "app_workouts_monthly", name: "Workouts & Logging", price: 29, blurb: "Self-guided workouts and logging. No AI gym assistant, personal coaching or weekly check-ins." },
  { priceId: "app_assistant_monthly", name: "Workouts + Gym Assistant", price: 39.99, blurb: "Self-guided workouts and logging with the AI gym assistant. No personal coaching or weekly check-ins." },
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
/** A no-card trial can only use its remaining time; pay-now stays immediate. */
export function noCardTrialOptions(mode: CheckoutMode, firstTime: boolean, trialEndsAt: string | null | undefined, now = new Date()): { trial_period_days?: number; trial_end?: number } {
  if (!trialEndsAt) return planTrialOptions(mode, firstTime);
  const end = new Date(trialEndsAt).getTime();
  return mode === "trial" && end - now.getTime() > 48 * 3600000 ? { trial_end: Math.floor(end / 1000) } : {};
}

export function noCardTrialState(trialEndsAt: string | null | undefined, now = new Date()) {
  if (!trialEndsAt) return null;
  const remaining = new Date(trialEndsAt).getTime() - now.getTime();
  if (!Number.isFinite(remaining)) return null;
  return { daysLeft: Math.max(0, Math.ceil(remaining / 86400000)), expired: remaining <= 0 };
}
/** Display-only mirror; database has_coaching_access remains the authorization boundary. */
export function verifiedSubscriptionAccess(s: { environment: string; checkout_verified: boolean; price_id: string; status: string; current_period_end: string | null; cancel_at: string | null; trial_end: string | null }, now = Date.now()) {
  return s.environment === "live" && s.checkout_verified && PLAN_IDS.includes(s.price_id)
    && ["active", "trialing", "past_due", "canceled"].includes(s.status)
    && (s.current_period_end ? Date.parse(s.current_period_end) > now : ["active", "past_due"].includes(s.status))
    && (!s.cancel_at || Date.parse(s.cancel_at) > now)
    && (s.status !== "trialing" || (!!s.trial_end && Date.parse(s.trial_end) > now));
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

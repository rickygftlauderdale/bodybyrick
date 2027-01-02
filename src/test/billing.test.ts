import { describe, expect, it } from "vitest";
import { PLANS, TRIAL_DAYS, billingFlag, cancellationDate, planTrialOptions, noCardTrialOptions, noCardTrialState, verifiedSubscriptionAccess, checkoutMode } from "@/lib/billing";

describe("billing rules", () => {
  it("self-guided prices are $29 and $39.99 while coached prices stay unchanged", () => {
    expect(PLANS.map((p) => p.price)).toEqual([29, 39.99, 100, 200, 600]);
  });
  it("trial is 14 days", () => expect(TRIAL_DAYS).toBe(14));
  it("trial checkout gives a first-time client 14 days", () => {
    expect(planTrialOptions("trial", true)).toEqual({ trial_period_days: 14 });
  });
  it("pay-now checkout never includes a trial even for a first-time client", () => {
    expect(planTrialOptions("pay_now", true)).toEqual({});
  });
  it("returning subscribers cannot get another trial", () => {
    expect(planTrialOptions("trial", false)).toEqual({});
  });
  it("pay-now links select immediate payment while the original link keeps the trial", () => {
    expect(checkoutMode("pay_now")).toBe("pay_now");
    expect(checkoutMode(undefined)).toBe("trial");
  });
  it("cancelling a paid plan ends exactly 30 days after notice", () => {
    const now = new Date("2026-10-01T12:00:00Z");
    expect(cancellationDate(now, null).at.toISOString()).toBe("2026-10-31T12:00:00.000Z");
  });
  it("cancelling during the trial ends at trial end", () => {
    const now = new Date("2026-10-01T12:00:00Z");
    const trialEnd = new Date("2026-10-10T12:00:00Z");
    expect(cancellationDate(now, trialEnd)).toEqual({ at: trialEnd, endOfTrial: true });
  });
  it("failed payment flags the client as unpaid", () => {
    expect(billingFlag({ status: "past_due", current_period_end: null, cancel_at: null })).toBe("unpaid");
  });
});

 describe("no-card trial checkout", () => {
 const now = new Date("2026-11-13T12:00:00Z");
 it("retains the original deadline with more than 48 hours left", () => expect(noCardTrialOptions("trial", true, "2026-11-27T12:00:00Z", now)).toEqual({ trial_end: 1795780800 }));
 it.each(["2026-11-15T12:00:00Z", "2026-11-14T12:00:00Z", "2026-11-12T12:00:00Z"])("charges immediately at or below 48 hours: %s", end => expect(noCardTrialOptions("trial", true, end, now)).toEqual({}));
 it("pay-now never adds a trial even with a deadline", () => expect(noCardTrialOptions("pay_now", true, "2026-11-27T12:00:00Z", now)).toEqual({}));
 it("legacy checkout rules stay unchanged without a deadline", () => {
 expect(noCardTrialOptions("trial", true, null, now)).toEqual({ trial_period_days: 14 });
 expect(noCardTrialOptions("trial", false, null, now)).toEqual({});
 });
 it("invalid deadline cannot issue a second trial", () => expect(noCardTrialOptions("trial", true, "invalid", now)).toEqual({}));
 it("counts fractional days upwards and expires exactly at deadline", () => {
 expect(noCardTrialState("2026-11-14T13:00:00Z", now)).toEqual({ daysLeft: 2, expired: false });
 expect(noCardTrialState(now.toISOString(), now)).toEqual({ daysLeft: 0, expired: true });
 expect(noCardTrialState(null, now)).toBeNull();
 });
 it("sandbox cannot hide a no-card trial badge as paid", () => expect(verifiedSubscriptionAccess({ environment:"sandbox", checkout_verified:true, price_id:"workouts_monthly", status:"active", current_period_end:"2026-12-01T00:00:00Z", cancel_at:null, trial_end:null }, now.getTime())).toBe(false));
 });

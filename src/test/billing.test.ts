import { describe, expect, it } from "vitest";
import { PLANS, TRIAL_DAYS, billingFlag, cancellationDate } from "@/lib/billing";

describe("billing rules", () => {
  it("plan prices are $100, $200, $600 per month", () => {
    expect(PLANS.map((p) => p.price)).toEqual([100, 200, 600]);
  });
  it("trial is 14 days", () => expect(TRIAL_DAYS).toBe(14));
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

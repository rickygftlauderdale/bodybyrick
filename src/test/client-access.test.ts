import { describe, expect, it, vi } from "vitest";
import { hasClientAccess, removalMode, PAYMENT_LINK_ERROR } from "@/lib/client-access";

vi.mock("@tanstack/react-start", () => ({ createServerFn: () => {
  const builder = { middleware: () => builder, inputValidator: () => builder, handler: (fn: unknown) => fn };
  return builder;
} }));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/lib/stripe.server", () => ({
  createStripeClient: vi.fn(() => { throw new Error("Stripe must not be reached"); }),
  getStripeErrorMessage: (error: Error) => error.message,
}));
import { createStripeClient } from "@/lib/stripe.server";
import { createPlanCheckout, createSessionOfferCheckout, cancelPlan, keepPlan, changePlan, openBillingPortal } from "@/lib/payments.functions";

describe("P0 client access", () => {
  it("active links retain access", () => expect(hasClientAccess({ status: "active", ends_at: null })).toBe(true));
  it("leaving links retain access until, not at, the end date", () => {
    const end = "2026-11-10T12:00:00Z";
    expect(hasClientAccess({ status: "leaving", ends_at: end }, Date.parse(end) - 1)).toBe(true);
    expect(hasClientAccess({ status: "leaving", ends_at: end }, Date.parse(end))).toBe(false);
  });
  it.each(["active", "trialing", "past_due"])("%s is removed at period end", (status) => expect(removalMode(status)).toBe("period_end"));
  it.each(["unpaid", "incomplete", "paused"])("%s is canceled immediately", (status) => expect(removalMode(status)).toBe("immediate"));
  it.each(["canceled", "incomplete_expired"])("%s has no running period", (status) => expect(removalMode(status)).toBe("none"));

  const functions = { createPlanCheckout, createSessionOfferCheckout, cancelPlan, keepPlan, changePlan, openBillingPortal };
  for (const [name, fn] of Object.entries(functions)) {
    it.each(["pending", "declined", null])(`${name} rejects a %s link before Stripe`, async (status) => {
      vi.mocked(createStripeClient).mockClear();
      const query: any = { select: () => query, eq: () => query, maybeSingle: async () => ({ data: status ? { status, ends_at: null } : null, error: null }) };
      const handler = fn as unknown as (input: unknown) => Promise<{ error: string }>;
      const result = await handler({ data: { environment: "sandbox" }, context: { supabase: { from: () => query }, userId: "client" } });
      expect(result.error).toBe(PAYMENT_LINK_ERROR);
      expect(createStripeClient).not.toHaveBeenCalled();
    });
    it(`${name} cannot reverse coach-requested removal`, async () => {
      const query: any = { select: () => query, eq: () => query, maybeSingle: async () => ({ data: { status: "leaving", ends_at: "2099-01-01T00:00:00Z" }, error: null }) };
      const handler = fn as unknown as (input: unknown) => Promise<{ error: string }>;
      expect((await handler({ data: {}, context: { supabase: { from: () => query }, userId: "client" } })).error).toContain("Coach Rick");
    });
  }
});
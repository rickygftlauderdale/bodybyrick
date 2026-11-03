import { describe, expect, it } from "vitest";
import { checkoutGrantsAccess } from "@/lib/checkout-access";
describe("completed checkout requirement", () => {
  it("opening checkout does not unlock workouts", () => expect(checkoutGrantsAccess({ mode: "subscription", status: "open", payment_status: "unpaid" }, "incomplete")).toBe(false));
  it("completed payment unlocks workouts", () => expect(checkoutGrantsAccess({ mode: "subscription", status: "complete", payment_status: "paid" }, "active")).toBe(true));
  it("a completed 14-day trial must collect a card", () => {
    const session = { mode: "subscription", status: "complete", payment_status: "no_payment_required" };
    expect(checkoutGrantsAccess(session, "trialing")).toBe(false);
    expect(checkoutGrantsAccess({ ...session, payment_method_collection: "always" }, "trialing")).toBe(true);
  });
  it("pending payments and standalone session offers do not unlock coaching", () => {
    expect(checkoutGrantsAccess({ mode: "subscription", status: "complete", payment_status: "unpaid" }, "active")).toBe(false);
    expect(checkoutGrantsAccess({ mode: "payment", status: "complete", payment_status: "paid" }, "active")).toBe(false);
  });
});
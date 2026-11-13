// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
const { state } = vi.hoisted(() => ({ state: { status: "active", trial: "2026-11-27T12:00:00Z" as string | null, params: null as any } }));
vi.mock("@tanstack/react-start", () => ({ createServerFn: () => ({ middleware() { return this; }, inputValidator(validate: (input: unknown) => unknown) { return { handler: (fn: any) => (args: any) => fn({ ...args, data: validate(args.data) }) }; } }) }));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/lib/stripe.server", () => ({
 getStripeErrorMessage: (error: Error) => error.message,
 createStripeClient: () => ({
  prices: { list: async () => ({ data: [{ id: "resolved-price" }] }) },
  customers: { search: async () => ({ data: [{ id: "resolved-customer" }] }) },
  checkout: { sessions: { create: async (params: unknown) => { state.params = params; return { client_secret: "test-secret" }; } } },
 }),
}));
import { createPlanCheckout } from "@/lib/payments.functions";
const invoke = createPlanCheckout as unknown as (args: any) => Promise<unknown>;
function context() {
 const builder = (table: string): any => ({
  select() { return this; }, eq() { return this; },
  maybeSingle: async () => ({ data: { status: state.status, ends_at: null, trial_ends_at: state.trial }, error: null }),
  then(resolve: any) { return Promise.resolve({ data: table === "subscriptions" ? [] : null, error: null }).then(resolve); },
 });
 return { userId: "test-client", supabase: { from: builder, auth: { getUser: async () => ({ data: { user: {} } }) } } };
}
const data = { priceId: "workouts_monthly", environment: "sandbox", mode: "trial", returnUrl: "https://bodybyrickfitness.com/client/plans" };
beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date("2026-11-13T12:00:00Z")); state.status = "active"; state.trial = "2026-11-27T12:00:00Z"; state.params = null; });
describe("actual checkout handler with isolated Stripe transport", () => {
 it("uses trusted link deadline instead of a second 14-day trial", async () => {
  await invoke({ data, context: context() });
  expect(state.params.subscription_data).toEqual({ metadata: { userId: "test-client" }, trial_end: 1795780800 });
  expect(state.params.line_items).toEqual([{ price: "resolved-price", quantity: 1 }]);
  expect(state.params.ui_mode).toBe("embedded_page");
 });
 it("within 48 hours charges immediately", async () => {
  state.trial = "2026-11-15T12:00:00Z"; await invoke({ data, context: context() });
  expect(state.params.subscription_data).toEqual({ metadata: { userId: "test-client" } });
 });
 it("pay-now keeps immediate billing", async () => {
  await invoke({ data: { ...data, mode: "pay_now" }, context: context() });
  expect(state.params.subscription_data).toEqual({ metadata: { userId: "test-client" } });
 });
 it("no deadline preserves existing Stripe trial rules", async () => {
  state.trial = null; await invoke({ data, context: context() });
  expect(state.params.subscription_data.trial_period_days).toBe(14);
 });
 it.each(["pending", "declined", "leaving"])("%s link cannot start checkout", async status => {
  state.status = status; expect(await invoke({ data, context: context() })).toHaveProperty("error"); expect(state.params).toBeNull();
 });
});
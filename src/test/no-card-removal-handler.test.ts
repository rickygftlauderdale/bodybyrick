// @vitest-environment node
import { expect, it, vi } from "vitest";
const state = vi.hoisted(() => ({ changes: [] as { table: string; patch?: any; deleted?: boolean }[], finalize: vi.fn(), stripe: vi.fn() }));
vi.mock("@tanstack/react-start", () => ({ createServerFn: () => {
 const b: any = { middleware: () => b, inputValidator: (v: any) => { b.validate=v; return b; }, handler: (fn: any) => (args: any) => fn({ ...args, data: b.validate ? b.validate(args.data) : args.data }) }; return b;
} }));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/lib/stripe.server", () => ({ createStripeClient: state.stripe, getStripeErrorMessage: (e: Error) => e.message }));
vi.mock("@/lib/client-removal.server", () => ({ finalizeRemoval: state.finalize }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: {
 from: (table: string) => {
  const q: any = { select: () => q, eq: () => q,
   update: (patch: any) => { state.changes.push({ table, patch }); return q; },
   delete: () => { state.changes.push({ table, deleted: true }); return q; },
   then: (resolve: any) => Promise.resolve({ data: table === "subscriptions" ? [] : null, error: null }).then(resolve),
  }; return q;
 },
} }));
import { removeClient } from "@/lib/coach.functions";
const remove = removeClient as unknown as (args: any) => Promise<unknown>;
it("no-subscription trial removal schedules immediate revocation without Stripe or history writes", async () => {
 const id="00000000-0000-0000-0000-000000000002";
 const q: any = { select: () => q, eq: () => q, maybeSingle: async () => ({ data: { client_id: id }, error: null }) };
 const before=Date.now();
 const result=await remove({ data: { clientId: id }, context: { userId: "coach", supabase: { rpc: async () => ({ data: true }), from: () => q } } });
 expect(result).toEqual({ ok: true, endsAt: null });
 const mark=state.changes.find(x=>x.table === "coach_clients")?.patch;
 expect(mark.status).toBe("leaving"); expect(mark.removal_subscriptions).toEqual([]);
 expect(Date.parse(mark.ends_at)).toBeGreaterThanOrEqual(before); expect(Date.parse(mark.ends_at)).toBeLessThanOrEqual(Date.now());
 expect(state.stripe).not.toHaveBeenCalled(); expect(state.finalize).toHaveBeenCalledWith(id);
 expect(state.changes.map(x=>x.table)).toEqual(["coach_clients","payment_requests"]);
});
// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from "vitest";
const state = vi.hoisted(() => ({ active: true, inserts: [] as { table: string; row: any }[], create: vi.fn(), ban: vi.fn() }));
vi.mock("@tanstack/react-start", () => ({ createServerFn: () => {
 const builder: any = { middleware: () => builder, inputValidator: (validate: any) => { builder.validate = validate; return builder; }, handler: (fn: any) => (args: any) => fn({ ...args, data: builder.validate ? builder.validate(args.data) : args.data }) };
 return builder;
} }));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: {
 auth: { admin: { createUser: state.create, deleteUser: vi.fn(), updateUserById: state.ban } },
 from: (table: string) => {
  const q: any = { select: () => q, eq: () => q, upsert: () => q,
   insert: (row: any) => { state.inserts.push({ table, row }); return q; },
   maybeSingle: async () => ({ data: { coach_id: "coach", active: state.active }, error: null }),
   then: (resolve: any) => Promise.resolve({ error: null }).then(resolve),
  }; return q;
 },
} }));
import { joinByInvite } from "@/lib/coach.functions";
const join = joinByInvite as unknown as (args: any) => Promise<unknown>;
const data = { code: "valid_code", name: "Test", email: "test@example.test", password: "isolated-password" };
beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date("2026-11-13T14:21:00Z")); state.active=true; state.inserts=[]; vi.clearAllMocks(); state.create.mockResolvedValue({ data: { user: { id: "new-client" } }, error: null }); });
afterEach(() => vi.useRealTimers());
it.each([undefined,"trial"])("trial mode %s inserts active with exactly 14 days and notifies the coach", async mode => {
 await join({ data: { ...data, mode } });
 expect(state.inserts.find(x => x.table === "coach_clients")?.row).toEqual({ coach_id: "coach", client_id: "new-client", status: "active", signup_mode: "trial", trial_ends_at: "2026-11-27T14:21:00.000Z" });
 expect(state.inserts.find(x => x.table === "notifications")?.row).toEqual({ user_id: "coach", title: "Test joined — 14-day free trial", body: "No card yet. You can remove them from their client page.", link: "/coach/clients/new-client" });
});
it("pay-now stays pending without a deadline and keeps approval notification", async () => {
 await join({ data: { ...data, mode: "pay_now" } });
 expect(state.inserts.find(x => x.table === "coach_clients")?.row).toMatchObject({ status: "pending", signup_mode: "pay_now", trial_ends_at: null });
 expect(state.inserts.find(x => x.table === "notifications")?.row).toMatchObject({ title: "Test wants to join", body: "Approve or decline them on your dashboard.", link: "/coach" });
});
it("disabled invite never creates an account or trial", async () => {
 state.active=false; await expect(join({ data })).rejects.toThrow("no longer active");
 expect(state.create).not.toHaveBeenCalled(); expect(state.inserts).toEqual([]);
});
it("existing account cannot receive a fresh trial", async () => {
 state.create.mockResolvedValue({ data: { user: null }, error: { message: "already registered" } });
 await expect(join({ data })).rejects.toThrow("sign in instead"); expect(state.inserts).toEqual([]);
});
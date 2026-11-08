// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const { state, auth } = vi.hoisted(() => ({
  state: { host: "bodybyrickfitness.com", authenticated: true, allowed: true },
  auth: {},
}));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: auth }));
vi.mock("@tanstack/react-start/server", () => ({
  getRequest: () => ({ url: `https://${state.host}/test` }), setResponseHeader: vi.fn(),
}));
vi.mock("@tanstack/react-start", () => ({ createServerFn: () => ({
  middleware(items: unknown[]) {
    return { inputValidator(schema: { parse: (data: unknown) => unknown }) {
      return { handler: (fn: (args: unknown) => unknown) => (args: { data: unknown; context: unknown }) => {
        expect(items).toEqual([auth]);
        if (!state.authenticated) throw new Error("Unauthorized");
        return fn({ ...args, data: schema.parse(args.data) });
      } };
    } };
  },
}) }));
vi.mock("@/lib/usda.server", () => ({
  usdaRequest: vi.fn(async () => ({ data: { foods: [], fdcId: 123 } })),
  searchMatches: vi.fn(() => []), parseFdc: vi.fn(() => ({ id: 123 })),
}));
import { copyMeal, deleteFood, favoriteFood, getDiary, getFood, saveDiaryTargets, saveFood, searchFood } from "@/lib/food-diary.functions";
const clientId = "00000000-0000-0000-0000-000000000002";
const day = { clientId, date: "2026-11-08" };
function context() {
  const result = { data: [], error: null };
  const chain = { select: vi.fn(() => chain), eq: vi.fn(() => chain),
    order: vi.fn(() => chain), limit: vi.fn(async () => result),
    maybeSingle: vi.fn(async () => ({ data: null, error: null })),
    then: (resolve: (value: unknown) => unknown) => Promise.resolve(result).then(resolve),
  };
  return { userId: clientId, supabase: {
    rpc: vi.fn(async () => ({ data: state.allowed, error: null })),
    from: vi.fn(() => chain),
  } };
}
type Handler = (args: { data: unknown; context: ReturnType<typeof context> }) => Promise<unknown>;
const invoke = (fn: unknown, data: unknown, ctx = context()) => Promise.resolve().then(() => (fn as Handler)({ data, context: ctx }));
beforeEach(() => { state.authenticated = true; state.allowed = true; state.host = "bodybyrickfitness.com"; });
describe("nutrition release authorization", () => {
  it.each(["bodybyrickfitness.com", "www.bodybyrickfitness.com", "bodybyrick.lovable.app"])("authorized client reads diary on %s", async host => {
    state.host = host;
    await expect(invoke(getDiary, day)).resolves.toEqual({ entries: [], targets: null, recent: [], favorites: [] });
  });
  it("authorized client reaches USDA search and detail on production", async () => {
    await expect(invoke(searchFood, { query: "chicken", barcode: false })).resolves.toEqual({ error: null, foods: [] });
    await expect(invoke(getFood, 123)).resolves.toEqual({ error: null, food: { id: 123 } });
  });
  it("access-denied accounts cannot read diary or use USDA on production", async () => {
    state.allowed = false;
    const ctx = context();
    await expect(invoke(getDiary, day, ctx)).rejects.toThrow(/not available/);
    await expect(invoke(searchFood, { query: "chicken" }, ctx)).rejects.toThrow(/unavailable/);
    await expect(invoke(getFood, 123, ctx)).rejects.toThrow(/unavailable/);
    expect(ctx.supabase.from).not.toHaveBeenCalled();
  });
  it.each([getDiary, getFood, searchFood, saveFood, deleteFood, favoriteFood, copyMeal, saveDiaryTargets])("retains authentication middleware for every nutrition endpoint", async fn => {
    state.authenticated = false;
    const ctx = context();
    await expect(invoke(fn, {}, ctx)).rejects.toThrow("Unauthorized");
    expect(ctx.supabase.rpc).not.toHaveBeenCalled();
    expect(ctx.supabase.from).not.toHaveBeenCalled();
  });
});
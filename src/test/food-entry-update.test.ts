// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("@tanstack/react-start", () => ({ createServerFn: () => ({ middleware() { return this; }, inputValidator(schema: { parse: (input: unknown) => unknown }) { return { handler: (fn: (args: unknown) => unknown) => (args: { data: unknown; context: unknown }) => fn({ ...args, data: schema.parse(args.data) }) }; } }) }));
vi.mock("@tanstack/react-start/server", () => ({ setResponseHeader: vi.fn() }));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
import { updateFoodEntry } from "@/lib/food-diary.functions";
const userId = "00000000-0000-0000-0000-000000000002", id = "00000000-0000-0000-0000-000000000003", newId = "00000000-0000-0000-0000-000000000004";
const food = { id: 1, name: "Banana", brand: "", source: "SR Legacy", basis: "100g", values: { calories: 89, protein: 1, carbs: 23, fat: null }, portions: [{ label: "1 × 1 medium", grams: 118 }], servingGrams: null };
const old = { id, client_id: userId, diary_date: "2026-12-10", meal: "breakfast", food, created_at: "2026-12-10T10:00:00Z" };
const state = { row: old as typeof old | null, insertFails: false, deleteFails: false, writes: [] as Record<string, unknown>[], actions: [] as string[], filters: [] as unknown[] };
const context = { userId, supabase: { from: vi.fn(() => {
  const read = { eq: (...args: unknown[]) => { state.filters.push(args); return read; }, maybeSingle: async () => ({ data: state.row, error: null }) };
  return { select: () => read, insert: (row: Record<string, unknown>) => { state.writes.push(row); state.actions.push("insert"); return { select: () => ({ single: async () => ({ data: state.insertFails ? null : { id: newId }, error: state.insertFails ? {} : null }) }) }; }, delete: () => { state.actions.push("delete"); const deletion = { eq: (...args: unknown[]) => { state.filters.push(args); return deletion; }, select: async () => ({ data: state.deleteFails ? null : [{ id }], error: state.deleteFails ? {} : null }), then: (resolve: (v: unknown) => unknown) => Promise.resolve({ error: null }).then(resolve) }; return deletion; } };
}) } };
const invoke = updateFoodEntry as unknown as (args: { data: unknown; context: unknown }) => Promise<unknown>;
const data = { id, amount: 1.5, unit: "1 × 1 medium" };
beforeEach(() => { state.row = old; state.insertFails = false; state.deleteFails = false; state.writes = []; state.actions = []; state.filters = []; });
describe("own-entry insert-first replacement", () => {
  it("uses stored food, preserves date/meal/time and writes recalculated portion/macros before deletion", async () => { await expect(invoke({ data, context })).resolves.toEqual({ ok: true }); expect(state.actions).toEqual(["insert", "delete"]); expect(state.writes[0]).toMatchObject({ client_id: userId, food, diary_date: old.diary_date, meal: old.meal, created_at: old.created_at, amount: 1.5, unit: "1 × 1 medium", portion_grams: 177, calories: 157.53, fat: null }); expect(state.filters).toContainEqual(["client_id", userId]); });
  it.each([0, -1, Infinity, NaN, 100001])("rejects invalid amount %s before insertion", async amount => { await expect(Promise.resolve().then(() => invoke({ data: { ...data, amount }, context }))).rejects.toThrow(); expect(state.writes).toHaveLength(0); });
  it("rejects an unconvertible portion without writes", async () => { await expect(invoke({ data: { ...data, unit: "bottle" }, context })).rejects.toThrow("No validated gram conversion for this portion."); expect(state.actions).toEqual([]); });
  it("rejects missing/other-owner rows", async () => { state.row = null; await expect(invoke({ data, context })).rejects.toThrow(/own foods/); state.row = { ...old, client_id: newId }; await expect(invoke({ data, context })).rejects.toThrow(/own foods/); expect(state.writes).toHaveLength(0); });
  it("does not delete the original when insertion fails", async () => { state.insertFails = true; await expect(invoke({ data, context })).rejects.toThrow(/original food is unchanged/); expect(state.actions).toEqual(["insert"]); });
  it("cleans up replacement when old-row deletion fails", async () => { state.deleteFails = true; await expect(invoke({ data, context })).rejects.toThrow(/original food is unchanged/); expect(state.actions).toEqual(["insert", "delete", "delete"]); expect(state.filters).toContainEqual(["id", newId]); });
  it("allows legacy custom servings with no invented grams", async () => { state.row = { ...old, food: { ...food, basis: "serving", source: "Custom", portions: [], servingGrams: null } }; await invoke({ data: { ...data, unit: "serving" }, context }); expect(state.writes[0]).toMatchObject({ portion_grams: null, calories: 133.5 }); });
});
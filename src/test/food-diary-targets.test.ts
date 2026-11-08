// @vitest-environment node
import { describe, expect, it, vi, beforeEach } from "vitest";
import { diaryTargetsSchema, parseTargetFields, targetFields } from "@/lib/food-diary-targets";

const { state } = vi.hoisted(() => ({ state: { host: "localhost", coach: true, assigned: true, writes: [] as Record<string, unknown>[] } }));
vi.mock("@tanstack/react-start", () => ({ createServerFn: () => ({ middleware() { return this; }, inputValidator(schema: { parse: (input: unknown) => unknown }) { return { handler: (fn: (args: unknown) => unknown) => (args: { data: unknown; context: unknown }) => fn({ ...args, data: schema.parse(args.data) }) }; } }) }));
vi.mock("@tanstack/react-start/server", () => ({ getRequest: () => ({ url: `https://${state.host}/test` }), setResponseHeader: vi.fn() }));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
import { saveDiaryTargets } from "@/lib/food-diary.functions";
const clientId = "00000000-0000-0000-0000-000000000002";
const coachId = "00000000-0000-0000-0000-000000000001";
const base = { clientId, calories: 2100, protein: 0, carbs: 125.5, fat: null };
const context = (userId = coachId) => ({ userId, supabase: {
  rpc: vi.fn(async (name: string) => ({ data: name === "has_role" ? state.coach : state.assigned, error: null })),
  from: vi.fn(() => ({ upsert: (row: Record<string, unknown>) => { state.writes.push(row); return { select: () => ({ single: async () => ({ data: { calories: row["calories"], protein: row["protein"], carbs: row["carbs"], fat: row["fat"] }, error: null }) }) }; } })),
} });
// Test the actual handler with an isolated client, not a live account/session.
const invoke = saveDiaryTargets as unknown as (args: { data: unknown; context: ReturnType<typeof context> }) => Promise<unknown>;
beforeEach(() => { state.host = "bodybyrickfitness.com"; state.coach = true; state.assigned = true; state.writes = []; });
describe("daily target validation", () => {
  it("loads blank vs explicit zero without coercion", () => expect(targetFields(base)).toEqual({ calories: "2100", protein: "0", carbs: "125.5", fat: "" }));
  it("clear produces only null nutrient targets", () => expect(parseTargetFields(clientId, targetFields(null))).toEqual({ clientId, calories: null, protein: null, carbs: null, fat: null }));
  it("preserves zero grams and fractional values", () => expect(parseTargetFields(clientId, targetFields(base))).toEqual(base));
  it("zero calories rejected rather than converted to unset", () => expect(() => diaryTargetsSchema.parse({ ...base, calories: 0 })).toThrow());
  it.each([NaN, Infinity, -Infinity, -1])("rejects nonfinite/negative %s in every nutrient", value => {
    for (const n of ["calories", "protein", "carbs", "fat"]) expect(() => diaryTargetsSchema.parse({ ...base, [n]: value })).toThrow();
  });
  it.each(["abc", "NaN", "Infinity", "-1", "0x10", "1e999", "1,2"])("rejects malformed UI value %s", value => expect(() => parseTargetFields(clientId, { ...targetFields(base), protein: value })).toThrow());
  it("rejects client-supplied coach id and numeric strings on server", () => {
    expect(() => diaryTargetsSchema.parse({ ...base, coach_id: coachId })).toThrow();
    expect(() => diaryTargetsSchema.parse({ ...base, protein: "0" })).toThrow();
  });
});
describe("production target handler authorization", () => {
  it("upserts only targets using authenticated coach id and returns saved values", async () => {
    expect(await invoke({ data: base, context: context() })).toEqual({ calories: 2100, protein: 0, carbs: 125.5, fat: null });
    expect(state.writes).toEqual([expect.objectContaining({ client_id: clientId, coach_id: coachId, protein: 0, fat: null })]);
  });
  it("clears by writing nulls, not deleting", async () => { await invoke({ data: parseTargetFields(clientId, targetFields(null)), context: context() }); expect(state.writes[0]).toMatchObject({ calories: null, protein: null, carbs: null, fat: null }); });
  it("rejects client self-targets before writing", async () => { await expect(invoke({ data: base, context: context(clientId) })).rejects.toThrow(/assigned coach/); expect(state.writes).toHaveLength(0); });
  it("rejects client modifying another client", async () => { state.coach = false; await expect(invoke({ data: base, context: context() })).rejects.toThrow(/assigned clients/); expect(state.writes).toHaveLength(0); });
  it("rejects unassigned coach", async () => { state.assigned = false; await expect(invoke({ data: base, context: context() })).rejects.toThrow(/assigned clients/); expect(state.writes).toHaveLength(0); });
  it.each(["bodybyrickfitness.com", "www.bodybyrickfitness.com", "bodybyrick.lovable.app"])("allows assigned coach on production host %s", async host => { state.host = host; await expect(invoke({ data: base, context: context() })).resolves.toMatchObject({ calories: 2100, protein: 0 }); expect(state.writes).toHaveLength(1); });
});
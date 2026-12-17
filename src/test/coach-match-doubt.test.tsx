import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
vi.mock("@tanstack/react-router", () => ({ Link: ({ children, to }: { children: React.ReactNode; to: string }) => <a href={to}>{children}</a> }));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/lib/coach-chat.functions", () => ({ getCoachChat: vi.fn(), coachChat: vi.fn(), confirmCoachAction: vi.fn() }));
vi.mock("@/components/AppShell", () => ({ Loading: () => null }));
vi.mock("@/lib/me", () => ({ useMe: () => ({ data: null }), fmtDate: (d: string) => d }));
import { CoachCardView } from "@/components/CoachChat";
import { matchDoubt, runCoachTool, type CoachCtx } from "@/lib/coach-chat.server";
import { defaultProfile, type CoachCard } from "@/lib/coach-chat";
import { matchCheck, pickBest, pickBranded, type MatchCandidate } from "@/lib/meal-scan-match";

const c = (id: number, name: string, source = "Survey (FNDDS)", brand = ""): MatchCandidate => ({ id, name, brand, source });
type FoodCard = Extract<CoachCard, { kind: "food_log" }>;

describe("exact matches come first", () => {
  it("an exact food is exact; added or dropped words are reported", () => {
    expect(matchCheck("two large eggs", { name: "Egg, whole, cooked" })).toEqual({ exact: true, assumed: [], missing: [] });
    expect(matchCheck("banana", { name: "Bananas, raw" }).exact).toBe(true);
    expect(matchCheck("eggs", { name: "Egg, whole, cooked, omelet" })).toMatchObject({ exact: false, assumed: ["omelet"] });
    expect(matchCheck("vanilla greek yogurt", { name: "Yogurt, Greek, plain" })).toMatchObject({ exact: false, missing: ["vanilla"] });
  });
  it("strict picking prefers the food with no extra words", () => {
    const list = [c(1, "Yogurt, Greek, strawberry"), c(2, "Yogurt, Greek, plain")];
    expect(pickBest("greek yogurt", list, { exact: true }).pick?.id).toBe(2);
    const staples = [c(3, "Egg, whole, cooked, omelet"), c(4, "Egg, whole, cooked")];
    expect(pickBest("egg", staples, { exact: true }).pick?.id).toBe(4);
  });
  it("strict branded picking prefers the product without an unsaid flavor", () => {
    const list = [{ ...c(5, "Overnight Oats Vanilla Bean Blueberry Swirl", "Branded", "MUSH"), brandName: "MUSH" }, { ...c(6, "Overnight Oats Vanilla Bean", "Branded", "MUSH"), brandName: "MUSH" }];
    expect(pickBranded("Mush", "Mush overnight oats vanilla bean", list, null, true)?.id).toBe(6);
  });
  it("doubt text says what was assumed, what was missed and an unsaid brand; exact is null", () => {
    expect(matchDoubt("eggs", { name: "Egg, whole, cooked", brand: "" }, false)).toBeNull();
    expect(matchDoubt("eggs", { name: "Egg, whole, cooked, omelet", brand: "" }, false)).toBe("Closest match in the food database: it assumes omelet.");
    expect(matchDoubt("vanilla oats", { name: "Oats", brand: "Acme" }, false)).toBe('Closest match in the food database: nothing matched "vanilla"; it is a Acme product.');
  });
});

const detail = (id: number, description: string) => ({ fdcId: id, description, dataType: "Survey (FNDDS)", foodNutrients: [{ nutrient: { id: 1008, unitName: "kcal" }, amount: 150 }, { nutrient: { id: 1003, unitName: "g" }, amount: 10 }, { nutrient: { id: 1005, unitName: "g" }, amount: 1 }, { nutrient: { id: 1004, unitName: "g" }, amount: 11 }], foodPortions: [] });
function ctxWith(names: Record<number, string>): CoachCtx {
  const usda = vi.fn(async (_k: unknown, path: string) => path === "foods/search"
    ? { data: { foods: Object.entries(names).map(([id, description]) => ({ fdcId: Number(id), description, dataType: "Survey (FNDDS)" })) } }
    : { data: detail(Number(path.split("/")[1]), names[Number(path.split("/")[1])] ?? "") });
  const empty = { select: () => empty, eq: () => empty, order: () => empty, limit: async () => ({ data: [], error: null }) };
  return { db: { from: () => empty } as never, userId: "u1", now: new Date("2026-12-17T18:00:00Z"), profile: defaultProfile(), unit: "lb", cards: [], usdaKey: "k", usda: usda as never };
}
const item = (name: string) => ({ name, brand: null, amount: 100, unit: "g", barcode: null, calories: null, protein: null, carbs: null, fat: null, member_estimate: false });

describe("coach food card flags uncertain matches", () => {
  it("an exact database match is not flagged", async () => {
    const ctx = ctxWith({ 4: "Egg, whole, cooked", 3: "Egg, whole, cooked, omelet" });
    const out = await runCoachTool(ctx, "log_food", { items: [item("eggs")], meal: "breakfast", date: null }) as { items: Record<string, unknown>[]; note: string };
    const row = (ctx.cards[0] as FoodCard).rows[0]!;
    expect(row.food.name).toBe("Egg, whole, cooked"); expect(row.check).toBeUndefined();
    expect(out.items[0]).not.toHaveProperty("uncertain_match"); expect(out.note).not.toMatch(/closest/i);
  });
  it("a closest match is flagged on the card and to the coach, with what the member said", async () => {
    const ctx = ctxWith({ 3: "Egg, whole, cooked, omelet" });
    const out = await runCoachTool(ctx, "log_food", { items: [item("eggs")], meal: "breakfast", date: null }) as { items: Record<string, unknown>[]; note: string };
    const card = ctx.cards[0] as FoodCard;
    expect(card.rows[0]).toMatchObject({ said: "eggs", check: "Closest match in the food database: it assumes omelet." });
    expect(out.items[0]).toMatchObject({ uncertain_match: true, member_said: "eggs" }); expect(out.note).toMatch(/closest matches, not exact/);
    render(<CoachCardView card={card} unit="lb" busy={false} onDecide={vi.fn()} />);
    expect(screen.getByText("Check this match")).toBeInTheDocument();
    expect(screen.getByRole("note")).toHaveTextContent("1 item is a closest match, not an exact one. Check before you confirm");
    expect(screen.getByRole("button", { name: "Confirm" })).toBeEnabled();
  });
});

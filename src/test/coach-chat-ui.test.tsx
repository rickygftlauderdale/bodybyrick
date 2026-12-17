import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
vi.mock("@tanstack/react-router", () => ({ Link: ({ children, to }: { children: React.ReactNode; to: string }) => <a href={to}>{children}</a> }));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/lib/coach-chat.functions", () => ({ getCoachChat: vi.fn(), coachChat: vi.fn(), confirmCoachAction: vi.fn() }));
vi.mock("@/components/AppShell", () => ({ Loading: () => null }));
vi.mock("@/lib/me", () => ({ useMe: () => ({ data: null }), fmtDate: (d: string) => d }));
import { CoachCardView, TodayStrip } from "@/components/CoachChat";
import type { CoachCard } from "@/lib/coach-chat";

const food = { id: null, name: "Protein bar", brand: "", source: "Custom", basis: "serving" as const, values: { calories: 200, protein: 20, carbs: 22, fat: 7 }, portions: [], servingGrams: null, servingDescription: "bar" };
const card: CoachCard = { id: "c1", kind: "food_log", status: "pending", date: "2026-12-17", meal: "snacks", unresolved: [], rows: [{ food, amount: 2, unit: "serving", label: "Protein bar", calories: 400, protein: 40, carbs: 44, fat: 14, memberEstimate: true }] };

describe("coach chat screen pieces", () => {
  it("Today strip shows what is left, labels carbs as total carbs and flags over/unset", () => {
    render(<TodayStrip today={{ date: "2026-12-17", incomplete: false, totals: { calories: 800, protein: 160, carbs: 105, fat: 30 }, targets: { calories: 2200, protein: 150, carbs: 220, fat: null }, remaining: { calories: 1400, protein: -10, carbs: 115, fat: null } }} />);
    const strip = screen.getByRole("region", { name: "Today" });
    const cell = (label: string) => within(strip).getByText(label).parentElement!;
    expect(cell("Calories")).toHaveTextContent("1,400left");
    expect(cell("Total carbs")).toHaveTextContent("115gleft");
    expect(cell("Protein")).toHaveTextContent("10gover");
    expect(cell("Fat")).toHaveTextContent("30geaten · no target");
    expect(strip).not.toHaveTextContent(/net/i);
  });
  it("a pending food card shows the items and asks before saving", () => {
    const decide = vi.fn();
    render(<CoachCardView card={card} unit="lb" busy={false} onDecide={decide} />);
    expect(screen.getByText(/400 cal · 40g protein · 44g total carbs · 14g fat · your estimate/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Confirm" }));
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(decide.mock.calls).toEqual([[true], [false]]);
  });
  it("a saved card no longer offers Confirm", () => {
    render(<CoachCardView card={{ ...card, status: "confirmed" }} unit="lb" busy={false} onDecide={vi.fn()} />);
    expect(screen.queryByRole("button", { name: "Confirm" })).toBeNull();
    expect(screen.getByText("Saved")).toBeInTheDocument();
  });
});

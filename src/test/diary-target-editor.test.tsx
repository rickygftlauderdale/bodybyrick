import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DiaryTargetEditor } from "@/components/DiaryTargetEditor";
const { save } = vi.hoisted(() => ({ save: vi.fn() }));
vi.mock("@tanstack/react-start", () => ({ useServerFn: () => save }));
vi.mock("@/lib/food-diary.functions", () => ({ saveDiaryTargets: vi.fn() }));
const clientId = "00000000-0000-0000-0000-000000000002";
const saved = { calories: 2150, protein: 0, carbs: 150.5, fat: null };
function open() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const invalidate = vi.spyOn(qc, "invalidateQueries");
  return { ...render(<QueryClientProvider client={qc}><DiaryTargetEditor clientId={clientId} targets={saved} /></QueryClientProvider>), invalidate };
}
afterEach(cleanup);
beforeEach(() => save.mockReset());
describe("target editor persistence and errors (isolated mutation)", () => {
  it("saves loaded values including zero and refreshes every cached diary date", async () => {
    save.mockResolvedValue(saved);
    const view = open();
    fireEvent.click(view.getByRole("button", { name: "Save targets" }));
    await waitFor(() => expect(save).toHaveBeenCalledWith({ data: { clientId, ...saved } }));
    await waitFor(() => expect(view.invalidate).toHaveBeenCalledWith({ queryKey: ["food-diary", clientId] }));
  });
  it("clearing remains local until save and then persists nulls only", async () => {
    const cleared = { calories: null, protein: null, carbs: null, fat: null };
    save.mockResolvedValue(cleared);
    const view = open();
    fireEvent.click(view.getByRole("button", { name: "Clear fields" }));
    expect(save).not.toHaveBeenCalled();
    fireEvent.click(view.getByRole("button", { name: "Save targets" }));
    await waitFor(() => expect(save).toHaveBeenCalledWith({ data: { clientId, ...cleared } }));
  });
  it("invalid calories cannot reach save", () => {
    const view = open();
    fireEvent.change(view.getByLabelText("calories (kcal)"), { target: { value: "0" } });
    fireEvent.click(view.getByRole("button", { name: "Save targets" }));
    expect(save).not.toHaveBeenCalled();
  });
  it("failed save does not invalidate or lose entered values", async () => {
    save.mockImplementation(async () => { throw new Error("Access denied"); });
    const view = open();
    fireEvent.change(view.getByLabelText("protein (g)"), { target: { value: "50" } });
    fireEvent.click(view.getByRole("button", { name: "Save targets" }));
    await waitFor(() => { expect(save).toHaveBeenCalled(); });
    await waitFor(() => expect(view.getByRole("alert")).toBeInTheDocument());
    expect(view.invalidate).not.toHaveBeenCalled();
    expect(view.getByLabelText("protein (g)")).toHaveValue("50");
  });
});
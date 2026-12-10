import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const { api, scanner } = vi.hoisted(() => ({ scanner: { code: "710779770171" }, api: { getDiary: vi.fn(), searchFood: vi.fn(), getFood: vi.fn(), saveFood: vi.fn(), copyMeal: vi.fn(), deleteFood: vi.fn(), favoriteFood: vi.fn(), lookupBarcode: vi.fn(), updateFoodEntry: vi.fn() } }));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/lib/food-diary.functions", () => api);
vi.mock("@/lib/meal-scan.functions", () => ({ scanMeal: vi.fn() }));
vi.mock("@/lib/me", () => ({ useMe: () => ({ data: { id: "c1", role: "client" } }), todayISO: () => "2026-12-04" }));
vi.mock("@/lib/use-training-view", () => ({ useTrainingView: () => ({ clientView: true, selfTraining: false }) }));
vi.mock("@/components/AppShell", () => ({ AppShell: ({ children }: { children: React.ReactNode }) => <main>{children}</main> }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/components/BarcodeScanner", () => ({ BarcodeScanner: ({ onScan }: { onScan: (c: string) => void }) => <button onClick={() => onScan(scanner.code)}>fake scan</button> }));
import { MealScan } from "@/components/MealScan";
import { FoodDiary } from "@/components/FoodDiary";
const leanBody = { id: 2475698, name: "Lean Body Cookies & Cream", brand: "Labrada", source: "Branded", basis: "serving", values: { calories: 280, protein: 40, carbs: 9, fat: 9 }, portions: [], servingGrams: null, servingDescription: "500 ml" };
const wrap = (ui: React.ReactNode) => render(<QueryClientProvider client={new QueryClient()}>{ui}</QueryClientProvider>);
beforeEach(() => { vi.clearAllMocks(); api.getDiary.mockResolvedValue({ entries: [], targets: null, recent: [], favorites: [] }); });
afterEach(cleanup);
describe("MealScan barcode", () => {
  it("adds the scanned branded food at 1 serving", async () => {
    api.lookupBarcode.mockResolvedValue({ error: null, food: leanBody });
    wrap(<MealScan clientId="c1" date="2026-12-04" onSaved={async () => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "Scan barcode" })); fireEvent.click(screen.getByText("fake scan"));
    expect(await screen.findByText(/1 serving \(500 ml\)/)).toBeTruthy();
    expect(screen.getByText(/Labrada/)).toBeTruthy();
    expect(api.lookupBarcode).toHaveBeenCalledWith({ data: { code: "710779770171" } });
    expect(screen.getByRole("button", { name: "Log 1 item" })).toBeTruthy();
  });
  it("no match opens the finder with a message", async () => {
    api.lookupBarcode.mockResolvedValue({ error: null, food: null });
    wrap(<MealScan clientId="c1" date="2026-12-04" onSaved={async () => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "Scan barcode" })); fireEvent.click(screen.getByText("fake scan"));
    expect(await screen.findByText("We couldn't find that barcode. Try typing the numbers, searching by name, or add a custom food.")).toBeTruthy();
    expect(screen.getByLabelText("Search USDA foods for this item")).toBeTruthy();
  });
  it("FoodPicker scan button has visible text", async () => {
    wrap(<FoodDiary />);
    fireEvent.click((await screen.findAllByRole("button", { name: /Add food to breakfast|Add to breakfast|breakfast/i }))[0] as HTMLElement);
    const b = await screen.findByRole("button", { name: "Scan", exact: true } as never);
    expect(b.textContent).toContain("Scan");
    expect(screen.getByLabelText("UPC or EAN barcode")).toBeTruthy();
  });
});

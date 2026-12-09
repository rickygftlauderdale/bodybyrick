import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { expect, it, vi, beforeEach } from "vitest";

const state = vi.hoisted(() => ({
  component: null as any,
  me: { id: "c1", role: "client", name: "Alex Rivera", email: "a@b.co", linkStatus: "active", coachingAccess: true, unit: "lb" },
  workouts: [
    { id: "w1", scheduled_date: "2026-11-19", status: "assigned", title: "Lower Body Strength", week: 1, day: 4, program_name: "Foundation", cover_url: null, client_blocks: [{ id: "b1", client_exercises: [{ id: "e1" }, { id: "e2" }, { id: "e3" }] }] },
    { id: "w2", scheduled_date: "2026-11-18", status: "submitted", title: "Upper Push", week: 1, day: 3, program_name: "Foundation", cover_url: null, client_blocks: [{ id: "b2", client_exercises: [{ id: "e4" }] }] },
    { id: "w3", scheduled_date: "2026-12-01", status: "assigned", title: "Next Month", week: 3, day: 1, program_name: "Foundation", cover_url: null, client_blocks: [] },
  ],
  sessions: [
    { id: "s1", status: "submitted", session_date: "2026-11-18", client_workout_id: "w2" },
    { id: "s2", status: "submitted", session_date: "2026-11-17", client_workout_id: null },
  ],
  diaryRows: [{ diary_date: "2026-11-19" }, { diary_date: "2026-11-18" }],
  entries: [{ calories: 1110, protein: 104, carbs: 101, fat: 30 }],
  targets: { calories: 2200, protein: 150, carbs: 250, fat: 70 },
  navigate: vi.fn(),
  inserted: null as any,
}));

vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (options: any) => { state.component = options.component; return {}; },
  Link: ({ children, to }: any) => <a href={to}>{children}</a>,
  useNavigate: () => state.navigate,
}));
vi.mock("@tanstack/react-start", () => ({ useServerFn: () => vi.fn() }));
vi.mock("@tanstack/react-query", () => ({
  useQuery: ({ queryKey }: any) => queryKey[0] === "client-home"
    ? { data: { workouts: state.workouts, sessions: state.sessions, diaryRows: state.diaryRows }, isLoading: false }
    : { data: { entries: state.entries, targets: state.targets }, isPending: false },
}));
vi.mock("@/lib/me", () => ({ useMe: () => ({ data: state.me }), todayISO: () => "2026-11-19" }));
vi.mock("@/lib/food-diary.functions", () => ({ getDiary: {} }));
vi.mock("@/components/AppShell", () => ({
  AppShell: ({ children }: any) => <main>{children}</main>,
  Loading: () => null,
  pageHead: () => ({}),
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: (table: string) => ({
      insert: (row: any) => {
        state.inserted = { table, row };
        return { select: () => ({ single: async () => ({ data: { id: "new-session" }, error: null }) }) };
      },
    }),
  },
}));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

import "@/routes/_authenticated/client.home";

beforeEach(() => { state.inserted = null; state.navigate.mockClear(); });

it("shows real streak, weekly goal, nutrition and today's workout", () => {
  render(<state.component />);
  expect(screen.getByText(/Hey Alex/)).toBeTruthy();
  expect(screen.getByText("3")).toBeTruthy();
  expect(screen.getByText("day streak")).toBeTruthy();
  expect(screen.getByText("1 of 2")).toBeTruthy();
  expect(screen.getByText("1110")).toBeTruthy();
  expect(screen.getByText("of 2200")).toBeTruthy();
  expect(screen.getByText("150g target")).toBeTruthy();
  expect(screen.getByText("Lower Body Strength")).toBeTruthy();
  expect(screen.getByText("Foundation · 3 exercises")).toBeTruthy();
  expect(screen.queryByText("Next Month")).toBeNull();
});

it("starts today's workout through a new session", async () => {
  render(<state.component />);
  fireEvent.click(screen.getByRole("button", { name: /Start/i }));
  await waitFor(() => expect(state.navigate).toHaveBeenCalledWith({ to: "/client/workout/$sessionId", params: { sessionId: "new-session" } }));
  expect(state.inserted.table).toBe("workout_sessions");
  expect(state.inserted.row.client_workout_id).toBe("w1");
  expect(state.inserted.row.session_date).toBe("2026-11-19");
});

it("marks every sample section as demo", () => {
  render(<state.component />);
  expect(screen.getAllByText("Demo").length).toBe(5);
  expect(screen.getByText("Brand X Spirits")).toBeTruthy();
  expect(screen.getByText("2,840")).toBeTruthy();
  expect(screen.getByText("Rank #7 this week")).toBeTruthy();
  expect(screen.getByText("Sunrise Run Club")).toBeTruthy();
  expect(screen.getByText("Marcus T.", { exact: false })).toBeTruthy();
  expect(screen.getByText("Side Work merch pack")).toBeTruthy();
});

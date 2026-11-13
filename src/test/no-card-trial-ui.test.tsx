import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
const { state } = vi.hoisted(() => ({ state: { me: { id: "test-client", role: "client", linkStatus: "active", coachingAccess: true, trialEndsAt: "2026-11-27T12:00:00Z", noCardTrialBanner: true }, path: "/client" } }));
vi.mock("@/lib/me", () => ({ useMe: () => ({ data: state.me }) }));
vi.mock("@tanstack/react-query", () => ({ useQuery: () => ({ data: 0 }), useQueryClient: () => ({}) }));
vi.mock("@tanstack/react-router", () => ({ Link: ({ to, children, ...props }: any) => <a href={to} aria-label={props["aria-label"]}>{children}</a>, Navigate: ({ to }: any) => <div data-testid="redirect">{to}</div>, useNavigate: () => vi.fn(), useRouterState: ({ select }: any) => select({ location: { pathname: state.path } }) }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
import { AppShell } from "@/components/AppShell";
beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date("2026-11-13T12:00:00Z")); state.path = "/client"; state.me.coachingAccess = true; state.me.noCardTrialBanner = true; });
describe("no-card trial client access surfaces", () => {
 it("active trial retains training and provides add-card destination", () => {
  render(<AppShell title="Training"><div>Workout</div></AppShell>);
  expect(screen.getByText("Workout")).toBeTruthy();
  expect(screen.getByRole("link", { name: "Add card (optional)" }).getAttribute("href")).toBe("/client/plans");
 });
 it("expired unpaid training routes to plans", () => {
  vi.setSystemTime(new Date("2026-11-28T12:00:00Z")); state.me.coachingAccess = false;
  render(<AppShell title="Training"><div>Workout</div></AppShell>);
  expect(screen.getByTestId("redirect").textContent).toBe("/client/plans"); expect(screen.queryByText("Workout")).toBeNull();
 });
 it("expired unpaid client can still view plans and add card", () => {
  vi.setSystemTime(new Date("2026-11-28T12:00:00Z")); state.me.coachingAccess = false; state.path = "/client/plans";
  render(<AppShell title="Your plan"><div>Plans</div></AppShell>);
  expect(screen.getByText("Plans")).toBeTruthy(); expect(screen.getByRole("link", { name: "Add card to continue" }).getAttribute("href")).toBe("/client/plans");
 });
 it("payment or exception retains training after deadline", () => {
  vi.setSystemTime(new Date("2026-11-28T12:00:00Z")); state.me.noCardTrialBanner = false;
  render(<AppShell title="Training"><div>Workout</div></AppShell>);
  expect(screen.getByText("Workout")).toBeTruthy(); expect(screen.queryByRole("link", { name: /Add card/ })).toBeNull();
 });
});
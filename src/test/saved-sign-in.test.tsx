import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, waitFor } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { SavedSignIn } from "@/components/SavedSignIn";

const { getUser, navigate } = vi.hoisted(() => ({ getUser: vi.fn(), navigate: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { auth: { getUser } } }));
vi.mock("@tanstack/react-router", () => ({ Navigate: (props: unknown) => { navigate(props); return null; } }));

function open(billingMode?: "pay_now") {
  return render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><SavedSignIn billingMode={billingMode}><form aria-label="Sign in" /></SavedSignIn></QueryClientProvider>);
}

describe("Saved device sign-in", () => {
  beforeEach(() => vi.clearAllMocks());
  it("opens the existing role/access gate without requesting a password for a validated saved user", async () => {
    getUser.mockResolvedValue({ data: { user: { id: "coach" } }, error: null });
    const view = open();
    await waitFor(() => expect(navigate).toHaveBeenCalledWith({ to: "/app", replace: true }));
    expect(view.queryByRole("form")).toBeNull();
  });
  it("keeps the pay-now destination when resuming a saved user", async () => {
    getUser.mockResolvedValue({ data: { user: { id: "client" } }, error: null });
    open("pay_now");
    await waitFor(() => expect(navigate).toHaveBeenCalledWith({ to: "/client/plans", search: { mode: "pay_now" }, replace: true }));
  });
  it("does not resume a missing or rejected session", async () => {
    getUser.mockResolvedValue({ data: { user: null }, error: new Error("Session expired") });
    const view = open();
    await waitFor(() => expect(view.getByRole("form", { name: "Sign in" })).toBeInTheDocument());
    expect(navigate).not.toHaveBeenCalled();
  });
});
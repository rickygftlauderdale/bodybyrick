import { beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ link: null as null | { status: string; ends_at: string | null }, ban: vi.fn(), unlink: vi.fn() }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: {
  auth: { admin: { updateUserById: mocks.ban } },
  from: () => {
    const query: any = { select: () => query, eq: () => query,
      maybeSingle: async () => ({ data: mocks.link, error: null }),
      delete: () => { mocks.unlink(); return query; },
      then: (resolve: (value: unknown) => void) => resolve({ error: null }),
    };
    return query;
  },
} }));
import { finalizeRemoval } from "@/lib/client-removal.server";

beforeEach(() => { vi.clearAllMocks(); mocks.ban.mockResolvedValue({ error: null }); });
it("never bans or unlinks an ordinary active client", async () => {
  mocks.link = { status: "active", ends_at: null };
  expect(await finalizeRemoval("client")).toBe(false);
  expect(mocks.ban).not.toHaveBeenCalled();
  expect(mocks.unlink).not.toHaveBeenCalled();
});
it("keeps a leaving client before their paid deadline", async () => {
  mocks.link = { status: "leaving", ends_at: "2099-01-01T00:00:00Z" };
  expect(await finalizeRemoval("client")).toBe(false);
  expect(mocks.ban).not.toHaveBeenCalled();
  expect(mocks.unlink).not.toHaveBeenCalled();
});
it("blocks and unlinks a leaving client after their deadline", async () => {
  mocks.link = { status: "leaving", ends_at: "2020-01-01T00:00:00Z" };
  expect(await finalizeRemoval("client")).toBe(true);
  expect(mocks.ban).toHaveBeenCalledWith("client", { ban_duration: "876480h" });
  expect(mocks.unlink).toHaveBeenCalledOnce();
});
it("does not unlink when blocking sign-in fails, so a later check can retry", async () => {
  mocks.link = { status: "leaving", ends_at: "2020-01-01T00:00:00Z" };
  mocks.ban.mockResolvedValue({ error: new Error("unavailable") });
  await expect(finalizeRemoval("client")).rejects.toThrow("unavailable");
  expect(mocks.unlink).not.toHaveBeenCalled();
});
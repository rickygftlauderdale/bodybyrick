import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { COMMUNITY_PHOTO_MAX_BYTES, communityPhotoPath, formatDisplayName, timeAgo, validateCheckinFile } from "@/lib/community";

const commentInsert = vi.fn(async () => ({ error: null }));
const likeInsert = vi.fn(async () => ({ error: null }));
const likeDelete = vi.fn(() => ({ eq: () => ({ eq: async () => ({ error: null }) }) }));
const postInsert = vi.fn(async () => ({ error: null }));
const uploadSpy = vi.fn(async () => ({ error: null }));

const mockPosts = [
  {
    id: "post-1",
    author_id: "u-2",
    author_name: "Taylor B.",
    body: "Double shift plus leg day.",
    photo_path: "u-2/pic.jpg",
    is_verified_checkin: true,
    is_official: false,
    created_at: new Date().toISOString(),
  },
];

vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (opts: any) => ({ options: opts }),
  Link: ({ children, to, activeOptions: _activeOptions, ...props }: any) => <a href={to} {...props}>{children}</a>,
  useRouterState: ({ select }: any) => select({ location: { pathname: "/client/feed" } }),
}));
vi.mock("@/components/AppShell", () => ({
  AppShell: ({ children }: any) => <main>{children}</main>,
  Loading: () => <div>Loading…</div>,
  pageHead: () => ({}),
}));
vi.mock("@/lib/me", () => ({
  useMe: () => ({ data: { id: "u-1", role: "client", name: "Alex Rivera", email: "alex@example.com" } }),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: (table: string) => {
      if (table === "community_posts") {
        return {
          select: () => ({ order: () => ({ limit: async () => ({ data: mockPosts, error: null }) }) }),
          insert: postInsert,
          delete: () => ({ eq: async () => ({ error: null }) }),
        };
      }
      if (table === "community_post_likes") {
        return {
          select: async () => ({ data: [], error: null }),
          insert: likeInsert,
          delete: likeDelete,
        };
      }
      if (table === "community_post_comments") {
        return {
          select: () => ({ order: async () => ({ data: [], error: null }) }),
          insert: commentInsert,
        };
      }
      return {};
    },
    storage: {
      from: () => ({
        createSignedUrls: async () => ({ data: [{ path: "u-2/pic.jpg", signedUrl: "https://example.com/pic.jpg" }] }),
        upload: uploadSpy,
        remove: async () => ({ error: null }),
      }),
    },
  },
}));

import { Route } from "@/routes/_authenticated/client.feed";
const ClientFeed = (Route as any).options.component;

afterEach(cleanup);
beforeEach(() => {
  commentInsert.mockClear();
  likeInsert.mockClear();
  postInsert.mockClear();
  uploadSpy.mockClear();
});

describe("community helpers", () => {
  it("formats display names as First L. without exposing email", () => {
    expect(formatDisplayName("Alex Rivera", "alex@example.com")).toBe("Alex R.");
    expect(formatDisplayName("Ricardo", "rick@example.com")).toBe("Ricardo");
    expect(formatDisplayName("", "bartender@example.com")).toBe("bartender");
    expect(formatDisplayName("alex@example.com", "alex@example.com")).toBe("alex");
  });

  it("validates check-in photo MIME and 10 MB size cap", () => {
    expect(validateCheckinFile({ type: "image/jpeg", size: 500_000 })).toBeNull();
    expect(validateCheckinFile({ type: "application/pdf", size: 1000 })).toMatch(/JPG, PNG, WebP, or HEIC/);
    expect(validateCheckinFile({ type: "image/png", size: COMMUNITY_PHOTO_MAX_BYTES + 1 })).toMatch(/10 MB/);
  });

  it("scopes photo storage paths to the author folder", () => {
    expect(communityPhotoPath("user-123", "image/webp", "abc")).toBe("user-123/abc.webp");
  });

  it("formats relative timestamps", () => {
    const now = Date.parse("2026-12-09T20:00:00Z");
    expect(timeAgo("2026-12-09T19:59:40Z", now)).toBe("Just now");
    expect(timeAgo("2026-12-09T18:00:00Z", now)).toBe("2h ago");
  });
});

describe("ClientFeed UI", () => {
  function renderFeed() {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return render(<QueryClientProvider client={qc}><ClientFeed /></QueryClientProvider>);
  }

  it("shows real check-in photo posts, likes them, and saves comments", async () => {
    renderFeed();
    expect(await screen.findByText("Double shift plus leg day.")).toBeTruthy();
    expect(screen.getByAltText("Taylor B. gym check-in")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Like post" }));
    await waitFor(() => expect(likeInsert).toHaveBeenCalledWith({ post_id: "post-1", user_id: "u-1" }));

    fireEvent.click(screen.getByRole("button", { name: "Toggle comments" }));
    const input = screen.getByPlaceholderText("Write a comment...");
    fireEvent.change(input, { target: { value: "Beast mode!" } });
    fireEvent.click(screen.getByRole("button", { name: "Send comment" }));

    await waitFor(() =>
      expect(commentInsert).toHaveBeenCalledWith({
        post_id: "post-1",
        author_id: "u-1",
        author_name: "Alex R.",
        body: "Beast mode!",
      }),
    );
  });
});
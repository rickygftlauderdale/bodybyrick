import { createFileRoute } from "@tanstack/react-router";
import { AppShell, Empty, pageHead } from "@/components/AppShell";
import { CommunityNav } from "@/components/CommunityNav";

export const Route = createFileRoute("/_authenticated/client/chat")({
  head: () => pageHead("Chat", "Chat with your coach on Side Work."),
  component: () => <AppShell title="Chat"><CommunityNav /><Empty>Chat with your coach is coming soon.</Empty></AppShell>,
});

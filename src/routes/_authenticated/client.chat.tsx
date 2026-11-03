import { createFileRoute } from "@tanstack/react-router";
import { AppShell, Empty, pageHead } from "@/components/AppShell";

export const Route = createFileRoute("/_authenticated/client/chat")({
  head: () => pageHead("Chat", "Chat with Coach Rick — coming soon."),
  component: () => <AppShell title="Chat"><Empty>Chat with Coach Rick is coming soon.</Empty></AppShell>,
});

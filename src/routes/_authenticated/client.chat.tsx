import { createFileRoute } from "@tanstack/react-router";
import { AppShell, pageHead } from "@/components/AppShell";
import { CommunityNav } from "@/components/CommunityNav";
import { CoachChat } from "@/components/CoachChat";

export const Route = createFileRoute("/_authenticated/client/chat")({
  head: () => pageHead("AI coach chat", "Chat with your Side Work AI coach to log food and workouts and check what's left today."),
  component: () => <AppShell title="Chat"><CommunityNav /><CoachChat /></AppShell>,
});

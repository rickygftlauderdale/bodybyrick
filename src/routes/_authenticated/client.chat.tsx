import { createFileRoute, Link } from "@tanstack/react-router";
import { AppShell, pageHead } from "@/components/AppShell";
import { CommunityNav } from "@/components/CommunityNav";
import { CoachChat } from "@/components/CoachChat";
import { useMe } from "@/lib/me";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/_authenticated/client/chat")({
  head: () => pageHead("AI coach chat", "Chat with your Side Work AI coach to log food and workouts and check what's left today."),
  component: ChatPage,
});

function ChatPage() {
  const { data: me } = useMe();
  return <AppShell title="Chat"><CommunityNav />{me?.aiCoachAccess === false ? <section className="rounded-xl border bg-card p-5"><h2 className="text-2xl font-bold">Add your gym assistant</h2><p className="my-3 text-muted-foreground">Your $29 membership includes workouts and logging, without the AI gym assistant. Get the assistant with Workouts + Gym Assistant for $39.99/month.</p><Button asChild><Link to="/client/plans">View memberships</Link></Button></section> : <CoachChat />}</AppShell>;
}

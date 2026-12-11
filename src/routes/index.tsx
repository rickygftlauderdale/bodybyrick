import { createFileRoute, Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { ClipboardCheck, MessageSquareText, Salad } from "lucide-react";
import { sideWorkLogo as logo } from "@/lib/brand";

function LogoMark({ className }: { className?: string }) {
  return <img src={logo} alt="" className={className} />;
}
import { SavedSignIn } from "@/components/SavedSignIn";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Side Work — Coaching app for workouts & check-ins" },
      {
        name: "description",
        content: "Assign workout plans, log sets from your phone, and review nutrition check-ins with your coach.",
      },
      { property: "og:title", content: "Side Work — Coaching app for workouts & check-ins" },
      {
        property: "og:description",
        content: "Assign workout plans, log sets from your phone, and review nutrition check-ins with your coach.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

const features = [
  { icon: LogoMark, title: "Plans", text: "Reusable templates with sets, reps and coaching cues." },
  { icon: ClipboardCheck, title: "Quick logging", text: "Weight and reps per set, built for thumbs." },
  { icon: Salad, title: "Check-ins", text: "Log meals in the app and send a short weekly summary." },
  { icon: MessageSquareText, title: "Feedback", text: "Coach replies, with AI-drafted starting points." },
];

function Index() {
  return (
    <SavedSignIn>
    <main className="min-h-screen bg-background text-foreground">
      <div className="mx-auto flex min-h-screen max-w-xl flex-col px-6 pb-10 pt-12">
        <div className="flex items-center gap-2">
          <img src={logo} alt="" className="h-10 w-10 rounded-xl object-cover" />
          <span className="font-display text-2xl font-bold uppercase">Side Work</span>
        </div>
        <h1 className="mt-16 text-6xl font-extrabold leading-[0.9]">
          Train.<br />Log.<br /><span className="text-volt">Get coached.</span>
        </h1>
        <p className="mt-6 max-w-sm text-lg opacity-80">
          One place for your plan, your sets and your weekly check-in.
        </p>
        <p className="mt-3 text-base font-semibold text-primary">14-day free trial. No card needed. Cancel at any time!</p>
        <div className="mt-8 flex gap-3">
          <Button asChild variant="volt" size="lg">
            <Link to="/auth">Sign in</Link>
          </Button>
        </div>
        <div className="mt-auto grid grid-cols-2 gap-3 pt-14">
          {features.map((f) => (
            <div key={f.title} className="rounded-xl border border-ink-foreground/15 p-4">
              <f.icon className="h-5 w-5 text-volt" />
              <div className="mt-2 font-display text-lg font-bold uppercase">{f.title}</div>
              <p className="text-sm opacity-70">{f.text}</p>
            </div>
          ))}
        </div>
      </div>
    </main>
    </SavedSignIn>
  );
}

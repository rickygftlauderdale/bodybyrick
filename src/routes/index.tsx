import { createFileRoute, Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { CalendarDays, Camera, ClipboardCheck, MessageSquareText, MessagesSquare, Mic, Salad, Users } from "lucide-react";
import { sideWorkLogo as logo } from "@/lib/brand";

function LogoMark({ className }: { className?: string }) {
  return <img src={logo} alt="" className={className} />;
}
import { PLANS } from "@/lib/billing";
import { SavedSignIn } from "@/components/SavedSignIn";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Side Work — Workouts, check-ins and a gym assistant you can talk to" },
      {
        name: "description",
        content: "Follow your plan, log sets from your phone, and talk to your AI gym assistant to log meals and workouts out loud.",
      },
      { property: "og:title", content: "Side Work — Workouts, check-ins and a gym assistant you can talk to" },
      {
        property: "og:description",
        content: "Follow your plan, log sets from your phone, and talk to your AI gym assistant to log meals and workouts out loud.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

const community = [
  { icon: Camera, title: "Check-in feed", text: "Post a gym photo, get a verified check-in and cheer each other on." },
  { icon: CalendarDays, title: "Meetups", text: "Sober get-togethers with people who work the same hours you do." },
  { icon: MessagesSquare, title: "Talk with locals", text: "Like, comment and trade tips with members in your city." },
];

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
        <section aria-labelledby="assistant-heading" className="mt-12 overflow-hidden rounded-2xl border border-primary/40 bg-linear-to-br from-primary/15 via-card to-card p-5 shadow-lg">
          <div className="flex items-center gap-3">
            <span className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground">
              <Mic className="h-6 w-6" aria-hidden="true" />
            </span>
            <div className="flex h-8 items-center gap-1" aria-hidden="true">
              {[10, 22, 14, 28, 18, 30, 12, 24, 16, 26, 10].map((h, i) => (
                <span key={i} className="w-1 rounded-full bg-primary motion-safe:animate-pulse" style={{ height: h, animationDelay: `${i * 120}ms` }} />
              ))}
            </div>
            <span className="ml-auto rounded-full bg-primary px-2.5 py-1 text-xs font-bold uppercase tracking-wide text-primary-foreground">New</span>
          </div>
          <h2 id="assistant-heading" className="mt-4 font-display text-4xl font-extrabold uppercase leading-none">
            Meet your <span className="text-volt">gym assistant</span>
          </h2>
          <p className="mt-3 text-base opacity-80">
            A live AI coach you talk to out loud, like a phone call. Tell it what you ate or lifted and it gets the log ready. You just tap Confirm.
          </p>
          <div className="mt-4 space-y-2 text-sm">
            <p className="ml-auto w-fit max-w-[85%] rounded-2xl rounded-br-sm bg-primary px-3 py-2 font-medium text-primary-foreground">“I just did three sets of squats at 185.”</p>
            <p className="w-fit max-w-[85%] rounded-2xl rounded-bl-sm border border-ink-foreground/15 bg-background/60 px-3 py-2">“Nice work. I’ve got that ready, tap Confirm to log it.”</p>
          </div>
          <ul className="mt-4 flex flex-wrap gap-2 text-xs font-semibold uppercase tracking-wide">
            {["Hands-free", "Logs food & workouts", "Knows your plan"].map((t) => (
              <li key={t} className="rounded-full border border-primary/40 px-2.5 py-1 text-primary">{t}</li>
            ))}
          </ul>
        </section>
        <section aria-labelledby="membership-heading" className="mt-4 rounded-2xl border border-primary/40 bg-card p-5">
          <h2 id="membership-heading" className="font-display text-3xl font-bold uppercase">Train your way</h2>
          <p className="mt-2 text-sm opacity-80">Self-guided memberships. No personal coaching or weekly check-ins.</p>
          <div className="mt-4 space-y-3">
            {PLANS.filter(p => p.priceId === "app_workouts_monthly" || p.priceId === "app_assistant_monthly").map(p => <div key={p.priceId} className="rounded-xl border border-ink-foreground/15 p-4"><h3 className="font-display text-xl font-bold">{p.name}</h3><p className="mt-1 text-2xl font-bold text-primary">${p.price}<span className="text-sm">/month</span></p><p className="mt-2 text-sm opacity-80">{p.blurb}</p></div>)}
          </div>
          <Button asChild variant="volt" className="mt-4 w-full"><Link to="/auth">Sign in to choose a membership</Link></Button>
        </section>
        <section aria-labelledby="community-heading" className="mt-4 rounded-2xl border border-ink-foreground/15 bg-card p-5">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-primary">
            <Users className="h-4 w-4" aria-hidden="true" /> Community
          </div>
          <h2 id="community-heading" className="mt-3 font-display text-4xl font-extrabold uppercase leading-none">
            Find your <span className="text-volt">crew</span>
          </h2>
          <p className="mt-3 text-base opacity-80">
            Built for hospitality workers. Train alongside people from your own bars and restaurants, not strangers on the internet.
          </p>
          <ul className="mt-4 space-y-3">
            {community.map((c) => (
              <li key={c.title} className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-3">
                <span className="grid h-10 w-10 place-items-center rounded-xl border border-primary/40 text-primary">
                  <c.icon className="h-5 w-5" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <div className="font-display text-lg font-bold uppercase leading-tight">{c.title}</div>
                  <p className="text-sm opacity-70">{c.text}</p>
                </div>
              </li>
            ))}
          </ul>
        </section>
        <div className="mt-auto grid grid-cols-2 gap-3 pt-8">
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

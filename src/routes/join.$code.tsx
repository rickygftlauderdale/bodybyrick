import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { getInviteInfo, joinByInvite } from "@/lib/coach.functions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import logo from "@/assets/logo.png";
import { checkoutMode } from "@/lib/billing";

export const Route = createFileRoute("/join/$code")({
  head: () => ({
    meta: [
      { title: "Join your coach — Body By Rick" },
      { name: "description", content: "You've been invited to train with your coach on Body By Rick." },
      { property: "og:title", content: "Join your coach — Body By Rick" },
      { property: "og:description", content: "You've been invited to train with your coach on Body By Rick." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  loader: ({ params }) => getInviteInfo({ data: { code: params.code } }),
  validateSearch: (s: Record<string, unknown>) => ({ mode: checkoutMode(s["mode"]) }),
  component: JoinPage,
});

function JoinPage() {
  const { code } = Route.useParams();
  const { mode } = Route.useSearch();
  const info = Route.useLoaderData() as { coachName: string; active: boolean } | null;
  const navigate = useNavigate();
  const joinByInviteFn = useServerFn(joinByInvite);
  const [signedIn, setSignedIn] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSignedIn(!!data.session));
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await joinByInviteFn({ data: { code, name, email, password, mode } });
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) throw error;
      if (mode === "trial") navigate({ to: "/app" });
      else navigate({ to: "/client/plans", search: { mode } });
    } catch (err) {
      setBusy(false);
      toast.error(err instanceof Error ? err.message : "Sign-up failed");
    }
  }

  return (
    <main className="min-h-screen bg-background">
      <div className="mx-auto max-w-sm px-6 pt-12 pb-10">
        <Link to="/" className="flex items-center gap-2">
          <div className="grid h-9 w-9 place-items-center rounded-lg bg-ink text-volt">
            <img src={logo} alt="" className="h-6 w-6" />
          </div>
          <span className="font-display text-2xl font-bold uppercase">Body By Rick</span>
        </Link>

        {!info ? (
          <>
            <h1 className="mt-10 text-4xl font-extrabold">Invite not found</h1>
            <p className="mt-2 text-sm text-muted-foreground">
              This link doesn't match any coach. Ask your coach to send it again.
            </p>
          </>
        ) : !info.active ? (
          <>
            <h1 className="mt-10 text-4xl font-extrabold">Invite paused</h1>
            <p className="mt-2 text-sm text-muted-foreground">
              {info.coachName} has paused sign-ups right now. Ask them for a new link.
            </p>
          </>
        ) : signedIn ? (
          <>
            <h1 className="mt-10 text-4xl font-extrabold">Already signed in</h1>
            <p className="mt-2 text-sm text-muted-foreground">
              Continue with your existing account to choose your plan.
            </p>
            <p className="mt-2 text-sm font-semibold text-primary">Cancel at any time!</p>
            <Button asChild className="mt-4"><Link to="/client/plans" search={{ mode }}>Choose a plan</Link></Button>
          </>
        ) : (
          <>
            <h1 className="mt-10 text-4xl font-extrabold">Train with {info.coachName}</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              {mode === "pay_now" ? "Join without a free trial. After coach approval, choose a plan and pay your first month at checkout." : "Start your 14-day free trial now. No card needed."}
            </p>
            <p className="mt-2 text-sm font-semibold text-primary">Cancel at any time!</p>
            <form onSubmit={submit} className="mt-6 space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="name">Your name</Label>
                <Input id="name" value={name} onChange={(e) => setName(e.target.value)} maxLength={100} required />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="email">Email</Label>
                <Input id="email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="password">Password</Label>
                <Input
                  id="password"
                  type="password"
                  autoComplete="new-password"
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                />
              </div>
              <Button type="submit" size="lg" className="w-full" disabled={busy}>
                {busy ? "Setting up…" : "Create account"}
              </Button>
            </form>
            <p className="mt-4 text-sm text-muted-foreground">
              Already have an account?{" "}
              <Link to="/auth" search={{ billingMode: mode }} className="underline">Sign in</Link>
            </p>
          </>
        )}
      </div>
    </main>
  );
}

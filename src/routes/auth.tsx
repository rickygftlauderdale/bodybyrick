import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dumbbell } from "lucide-react";

export const Route = createFileRoute("/auth")({
  head: () => ({
    meta: [
      { title: "Sign in — Liftbook" },
      { name: "description", content: "Sign in to Liftbook as a coach or client." },
      { property: "og:title", content: "Sign in — Liftbook" },
      { property: "og:description", content: "Sign in to Liftbook as a coach or client." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AuthPage,
});

const DEMOS = [
  { label: "Demo coach", email: "coach@demo.fitcoach.app", password: "demo-coach-2026" },
  { label: "Demo client (Maya)", email: "maya@demo.fitcoach.app", password: "demo-client-2026" },
];

function AuthPage() {
  const navigate = useNavigate();
  const [mode, setMode] = useState<"signin" | "signup" | "forgot">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);

  async function signIn(e: string, p: string) {
    setBusy(true);
    const { error } = await supabase.auth.signInWithPassword({ email: e, password: p });
    setBusy(false);
    if (error) return void toast.error(error.message);
    navigate({ to: "/app" });
  }

  async function submit(ev: React.FormEvent) {
    ev.preventDefault();
    if (mode === "signin") return signIn(email, password);
    setBusy(true);
    if (mode === "signup") {
      const { error } = await supabase.auth.signUp({
        email,
        password,
        options: { emailRedirectTo: window.location.origin + "/app", data: { full_name: name } },
      });
      setBusy(false);
      if (error) return void toast.error(error.message);
      toast.success("Check your email to confirm your coach account.");
      setMode("signin");
    } else {
      const { error } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: window.location.origin + "/set-password",
      });
      setBusy(false);
      if (error) return void toast.error(error.message);
      toast.success("Check your email for a reset link.");
      setMode("signin");
    }
  }

  return (
    <main className="min-h-screen bg-background">
      <div className="mx-auto max-w-sm px-6 pt-12 pb-10">
        <Link to="/" className="flex items-center gap-2">
          <div className="grid h-9 w-9 place-items-center rounded-lg bg-ink text-volt">
            <Dumbbell className="h-5 w-5" />
          </div>
          <span className="font-display text-2xl font-bold uppercase">Liftbook</span>
        </Link>
        <h1 className="mt-10 text-4xl font-extrabold">
          {mode === "signin" ? "Sign in" : mode === "signup" ? "Create coach account" : "Reset password"}
        </h1>
        {mode === "signin" && (
          <p className="mt-1 text-sm text-muted-foreground">Clients: use the invite link your coach emailed you.</p>
        )}
        <form onSubmit={submit} className="mt-6 space-y-4">
          {mode === "signup" && (
            <div className="space-y-1.5">
              <Label htmlFor="name">Your name</Label>
              <Input id="name" value={name} onChange={(e) => setName(e.target.value)} required />
            </div>
          )}
          <div className="space-y-1.5">
            <Label htmlFor="email">Email</Label>
            <Input id="email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
          </div>
          {mode !== "forgot" && (
            <div className="space-y-1.5">
              <Label htmlFor="password">Password</Label>
              <Input
                id="password"
                type="password"
                autoComplete={mode === "signup" ? "new-password" : "current-password"}
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
            </div>
          )}
          <Button type="submit" size="lg" className="w-full" disabled={busy}>
            {mode === "signin" ? "Sign in" : mode === "signup" ? "Create account" : "Send reset link"}
          </Button>
        </form>
        <div className="mt-4 flex justify-between text-sm">
          {mode !== "signin" ? (
            <button className="underline" onClick={() => setMode("signin")}>Back to sign in</button>
          ) : (
            <>
              <button className="underline" onClick={() => setMode("forgot")}>Forgot password?</button>
              <button className="underline" onClick={() => setMode("signup")}>I'm a coach — sign up</button>
            </>
          )}
        </div>

        {mode === "signin" && (
          <div className="mt-10 rounded-xl border border-dashed p-4">
            <div className="eyebrow">Try the sample data</div>
            <div className="mt-3 grid gap-2">
              {DEMOS.map((d) => (
                <Button key={d.email} variant="outline" disabled={busy} onClick={() => signIn(d.email, d.password)}>
                  {d.label}
                </Button>
              ))}
            </div>
          </div>
        )}
      </div>
    </main>
  );
}

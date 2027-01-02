import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { Award, BookOpen, Brain, ChevronRight, CreditCard, History, LogOut, MessageCircle, PlayCircle, Salad } from "lucide-react";
import { TutorialPlayer } from "@/components/Tutorial";
import { Button } from "@/components/ui/button";
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { AppShell, Loading, pageHead } from "@/components/AppShell";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useMe } from "@/lib/me";
import { supabase } from "@/integrations/supabase/client";
import { useTrainingView } from "@/lib/use-training-view";
import { TrainingSwitch } from "@/components/TrainingSwitch";
import { AssistantAccess } from "@/components/AssistantAccess";
export const Route = createFileRoute("/_authenticated/me")({
  head: () => pageHead("My profile", "Your Side Work profile and personal weight-unit preference."),
  component: Profile,
});
function Profile() {
  const { data: me } = useMe();
  const { clientView, selfTraining, eligible } = useTrainingView();
  const [tutorial, setTutorial] = useState(false);
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();
  async function signOut() { await qc.cancelQueries(); qc.clear(); await supabase.auth.signOut(); navigate({ to: "/auth", replace: true }); }
  return <AppShell title="Me"><TutorialPlayer open={tutorial} onOpenChange={setTutorial} />{!me ? <Loading /> : <>
    <h2 className="break-words text-3xl font-bold">{me.name}</h2><p className="mt-1 break-words text-sm text-muted-foreground">{me.email}</p>
    <div className="mt-4"><TrainingSwitch /></div>
    {eligible && !selfTraining && <AssistantAccess />}
    <section className="mt-8 border-y py-5"><h3 className="mb-3 text-xl font-bold">Weight units</h3><ToggleGroup type="single" value={me.unit} disabled={busy} variant="outline" className="justify-start" onValueChange={async unit => {
      if (unit !== "lb" && unit !== "kg") return;
      setBusy(true);
      try { const { error } = await supabase.from("profiles").update({ unit }).eq("id", me.id); if (error) throw error; await qc.invalidateQueries({ queryKey: ["me"] }); toast.success("Weight units updated"); }
      catch { toast.error("Couldn't update your weight units."); } finally { setBusy(false); }
    }}><ToggleGroupItem value="lb" aria-label="Pounds">lb · Pounds</ToggleGroupItem><ToggleGroupItem value="kg" aria-label="Kilograms">kg · Kilograms</ToggleGroupItem></ToggleGroup></section>
    {clientView && <nav className="divide-y border-b">
      <Button asChild variant="outline" className="my-4 h-auto w-full justify-start py-4"><Link to="/client/prizes"><Award className="h-5 w-5 text-primary" /> Prizes<ChevronRight className="ml-auto h-4 w-4 text-muted-foreground" /></Link></Button>
      <Link to="/client/history" className="flex items-center gap-3 py-4 font-semibold"><History className="h-5 w-5 text-primary" /> Workout history<ChevronRight className="ml-auto h-4 w-4 text-muted-foreground" /></Link>
      <Link to="/client/chat" className="flex items-center gap-3 py-4 font-semibold"><MessageCircle className="h-5 w-5 text-primary" /> AI coach chat<ChevronRight className="ml-auto h-4 w-4 text-muted-foreground" /></Link>
      <Link to="/client/coach-memory" className="flex items-center gap-3 py-4 font-semibold"><Brain className="h-5 w-5 text-primary" /> What my coach remembers<ChevronRight className="ml-auto h-4 w-4 text-muted-foreground" /></Link>
      <Link to="/library" className="flex items-center gap-3 py-4 font-semibold"><BookOpen className="h-5 w-5 text-primary" /> Exercise library<ChevronRight className="ml-auto h-4 w-4 text-muted-foreground" /></Link>
      {!selfTraining && <Link to="/client/plans" className="flex items-center gap-3 py-4 font-semibold"><CreditCard className="h-5 w-5 text-primary" /> Plan & billing<ChevronRight className="ml-auto h-4 w-4 text-muted-foreground" /></Link>}
      {me.personalCoachingAccess !== false && <Link to="/client/checkins" className="flex items-center gap-3 py-4 font-semibold"><Salad className="h-5 w-5 text-primary" /> Nutrition check-ins<ChevronRight className="ml-auto h-4 w-4 text-muted-foreground" /></Link>}
      <Button asChild variant="ghost" className="h-auto w-full justify-start py-4"><Link to="/client/diary"><Salad className="h-5 w-5 text-primary" /> Food diary<ChevronRight className="ml-auto h-4 w-4" /></Link></Button>
      <button type="button" onClick={() => setTutorial(true)} className="flex w-full items-center gap-3 py-4 text-left font-semibold"><PlayCircle className="h-5 w-5 text-primary" /> Watch free tutorial<ChevronRight className="ml-auto h-4 w-4 text-muted-foreground" /></button>
    </nav>}
    <Button variant="outline" className="mt-6 w-full" onClick={signOut}><LogOut /> Sign out</Button>
  </>}</AppShell>;
}
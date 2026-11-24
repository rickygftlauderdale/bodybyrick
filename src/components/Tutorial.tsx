import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

export const TUTORIAL_KEY = "bbr-tutorial-dismissed";
export const TUTORIAL_SRC = "/tutorials/tutorial-720x1280.mp4";
export const TUTORIAL_POSTER = "/tutorials/tutorial-poster.jpg";

function dismiss() { try { localStorage.setItem(TUTORIAL_KEY, "1"); } catch { /* ignore */ } }

export function TutorialPlayer({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) dismiss(); onOpenChange(o); }}>
      <DialogContent className="max-w-sm p-4">
        <DialogHeader><DialogTitle>Free tutorial</DialogTitle><DialogDescription className="sr-only">Tutorial video</DialogDescription></DialogHeader>
        <video src={TUTORIAL_SRC} poster={TUTORIAL_POSTER} playsInline controls preload="metadata"
          className="mx-auto aspect-[9/16] max-h-[70vh] w-auto max-w-full rounded-md bg-muted" />
      </DialogContent>
    </Dialog>
  );
}

/** Auto welcome shown once to real clients (never coaches). */
export function TutorialWelcome({ role }: { role: string | null | undefined }) {
  const [welcome, setWelcome] = useState(false);
  const [player, setPlayer] = useState(false);
  useEffect(() => {
    if (role !== "client") return;
    try { if (localStorage.getItem(TUTORIAL_KEY) !== "1") setWelcome(true); } catch { /* ignore */ }
  }, [role]);
  return <>
    <Dialog open={welcome} onOpenChange={(o) => { if (!o) { dismiss(); setWelcome(false); } }}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>Watch a free tutorial</DialogTitle>
          <DialogDescription>See how to log a meal by typing, voice and photo, plus how to log a workout.</DialogDescription>
        </DialogHeader>
        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={() => { dismiss(); setWelcome(false); }}>Skip</Button>
          <Button onClick={() => { dismiss(); setWelcome(false); setPlayer(true); }}>Watch free tutorial</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
    <TutorialPlayer open={player} onOpenChange={setPlayer} />
  </>;
}

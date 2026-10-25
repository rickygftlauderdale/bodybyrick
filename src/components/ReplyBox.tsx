import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { draftFeedback } from "@/lib/coach.functions";

/** Coach reply editor with an AI "draft for me" button. The coach always reviews before sending. */
export function ReplyBox({
  kind,
  id,
  initial,
  onSave,
  label = "Send feedback",
}: {
  kind: "session" | "checkin";
  id: string;
  initial: string;
  onSave: (text: string) => Promise<void>;
  label?: string;
}) {
  const [text, setText] = useState(initial);
  const [drafting, setDrafting] = useState(false);
  const [saving, setSaving] = useState(false);
  const draft = useServerFn(draftFeedback);

  async function runDraft() {
    setDrafting(true);
    try {
      const res = await draft({ data: { kind, id } });
      setText(res.draft);
      toast.success("Draft ready — review and edit before sending.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't draft a reply.");
    } finally {
      setDrafting(false);
    }
  }

  return (
    <div className="space-y-2">
      <Textarea rows={4} value={text} onChange={(e) => setText(e.target.value)} placeholder="Write your reply…" />
      <div className="flex gap-2">
        <Button type="button" variant="outline" onClick={runDraft} disabled={drafting}>
          <Sparkles /> {drafting ? "Drafting…" : "Draft with AI"}
        </Button>
        <Button
          type="button"
          className="ml-auto"
          disabled={saving || !text.trim() || text === initial}
          onClick={async () => {
            setSaving(true);
            try {
              await onSave(text.trim());
              toast.success("Sent");
            } catch (e) {
              toast.error(e instanceof Error ? e.message : "Couldn't save");
            } finally {
              setSaving(false);
            }
          }}
        >
          {label}
        </Button>
      </div>
    </div>
  );
}

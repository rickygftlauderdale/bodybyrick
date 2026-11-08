import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Save } from "lucide-react";
import { z } from "zod";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Label } from "./ui/label";
import { nutrients, type Nutrients } from "@/lib/food-diary";
import { blankTargetFields, parseTargetFields, targetFields } from "@/lib/food-diary-targets";
import { saveDiaryTargets } from "@/lib/food-diary.functions";

export function DiaryTargetEditor({ clientId, targets }: { clientId: string; targets: Nutrients | null }) {
  const [fields, setFields] = useState(() => targetFields(targets));
  const [error, setError] = useState("");
  const save = useServerFn(saveDiaryTargets);
  const queryClient = useQueryClient();
  const mutation = useMutation({
    throwOnError: false,
    mutationFn: (input: Parameters<typeof save>[0]) => save(input),
    onSuccess: async saved => {
      setFields(targetFields(saved));
      await queryClient.invalidateQueries({ queryKey: ["food-diary", clientId] });
    },
  });
  return <section className="border-b py-5" aria-labelledby="daily-targets-heading">
    <h3 id="daily-targets-heading" className="mb-2 text-2xl font-bold">Daily targets</h3>
    <p id="target-guidance" className="mb-4 text-sm text-muted-foreground">Calories in kcal; protein, carbs and fat in grams per day. Leave blank for unset. Calories must be greater than zero; grams may be zero.</p>
    <form noValidate onSubmit={event => {
      event.preventDefault();
      setError("");
      mutation.reset();
      try { void mutation.mutateAsync({ data: parseTargetFields(clientId, fields) }).catch(() => {}); }
      catch (e) { setError(e instanceof z.ZodError ? e.issues.map(i => `${i.path[0]}: ${i.message}`).join(" ") : "Check your target values."); }
    }}>
      <fieldset disabled={mutation.isPending} className="grid grid-cols-2 gap-3 sm:grid-cols-4" aria-describedby="target-guidance">
        {nutrients.map(n => <div key={n}>
          <Label htmlFor={`target-${n}`} className="capitalize">{n} ({n === "calories" ? "kcal" : "g"})</Label>
          <Input id={`target-${n}`} type="text" inputMode="decimal" value={fields[n]} onChange={event => { setFields(v => ({ ...v, [n]: event.target.value })); setError(""); mutation.reset(); }} />
        </div>)}
      </fieldset>
      <div className="mt-4 flex flex-wrap gap-2">
        <Button type="submit" disabled={mutation.isPending}><Save />{mutation.isPending ? "Saving…" : "Save targets"}</Button>
        <Button type="button" variant="outline" disabled={mutation.isPending} onClick={() => { setFields(blankTargetFields()); setError(""); mutation.reset(); }}>Clear fields</Button>
      </div>
      {error && <p role="alert" className="mt-2 text-sm text-warning">{error}</p>}
      {mutation.isError && <p role="alert" className="mt-2 text-sm text-warning">{mutation.error instanceof Error ? mutation.error.message : "Couldn't save targets. Try again."}</p>}
      {mutation.isSuccess && <p role="status" className="mt-2 text-sm text-primary">Daily targets saved.</p>}
    </form>
  </section>;
}
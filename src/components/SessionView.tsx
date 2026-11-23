import type { Tables } from "@/integrations/supabase/types";
import { useMe } from "@/lib/me";
import { displayWeight } from "@/lib/units";
import { formatPrescription } from "@/lib/program-prescriptions";
import { useQuery } from "@tanstack/react-query";
import { loadWorkout, loggerExercises } from "@/lib/programs";

type SetRow = Pick<Tables<"session_sets">, "exercise_name" | "exercise_position" | "set_number" | "weight" | "reps" | "comment"> & {duration_sec?:number|null};

export function groupSets(sets: SetRow[]) {
  const map = new Map<number, { name: string; sets: SetRow[] }>();
  for (const s of [...sets].sort((a, b) => a.exercise_position - b.exercise_position || a.set_number - b.set_number)) {
    if (!map.has(s.exercise_position)) map.set(s.exercise_position, { name: s.exercise_name, sets: [] });
    map.get(s.exercise_position)?.sets.push(s);
  }
  return [...map.values()];
}

export function SessionView({ sets, comment, clientWorkoutId }: { sets: SetRow[]; comment?: string; clientWorkoutId?: string | null }) {
  const { data: me } = useMe();
  const { data: copy } = useQuery({ queryKey: ["session", "swap-provenance", clientWorkoutId], enabled: !!clientWorkoutId, queryFn: async () => clientWorkoutId ? loggerExercises(await loadWorkout(clientWorkoutId, true)) : [] });
  const unit = me?.unit ?? "lb";
  const groups = groupSets(sets.filter((s) => s.weight != null || s.reps != null || s.duration_sec != null || s.comment));
  return (
    <div className="space-y-3">
      {groups.length === 0 && <p className="text-sm text-muted-foreground">No sets logged.</p>}
      {groups.map((g) => (
        <div key={g.sets[0]?.exercise_position} className="rounded-xl border bg-card p-3">
          <div className="font-display text-lg font-bold uppercase">{g.name}</div>
          {copy?.find(e => e.position === g.sets[0]?.exercise_position)?.original_exercise_name && <p className="text-xs text-muted-foreground">Swapped from {copy.find(e => e.position === g.sets[0]?.exercise_position)?.original_exercise_name}</p>}
          <table className="mt-1 w-full text-sm tabular">
            <tbody>
              {g.sets.map((s) => (
                <tr key={s.set_number} className="border-t first:border-0">
                  <td className="w-12 py-1.5 text-muted-foreground">Set {s.set_number}</td>
                  <td className="py-1.5 font-semibold">
                    {displayWeight(s.weight, unit) || "–"} {unit} × {s.duration_sec != null ? formatPrescription({duration_sec:s.duration_sec,reps_min:null,reps_max:null}) : s.reps ?? "–"}
                  </td>
                  <td className="py-1.5 text-right text-muted-foreground">{s.comment}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}
      {comment ? (
        <div className="rounded-xl bg-secondary p-3 text-sm">
          <div className="eyebrow mb-1">Client comment</div>
          {comment}
        </div>
      ) : null}
    </div>
  );
}

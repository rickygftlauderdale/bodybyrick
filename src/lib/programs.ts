import { supabase } from "@/integrations/supabase/client";
import { queryOptions } from "@tanstack/react-query";
import type { Tables, Json } from "@/integrations/supabase/types";
import { formatTarget } from "@/lib/set-targets";

export type SetTarget = Tables<"program_sets">;
export type ExerciseRow = Omit<Tables<"program_exercises">, "assistant_group" | "assistant_target"> & { original_exercise_name?: string | null; assistant_group?: string | null; assistant_target?: string | null; sets: SetTarget[] };
export type BlockRow = Tables<"program_blocks"> & { exercises: ExerciseRow[] };
export type WorkoutTree = { id: string; title: string; instructions: string; week: number; day: number; blocks: BlockRow[] };
export const programsQuery = queryOptions({ queryKey: ["programs"], queryFn: async () => {
  const result = await supabase.from("programs").select("*, program_workouts(id, week, day, title)").eq("assistant_library", false).is("archived_at", null).order("created_at");
  if (result.error) throw result.error;
  return result.data;
} });
export async function loadWorkout(id: string, client = false): Promise<WorkoutTree> {
  const result = client
    ? await supabase.from("client_workouts").select("*, client_blocks(*, client_exercises(*, client_sets(*)))").eq("id", id).single()
    : await supabase.from("program_workouts").select("*, program_blocks(*, program_exercises(*, program_sets(*)))").eq("id", id).single();
  if (result.error) throw result.error;
  const w = result.data;
  const blocks = "client_blocks" in w ? w.client_blocks : w.program_blocks;
  return { id: w.id, title: w.title, instructions: w.instructions, week: w.week, day: w.day, blocks: blocks.sort((a,b) => a.position-b.position).map(b => ({ ...b, exercises: ("client_exercises" in b ? b.client_exercises : b.program_exercises).sort((a,b)=>a.position-b.position).map(e=>({ ...e, sets: ("client_sets" in e ? e.client_sets : e.program_sets).sort((a,b)=>a.set_number-b.set_number) })) })) };
}
const tableNames = { program: ["program_workouts", "program_blocks", "program_exercises", "program_sets"], client: ["client_workouts", "client_blocks", "client_exercises", "client_sets"] } as const;
type RowData = Record<string, Json> & { id: string };
export function changedRows(before: RowData[], after: RowData[]) {
  const previous = new Map(before.map(row => [row.id, row]));
  return { deleted: before.filter(row=>!after.some(next=>next.id===row.id)).map(row=>row.id), inserted: after.filter(row=>!previous.has(row.id)), updated: after.filter(row=>previous.has(row.id) && JSON.stringify(previous.get(row.id))!==JSON.stringify(row)) };
}
function rows(w: WorkoutTree): RowData[][] {
  return [[{ id: w.id, title: w.title, instructions: w.instructions }], w.blocks.map((b,i)=>({id:b.id,workout_id:w.id,position:i,label:String.fromCharCode(65+i),section_type:b.section_type,kind:b.kind})), w.blocks.flatMap(b=>b.exercises.map((e,i)=>({id:e.id,block_id:b.id,position:i,exercise_id:e.exercise_id,name:e.name,instructions:e.instructions,notes:e.notes}))), w.blocks.flatMap(b=>b.exercises.flatMap(e=>e.sets.map((s,i)=>({id:s.id,exercise_row_id:e.id,set_number:i+1,reps_min:s.reps_min,reps_max:s.reps_max,duration_sec:s.duration_sec,duration_max_sec:s.duration_max_sec,target_weight_kg:s.target_weight_kg,rpe:s.rpe,rpe_max:s.rpe_max,rir:s.rir,rir_max:s.rir_max,pct_1rm:s.pct_1rm,rest_sec:s.rest_sec,rest_max_sec:s.rest_max_sec,per_side:s.per_side,note:s.note}))))];
}
export async function saveWorkout(before: WorkoutTree, after: WorkoutTree, client: boolean) {
  const old = rows(before), next = rows(after), tables=tableNames[client ? "client" : "program"];
  const diffs = tables.map((_,i)=>changedRows(old[i] ?? [],next[i] ?? []));
  const result=await supabase.rpc("save_workout_changes",{_client:client,_changes:diffs});
  if(result.error)throw result.error;
}
export function loggerExercises(w: WorkoutTree) {
  return w.blocks.flatMap(b=>b.exercises).map((e,i)=>({ ...e, position:i, target_sets:e.sets.length, target_reps:e.sets[0] ? formatTarget(e.sets[0],{repsWord:false,rest:false}) : "" }));
}

type PreviousSet = {
  exercise_name: string;
  set_number: number;
  weight: number | null;
  reps: number | null;
  client_sets: { client_exercises: { exercise_id: string | null } | null } | null;
};
type PreviousSession = {
  id: string;
  status: string;
  submitted_at: string | null;
  created_at: string;
  session_sets: PreviousSet[];
};

/** Pick one latest submitted session per exercise, never mix sets across sessions. */
export function previousExerciseSets(exercise: { exercise_id: string | null; name: string }, sessions: PreviousSession[], currentSessionId: string): PreviousSet[] {
  const submitted = sessions.filter(s => s.id !== currentSessionId && s.status === "submitted")
    .sort((a, b) => Date.parse(b.submitted_at ?? b.created_at) - Date.parse(a.submitted_at ?? a.created_at));
  for (const session of submitted) {
    const sets = session.session_sets.filter(set => {
      const libraryId = set.client_sets?.client_exercises?.exercise_id;
      return exercise.exercise_id && libraryId
        ? exercise.exercise_id === libraryId
        : exercise.name === set.exercise_name;
    });
    if (sets.length) return sets;
  }
  return [];
}
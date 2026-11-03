import { supabase } from "@/integrations/supabase/client";
import { queryOptions } from "@tanstack/react-query";
import type { Tables } from "@/integrations/supabase/types";
import { formatPrescription } from "@/lib/program-prescriptions";

export type SetTarget = Tables<"program_sets">;
export type ExerciseRow = Tables<"program_exercises"> & { sets: SetTarget[] };
export type BlockRow = Tables<"program_blocks"> & { exercises: ExerciseRow[] };
export type WorkoutTree = { id: string; title: string; instructions: string; week: number; day: number; blocks: BlockRow[] };
export const programsQuery = queryOptions({ queryKey: ["programs"], queryFn: async () => {
  const result = await supabase.from("programs").select("*, program_workouts(id, week, day, title)").order("created_at");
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
type RowData = Record<string, unknown> & { id: string };
export function changedRows(before: RowData[], after: RowData[]) {
  const previous = new Map(before.map(row => [row.id, row]));
  return { deleted: before.filter(row=>!after.some(next=>next.id===row.id)).map(row=>row.id), inserted: after.filter(row=>!previous.has(row.id)), updated: after.filter(row=>previous.has(row.id) && JSON.stringify(previous.get(row.id))!==JSON.stringify(row)) };
}
function rows(w: WorkoutTree): RowData[][] {
  return [[{ id: w.id, title: w.title, instructions: w.instructions }], w.blocks.map((b,i)=>({id:b.id,workout_id:w.id,position:i,label:String.fromCharCode(65+i),section_type:b.section_type,kind:b.kind})), w.blocks.flatMap(b=>b.exercises.map((e,i)=>({id:e.id,block_id:b.id,position:i,exercise_id:e.exercise_id,name:e.name,instructions:e.instructions,notes:e.notes}))), w.blocks.flatMap(b=>b.exercises.flatMap(e=>e.sets.map((s,i)=>({id:s.id,exercise_row_id:e.id,set_number:i+1,reps_min:s.reps_min,reps_max:s.reps_max,duration_sec:s.duration_sec,target_weight_kg:s.target_weight_kg,rpe:s.rpe,rir:s.rir,pct_1rm:s.pct_1rm,note:s.note}))))];
}
export async function saveWorkout(before: WorkoutTree, after: WorkoutTree, client: boolean) {
  const old = rows(before), next = rows(after), tables=tableNames[client ? "client" : "program"];
  const diffs = tables.map((_,i)=>changedRows(old[i] ?? [],next[i] ?? []));
  // Delete only removed ids, children first; persist unchanged ids and canonical targets.
  for (let i=3;i>=1;i--) {
    const table=tables[i], diff=diffs[i]; if (!table || !diff) continue;
    if (diff.deleted.length) { const r=await supabase.from(table).delete().in("id",diff.deleted); if(r.error)throw r.error; }
  }
  for (let i=0;i<tables.length;i++) {
    const table=tables[i], diff=diffs[i]; if (!table || !diff) continue;
    for(const row of diff.updated) { const r=await supabase.from(table).update(row as never).eq("id",row.id); if(r.error)throw r.error; }
    if(diff.inserted.length) { const r=await supabase.from(table).insert(diff.inserted as never); if(r.error)throw r.error; }
  }
}
export function loggerExercises(w: WorkoutTree) {
  return w.blocks.flatMap(b=>b.exercises).map((e,i)=>({ ...e, position:i, target_sets:e.sets.length, target_reps:formatPrescription(e.sets[0] ?? {reps_min:null,reps_max:null,duration_sec:null}) }));
}
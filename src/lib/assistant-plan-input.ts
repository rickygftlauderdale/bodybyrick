import { z } from "zod";
import { parseNumberRange, parseSecondsRange } from "./set-targets";

export function parsePlanTarget(target: string) {
 const match=/^(\d+)\s*x\s*(.+)$/i.exec(target.trim());
 if(!match) return null;
 const count=Number(match[1]),value=match[2]??"";
 if(count<1||count>20) return null;
 const timed=/:|s\s*$/i.test(value);
 const range=timed?parseSecondsRange(value):parseNumberRange(value,10000);
 if(!range || range.min==null || !Number.isSafeInteger(range.min) || range.min<1 || (range.max!=null && (!Number.isSafeInteger(range.max)||range.max>2147483647)) || range.min>2147483647) return null;
 return {count,reps_min:timed?null:range.min,reps_max:timed?null:range.max??range.min,duration_sec:timed?range.min:null,duration_max_sec:timed?range.max:null};
}
export const planExercise=z.object({name:z.string().trim().min(1).max(200),group:z.string().trim().regex(/^[A-Za-z](?:\d{1,2})?$/).transform(s=>s.toUpperCase()),target:z.string().max(100).refine(s=>parsePlanTarget(s)!==null),notes:z.string().max(2000).default("")});
export const planExercises=z.array(planExercise).min(1).max(40);
export const planName=z.string().trim().min(1).max(200);
export const planNotes=z.string().max(10000).optional();
export const requestId=z.string().min(1).max(128).optional();
export type PlanExercise=z.infer<typeof planExercise>;
export function buildPlanBlocks(exercises:PlanExercise[]) {
 const groups=new Map<string,PlanExercise[]>();
 for(const e of exercises){const letter=e.group[0]??"A";const group=groups.get(letter)??[];group.push(e);groups.set(letter,group);}
 return [...groups].map(([label,items])=>({label,kind:items.length===1?"straight":items.length===2?"superset":"circuit",exercises:[...items].sort((a,b)=>Number(a.group.slice(1)||0)-Number(b.group.slice(1)||0)).map(e=>({...e,prescription:parsePlanTarget(e.target)}))}));
}
export function composeExercises(pieces:PlanExercise[][]):PlanExercise[] {
 let next=0;
 return pieces.flatMap(piece=>{
  const letters=new Map<string,string>();
  return piece.map(e=>{const original=e.group[0]??"A";let letter=letters.get(original);if(!letter){if(next>=26)throw new Error("Too many groups");letter=String.fromCharCode(65+next++);letters.set(original,letter);}return {...e,group:letter+e.group.slice(1)};});
 });
}
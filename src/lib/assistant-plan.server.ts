import { z } from "zod";
import { hashAssistantKey } from "./assistant-key";
import { RICK_ID } from "./self-training";
import { newYorkDate } from "./assistant-workout.server";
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
const date=z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(s=>{const d=new Date(s);return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===s;});
export const planInput=z.object({
 date:date.optional(),name:z.string().trim().min(1).max(200),instructions:z.string().max(10000).optional(),coach_note:z.string().max(10000).optional(),client_request_id:z.string().min(1).max(128).optional(),
 exercises:z.array(z.object({name:z.string().trim().min(1).max(200),group:z.string().trim().regex(/^[A-Za-z](?:\d{1,2})?$/).transform(s=>s.toUpperCase()),target:z.string().max(100).refine(s=>parsePlanTarget(s)!==null),notes:z.string().max(2000).default("")})).min(1).max(40),
});
const reply=(body:unknown,status=200)=>Response.json(body,{status,headers:{"Cache-Control":"no-store"}});
export async function assistantWorkoutPlan(request:Request,db:any) {
 try {
  const raw=request.headers.get("Authorization")?.match(/^Bearer (bbr_[a-f0-9]{64})$/)?.[1];
  if(!raw)return reply({error:"Unauthorized"},401);
  const key=await db.from("assistant_api_keys").select("id,client_id,scopes,revoked_at").eq("key_hash",await hashAssistantKey(raw)).maybeSingle();
  if(key.error)return reply({error:"Assistant access unavailable"},503);
  if(!key.data||key.data.revoked_at||key.data.client_id!==RICK_ID)return reply({error:"Unauthorized"},401);
  if(!key.data.scopes.includes("workouts:plan"))return reply({error:"Scope required"},403);
  const reader=request.body?.getReader();if(!reader)return reply({error:"Invalid workout"},400);
  const decoder=new TextDecoder();let text="",size=0;
  while(true){const chunk=await reader.read();if(chunk.done)break;size+=chunk.value.byteLength;if(size>128000){await reader.cancel();return reply({error:"Invalid workout"},400);}text+=decoder.decode(chunk.value,{stream:true});}
  text+=decoder.decode();let json:unknown;try{json=JSON.parse(text);}catch{return reply({error:"Invalid workout"},400);}
  const input=planInput.safeParse(json);if(!input.success)return reply({error:"Invalid workout"},400);
  const limit=await db.rpc("consume_assistant_request",{_key:key.data.id});
  if(limit.error)return reply({error:"Assistant access unavailable"},503);
  if(!limit.data)return reply({error:"Rate limit exceeded"},429);
  const data=input.data;
  const groups=new Map<string,typeof data.exercises>();
  for(const e of data.exercises){const letter=e.group[0]??"A";const group=groups.get(letter)??[];group.push(e);groups.set(letter,group);}
  const blocks=[...groups].map(([label,exercises])=>({label,kind:exercises.length===1?"straight":exercises.length===2?"superset":"circuit",exercises:[...exercises].sort((a,b)=>Number(a.group.slice(1)||0)-Number(b.group.slice(1)||0)).map(e=>({...e,prescription:parsePlanTarget(e.target)}))}));
  const result=await db.rpc("log_assistant_workout_plan",{_key:key.data.id,_payload:{name:data.name,date:data.date??newYorkDate(),instructions:data.instructions??data.coach_note??"",client_request_id:data.client_request_id,blocks}});
  if(result.error)return reply({error:"Couldn't save workout"},503);
  return reply(result.data);
 }catch{return reply({error:"Assistant access unavailable"},503);}
}
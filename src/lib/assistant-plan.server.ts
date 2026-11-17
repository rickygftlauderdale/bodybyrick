import { z } from "zod";
import { hashAssistantKey } from "./assistant-key";
import { RICK_ID } from "./self-training";
import { newYorkDate } from "./assistant-workout.server";
import { buildPlanBlocks, planExercises, planName, planNotes, requestId } from "./assistant-plan-input";
import { resolvePlanSource } from "./assistant-templates.server";
export { parsePlanTarget } from "./assistant-plan-input";
const date=z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(s=>{const d=new Date(s);return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===s;});
export const planInput=z.object({
 date:date.optional(),name:planName.optional(),instructions:planNotes,coach_note:planNotes,client_request_id:requestId,
 exercises:planExercises.optional(),template_id:z.string().uuid().optional(),
 compose:z.array(z.object({template_id:z.string().uuid(),exercise_groups:z.array(z.string().regex(/^[A-Za-z](?:\d{1,2})?$/).transform(s=>s.toUpperCase())).min(1).max(40).optional()})).min(1).max(40).optional(),
 save_as_template:z.boolean().optional(),save_as_template_name:planName.optional(),
}).refine(d=>!(d.template_id&&d.compose)&&(d.template_id!==undefined||((d.exercises!==undefined||d.compose!==undefined)&&d.name!==undefined)));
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
  const resolved=await resolvePlanSource(db,key.data.id,data);
  if(resolved.error)return reply({error:resolved.error},resolved.status);
  if(!resolved.exercises)return reply({error:"Invalid workout"},400);
  const blocks=buildPlanBlocks(resolved.exercises);
  const result=await db.rpc("log_assistant_workout_plan",{_key:key.data.id,_payload:{name:resolved.name,date:data.date??newYorkDate(),instructions:resolved.instructions,client_request_id:data.client_request_id,blocks,save_as_template:data.save_as_template,save_as_template_name:data.save_as_template_name}});
  if(result.error)return reply({error:"Couldn't save workout"},503);
  return reply(result.data);
 }catch{return reply({error:"Assistant access unavailable"},503);}
}
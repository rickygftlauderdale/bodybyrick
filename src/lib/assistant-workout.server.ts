import { z } from "zod";
import { hashAssistantKey } from "./assistant-key";
import { RICK_ID } from "./self-training";
import { toKg } from "./units";
const date=z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(s=>{const d=new Date(s);return Number.isFinite(d.getTime()) && d.toISOString().slice(0,10)===s;});
export const workoutLogInput=z.object({
 date:date.optional(),name:z.string().trim().min(1).max(200).default("Workout"),notes:z.string().max(10000).default(""),client_request_id:z.string().min(1).max(128).optional(),
 exercises:z.array(z.object({name:z.string().trim().min(1).max(200),sets:z.array(z.object({reps:z.number().int().min(1).max(10000),weight_lb:z.number().finite().min(0).max(2000).optional()})).min(1).max(20)})).min(1).max(40),
});
export function newYorkDate(now=new Date()) {
 const parts=new Intl.DateTimeFormat("en-US",{timeZone:"America/New_York",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(now);
 const value=(type:string)=>parts.find(p=>p.type===type)?.value;
 return `${value("year")}-${value("month")}-${value("day")}`;
}
const reply=(body:unknown,status=200)=>Response.json(body,{status,headers:{"Cache-Control":"no-store"}});
/** Server-only transport injection supports isolated regression tests. */
export async function assistantWorkoutLog(request:Request,db:any) {
 try {
  const raw=request.headers.get("Authorization")?.match(/^Bearer (bbr_[a-f0-9]{64})$/)?.[1];
  if(!raw) return reply({error:"Unauthorized"},401);
  const key=await db.from("assistant_api_keys").select("id,client_id,scopes,revoked_at").eq("key_hash",await hashAssistantKey(raw)).maybeSingle();
  if(key.error) return reply({error:"Assistant access unavailable"},503);
  if(!key.data || key.data.revoked_at || key.data.client_id!==RICK_ID) return reply({error:"Unauthorized"},401);
  if(!key.data.scopes.includes("workouts:log")) return reply({error:"Scope required"},403);
  // Bound the body before JSON parsing; 800 sets fit comfortably in this limit.
  const reader=request.body?.getReader();let text="",size=0;
  if(!reader) return reply({error:"Invalid workout"},400);
  const decoder=new TextDecoder();
  while(true){const chunk=await reader.read();if(chunk.done)break;size+=chunk.value.byteLength;if(size>128000){await reader.cancel();return reply({error:"Workout too large"},400);}text+=decoder.decode(chunk.value,{stream:true});}
  text+=decoder.decode();let json:unknown;try{json=JSON.parse(text);}catch{return reply({error:"Invalid workout JSON"},400);}
  const input=workoutLogInput.safeParse(json);if(!input.success)return reply({error:"Invalid workout"},400);
  const limit=await db.rpc("consume_assistant_request",{_key:key.data.id});
  if(limit.error)return reply({error:"Assistant access unavailable"},503);
  if(!limit.data)return reply({error:"Rate limit exceeded"},429);
  const data=input.data;
  const payload={...data,date:data.date??newYorkDate(),exercises:data.exercises.map(e=>({...e,sets:e.sets.map(s=>({...s,weight_kg:s.weight_lb===undefined?null:toKg(s.weight_lb,"lb")}))}))};
  const result=await db.rpc("log_assistant_workout",{_key:key.data.id,_payload:payload});
  if(result.error)return reply({error:"Couldn't save workout"},503);
  return reply(result.data);
 }catch{return reply({error:"Assistant access unavailable"},503);}
}
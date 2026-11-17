import { z } from "zod";
import { hashAssistantKey } from "./assistant-key";
import { RICK_ID } from "./self-training";
import { buildPlanBlocks, composeExercises, planExercises, planName, planNotes, requestId, type PlanExercise } from "./assistant-plan-input";

export const assistantReply=(body:unknown,status=200)=>Response.json(body,{status,headers:{"Cache-Control":"no-store"}});
export async function readAssistantBody(request:Request):Promise<unknown> {
 const reader=request.body?.getReader();if(!reader)throw new Error("Invalid body");
 const decoder=new TextDecoder();let text="",size=0;
 while(true){const chunk=await reader.read();if(chunk.done)break;size+=chunk.value.byteLength;if(size>128000){await reader.cancel();throw new Error("Invalid body");}text+=decoder.decode(chunk.value,{stream:true});}
 return JSON.parse(text+decoder.decode());
}
async function authorize(request:Request,db:any,scope:string) {
 const raw=request.headers.get("Authorization")?.match(/^Bearer (bbr_[a-f0-9]{64})$/)?.[1];
 if(!raw)return assistantReply({error:"Unauthorized"},401);
 const key=await db.from("assistant_api_keys").select("id,client_id,scopes,revoked_at").eq("key_hash",await hashAssistantKey(raw)).maybeSingle();
 if(key.error)return assistantReply({error:"Assistant access unavailable"},503);
 if(!key.data||key.data.revoked_at||key.data.client_id!==RICK_ID)return assistantReply({error:"Unauthorized"},401);
 if(!key.data.scopes.includes(scope))return assistantReply({error:"Scope required"},403);
 return key.data.id as string;
}
const templateInput=z.object({name:planName,instructions:planNotes,coach_note:planNotes,exercises:planExercises.optional(),from_workout_id:z.string().uuid().optional(),client_request_id:requestId}).refine(d=>d.from_workout_id!==undefined||d.exercises!==undefined);
export async function assistantWorkoutTemplates(request:Request,db:any,id?:string) {
 try {
  const key=await authorize(request,db,request.method==="POST"?"workouts:plan":"workouts:read");if(key instanceof Response)return key;
  let payload:Record<string,unknown>={id};
  if(request.method==="POST"){
   let raw:unknown;try{raw=await readAssistantBody(request);}catch{return assistantReply({error:"Invalid template"},400);}
   const parsed=templateInput.safeParse(raw);if(!parsed.success)return assistantReply({error:"Invalid template"},400);
   payload={...parsed.data,instructions:parsed.data.instructions??parsed.data.coach_note,blocks:parsed.data.exercises?buildPlanBlocks(parsed.data.exercises):undefined};
  }else if(id&&!z.string().uuid().safeParse(id).success)return assistantReply({error:"Template not found"},404);
  const limit=await db.rpc("consume_assistant_request",{_key:key});if(limit.error)return assistantReply({error:"Assistant access unavailable"},503);if(!limit.data)return assistantReply({error:"Rate limit exceeded"},429);
  const result=await db.rpc(request.method==="POST"?"save_assistant_workout_template":"read_assistant_workout_templates",{_key:key,_payload:payload});
  if(result.error)return assistantReply({error:"Assistant access unavailable"},503);
  if(result.data?.error)return assistantReply({error:result.data.error},result.data.status??400);
  return assistantReply(result.data);
 }catch{return assistantReply({error:"Assistant access unavailable"},503);}
}
type PlanSource={template_id?:string | undefined;compose?:{template_id:string;exercise_groups?:string[] | undefined}[] | undefined;exercises?:PlanExercise[] | undefined;name?:string | undefined;instructions?:string | undefined;coach_note?:string | undefined};
type ResolvedPlan={name:string;instructions:string;exercises:PlanExercise[]}|{error:string;status:number};
export async function resolvePlanSource(db:any,key:string,data:PlanSource):Promise<ResolvedPlan> {
 if(!data.template_id&&!data.compose){
  if(!data.name||!data.exercises)return {error:"Invalid workout",status:400};
  return {name:data.name,instructions:data.instructions??data.coach_note??"",exercises:data.exercises};
 }
 const pieces:PlanExercise[][]=[];let defaultName="",defaultNotes="";
 const sources:{template_id:string;exercise_groups?:string[] | undefined}[]=data.compose??(data.template_id?[{template_id:data.template_id}]:[]);
 for(const source of sources){
  const r=await db.rpc("read_assistant_workout_templates",{_key:key,_payload:{id:source.template_id,for_plan:true}});
  if(r.error)throw new Error("Read failed");
  if(!r.data?.template)return {error:"Template not found",status:404};
  defaultName=r.data.template.name;defaultNotes=r.data.template.instructions;
  const all=planExercises.safeParse(r.data.template.exercises);if(!all.success)return {error:"Invalid template",status:400};
  const selection=source.exercise_groups;
  if(selection?.some(g=>!all.data.some(e=>e.group===g)))return {error:"Unknown exercise group",status:400};
  pieces.push(selection?all.data.filter(e=>selection.includes(e.group)):all.data);
 }
 let exercises:PlanExercise[];
 try{exercises=data.compose?composeExercises([...pieces,...(data.exercises?[data.exercises]:[])]):data.exercises??pieces[0]??[];}catch{return {error:"Too many exercise groups",status:400};}
 if(!planExercises.safeParse(exercises).success)return {error:"Invalid workout",status:400};
 return {name:data.name??defaultName,instructions:data.instructions??data.coach_note??(data.compose?"":defaultNotes),exercises};
}
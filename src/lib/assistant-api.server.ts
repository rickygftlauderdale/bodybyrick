import { hashAssistantKey, assistantWindow } from "./assistant-key";
import { RICK_ID } from "./self-training";
import { totalNutrients, type Nutrients } from "./food-diary";
import { fromKg, roundWeight } from "./units";
const reply=(body:unknown,status=200)=>Response.json(body,{status,headers:{"Cache-Control":"no-store"}});
/** Injectable transport for isolated tests; never exposed in HTTP input. */
export async function assistantRead(request:Request,kind:"diary"|"workouts",db:any) {
 try {
  const raw=request.headers.get("Authorization")?.match(/^Bearer (bbr_[a-f0-9]{64})$/)?.[1];
  if(!raw) return reply({error:"Unauthorized"},401);
  const key=await db.from("assistant_api_keys").select("id,client_id,scopes,revoked_at").eq("key_hash",await hashAssistantKey(raw)).maybeSingle();
  if(key.error) return reply({error:"Assistant access unavailable"},503);
  if(!key.data || key.data.revoked_at || key.data.client_id!==RICK_ID) return reply({error:"Unauthorized"},401);
  if(!key.data.scopes.includes(kind==="diary"?"diary:read":"workouts:read")) return reply({error:"Scope required"},403);
  const url=new URL(request.url),window=assistantWindow.safeParse({from:url.searchParams.get("from"),to:url.searchParams.get("to")});
  if(!window.success) return reply({error:"Provide valid from/to dates in an inclusive window of at most 93 days."},400);
  const limit=await db.rpc("consume_assistant_request",{_key:key.data.id});
  if(limit.error) return reply({error:"Assistant access unavailable"},503);
  if(!limit.data) return reply({error:"Rate limit exceeded"},429);
  const {from,to}=window.data;
  let body:unknown;
  if(kind==="diary") {
   const result=await db.from("food_diary_entries").select("id,diary_date,meal,food,amount,unit,calories,protein,carbs,fat").eq("client_id",key.data.client_id).gte("diary_date",from).lte("diary_date",to).order("created_at");
   if(result.error) return reply({error:"Couldn't read diary"},503);
   const groups=new Map<string,any[]>();
   for(const r of result.data??[]) {
    const rows=groups.get(r.diary_date)??[];
    rows.push({id:r.id,meal:r.meal,name:r.food?.name??"",source:r.food?.source??"",fdcId:r.food?.id??null,amount:r.amount,unit:r.unit,calories:r.calories,protein:r.protein,carbs:r.carbs,fat:r.fat});groups.set(r.diary_date,rows);
   }
   const days=[...groups.entries()].sort(([a],[b])=>a.localeCompare(b)).map(([date,entries])=>({date,entries,totals:totalNutrients(entries as Nutrients[]).values}));
   body={ok:true,from,to,days,totals:totalNutrients(days.flatMap(d=>d.entries) as Nutrients[]).values};
  } else {
   const result=await db.from("workout_sessions").select("id,name,session_date,status,client_comment,session_sets(exercise_position,exercise_name,set_number,reps,weight,comment)").eq("client_id",key.data.client_id).in("status",["in_progress","submitted"]).gte("session_date",from).lte("session_date",to).order("session_date");
   if(result.error) return reply({error:"Couldn't read workouts"},503);
   const sessions=(result.data??[]).map((s:any)=>{
    const groups=new Map<number,{name:string;sets:any[]}>();
    for(const set of [...(s.session_sets??[])].sort((a,b)=>a.exercise_position-b.exercise_position||a.set_number-b.set_number)) {
     const e:{name:string;sets:any[]}=groups.get(set.exercise_position)??{name:set.exercise_name,sets:[]};
     e.sets.push({set_number:set.set_number,reps:set.reps,weight:set.weight==null?null:roundWeight(fromKg(Number(set.weight),"lb")),weight_unit:"lb",note:set.comment});groups.set(set.exercise_position,e);
    }
    return {id:s.id,date:s.session_date,name:s.name,status:s.status,notes:s.client_comment,exercises:[...groups.values()]};
   });body={ok:true,from,to,sessions};
  }
  const used=await db.from("assistant_api_keys").update({last_used_at:new Date().toISOString()}).eq("id",key.data.id).is("revoked_at",null);
  if(used.error) return reply({error:"Assistant access unavailable"},503);
  return reply(body);
 } catch {return reply({error:"Assistant access unavailable"},503);}
}
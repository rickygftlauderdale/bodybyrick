import { z } from "zod";
import { hashAssistantKey } from "./assistant-key";
import { RICK_ID } from "./self-training";
import { newYorkDate } from "./assistant-workout.server";
import { meals,nutrients,scaleFood,portionGrams,totalNutrients,type Food } from "./food-diary";
import { makeCustomFood } from "./custom-food";
import { usdaRequest,searchMatches,parseFdc } from "./usda.server";
const number=z.number().finite().min(0).max(1000000).optional();
const itemSchema=z.object({amount:z.number().finite().positive().max(100000),unit:z.string().trim().min(1).max(300),name:z.string().trim().min(1).max(200).optional(),query:z.string().trim().min(1).max(200).optional(),fdcId:z.number().int().positive().optional(),calories:number,protein:number,carbs:number,fat:number}).refine(i=>nutrients.every(n=>i[n]!==undefined)?!!(i.name||i.query):!!(i.fdcId||i.name||i.query));
export const foodLogInput=z.object({date:z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(s=>{const d=new Date(s);return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===s;}).optional(),meal:z.enum(meals),client_request_id:z.string().min(1).max(128).optional(),items:z.array(itemSchema).min(1).max(30)});
const reply=(body:unknown,status=200)=>Response.json(body,{status,headers:{"Cache-Control":"no-store"}});
const normalize=(s:string)=>s.toLowerCase().replace(/[^a-z0-9]+/g," ").trim();
/** Conservative match: unique exact description, or unique description with identical tokens. */
export function confidentFood(query:string,candidates:ReturnType<typeof searchMatches>) {
 const exact=candidates.filter(c=>normalize(c.name)===normalize(query));if(exact.length===1)return exact[0];
 const tokens=(s:string)=>normalize(s).split(" ").sort().join(" ");
 const close=candidates.filter(c=>tokens(c.name)===tokens(query));return close.length===1?close[0]:undefined;
}
export async function assistantFoodLog(request:Request,db:any,provider:typeof usdaRequest=usdaRequest) {
 try {
  const raw=request.headers.get("Authorization")?.match(/^Bearer (bbr_[a-f0-9]{64})$/)?.[1];if(!raw)return reply({error:"Unauthorized"},401);
  const key=await db.from("assistant_api_keys").select("id,client_id,scopes,revoked_at").eq("key_hash",await hashAssistantKey(raw)).maybeSingle();
  if(key.error)return reply({error:"Assistant access unavailable"},503);
  if(!key.data||key.data.revoked_at||key.data.client_id!==RICK_ID)return reply({error:"Unauthorized"},401);
  if(!key.data.scopes.includes("diary:write"))return reply({error:"Scope required"},403);
  const reader=request.body?.getReader();if(!reader)return reply({error:"Invalid food input"},400);
  let text="",size=0;const decoder=new TextDecoder();
  while(true){const c=await reader.read();if(c.done)break;size+=c.value.byteLength;if(size>128000){await reader.cancel();return reply({error:"Food request too large"},400);}text+=decoder.decode(c.value,{stream:true});}text+=decoder.decode();
  let json:unknown;try{json=JSON.parse(text);}catch{return reply({error:"Invalid JSON"},400);}
  const input=foodLogInput.safeParse(json);if(!input.success)return reply({error:"Invalid food input"},400);
  const limit=await db.rpc("consume_assistant_request",{_key:key.data.id});if(limit.error)return reply({error:"Assistant access unavailable"},503);if(!limit.data)return reply({error:"Rate limit exceeded"},429);
  const data=input.data,date=data.date??newYorkDate();
  // Replays need no USDA requests. The atomic save rechecks receipts under a lock too.
  if(data.client_request_id){const receipt=await db.from("assistant_food_logs").select("response").eq("client_id",key.data.client_id).eq("request_id",data.client_request_id).maybeSingle();if(receipt.error)return reply({error:"Couldn't check duplicate request"},503);if(receipt.data){const used=await db.from("assistant_api_keys").update({last_used_at:new Date().toISOString()}).eq("id",key.data.id).is("revoked_at",null);if(used.error)return reply({error:"Assistant access unavailable"},503);return reply({...receipt.data.response,replayed:true});}}
  const rows:any[]=[],unresolved:any[]=[];
  for(const item of data.items){
   let food:Food;let custom=false;let candidates:ReturnType<typeof searchMatches>=[];
   if(nutrients.every(n=>item[n]!==undefined)){
    custom=true;food=makeCustomFood({name:item.name||item.query,servingDescription:item.unit,quantity:item.amount,calories:item.calories,protein:item.protein,carbs:item.carbs,fat:item.fat}).food;
   }else{
    let id=item.fdcId;
    if(!id){const query=item.query||item.name||"";const search=await provider(process.env["USDA_API_KEY"],"foods/search",{query,pageSize:20});if("error" in search)return reply({error:"USDA unavailable. No foods were saved."},503);candidates=searchMatches(search.data);id=confidentFood(query,candidates)?.id;}
    if(!id){unresolved.push({input:item,candidates:candidates.slice(0,5)});continue;}
    const detail=await provider(process.env["USDA_API_KEY"],`food/${id}`);if("error" in detail)return reply({error:"USDA unavailable. No foods were saved."},503);food=parseFdc(detail.data);
    if(food.id!==id||!food.name){unresolved.push({input:item,candidates:candidates.slice(0,5)});continue;}
   }
   try{
    // Custom values describe ONE user-specified unit, not inferred gram nutrition.
    const unit=custom?"serving":item.unit;
    const totals=scaleFood(food,item.amount,unit);
    const grams=custom||unit==="serving"&&!food.servingGrams?null:portionGrams(food,item.amount,unit);
    if(nutrients.some(n=>totals[n]!==null&&!Number.isFinite(totals[n])))return reply({error:"Food totals are out of range"},400);
    rows.push({food,amount:item.amount,unit,portion_quantity:item.amount,portion_unit:unit==="serving"?food.servingDescription?`serving (${food.servingDescription})`:"label serving":unit,portion_grams:grams,...totals});
   }catch{unresolved.push({input:item,candidates:candidates.length?candidates.slice(0,5):[{id:food.id,name:food.name,brand:food.brand,source:food.source}],reason:"No validated conversion for this portion."});}
  }
  const saved=await db.rpc("log_assistant_food",{_key:key.data.id,_payload:{date,meal:data.meal,client_request_id:data.client_request_id,rows,unresolved,totals:totalNutrients(rows).values}});
  if(saved.error)return reply({error:"Couldn't save foods. No foods were saved."},503);return reply(saved.data);
 }catch{return reply({error:"Food logging unavailable. No foods were saved."},503);}
}
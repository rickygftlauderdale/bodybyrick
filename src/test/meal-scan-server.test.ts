// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("@tanstack/react-start",()=>({createServerFn:()=>({middleware(){return this;},inputValidator(schema:{parse:(v:unknown)=>unknown}){return {handler:(fn:(args:unknown)=>unknown)=>(args:{data:unknown;context:unknown})=>fn({...args,data:schema.parse(args.data)})};}})}));
vi.mock("@tanstack/react-start/server",()=>({setResponseHeader:vi.fn()}));
vi.mock("@/integrations/supabase/auth-middleware",()=>({requireSupabaseAuth:{}}));
import { runMealScan, matchItems } from "@/lib/meal-scan.server";
import { scanMeal } from "@/lib/meal-scan.functions";
import { mealForTime, pickUnit, MAX_IMAGE_BYTES } from "@/lib/meal-scan";
import { RICK_ID } from "@/lib/self-training";
const fdc=(id:number,description:string)=>({fdcId:id,description,dataType:"Foundation",foodNutrients:[{nutrient:{id:1008,unitName:"kcal"},amount:155},{nutrient:{id:1003,unitName:"g"},amount:13},{nutrient:{id:1005,unitName:"g"},amount:1.1},{nutrient:{id:1004,unitName:"g"},amount:11}],foodPortions:[{gramWeight:50,portionDescription:"1 large",modifier:"large",amount:1}]});
function usda(search:Record<string,{fdcId:number;description:string;dataType:string}[]>){return vi.fn(async(_k:unknown,path:string,body?:{query:string})=>path==="foods/search"?{data:{foods:search[body!.query]??[]}}:{data:fdc(Number(path.split("/")[1]),"Egg, whole, cooked")}) as never;}
const gateway=(foods:unknown[],transcript="two eggs")=>vi.fn(async(url:string)=>url.endsWith("/audio/transcriptions")?new Response(`data: {"type":"transcript.text.done","text":"${transcript}"}\n\n`):Response.json({choices:[{message:{content:JSON.stringify({foods})}}]}));
const egg={name:"eggs",query:"egg whole cooked",amount:2,unit:"large",calories:150,protein:12,carbs:1,fat:10};
const input={kind:"voice" as const,mime:"audio/mp4",bytes:new Uint8Array([1,2,3]),base64:"AQID"};
describe("runMealScan",()=>{
 it("rejects over the daily cap without any AI call",async()=>{const f=gateway([egg]);const r=await runMealScan(input,{canRead:async()=>true,consume:async()=>false,aiKey:"k",fetcher:f as never});expect(r).toMatchObject({ok:false,code:"cap"});expect(f).not.toHaveBeenCalled();});
 it("rejects users without diary access before consuming a scan",async()=>{const consume=vi.fn(async()=>true),f=gateway([egg]);expect(await runMealScan(input,{canRead:async()=>false,consume,aiKey:"k",fetcher:f as never})).toMatchObject({ok:false,code:"access"});expect(consume).not.toHaveBeenCalled();expect(f).not.toHaveBeenCalled();});
 it("transcribes, parses with flash-lite and uses a confident unique USDA match",async()=>{const f=gateway([egg]);const r=await runMealScan(input,{canRead:async()=>true,consume:async()=>true,aiKey:"k",fetcher:f as never,usda:usda({"egg whole cooked":[{fdcId:9,description:"Egg whole cooked",dataType:"Foundation"},{fdcId:8,description:"Egg white raw",dataType:"Foundation"}]})});
  expect(r.ok&&r.transcript).toBe("two eggs");expect(r.ok&&r.items[0]?.food?.id).toBe(9);expect(r.ok&&r.items[0]?.unit).toBe("1 × 1 large");
  const body=JSON.parse((f.mock.calls[1] as unknown as [string,{body:string}])[1].body);expect(body.model).toBe("google/gemini-3.1-flash-lite");
  const form=(f.mock.calls[0] as unknown as [string,{body:FormData}])[1].body;expect(form.get("model")).toBe("openai/gpt-transcribe");});
 it.each([[402,"credits"],[429,"rate"]])("maps gateway %s to friendly %s",async(status,code)=>{const f=vi.fn(async()=>new Response("x",{status}));expect(await runMealScan(input,{canRead:async()=>true,consume:async()=>true,aiKey:"k",fetcher:f as never})).toMatchObject({ok:false,code});});
 it("reports nothing detected for empty transcripts and empty food lists",async()=>{expect(await runMealScan(input,{canRead:async()=>true,consume:async()=>true,aiKey:"k",fetcher:gateway([],"") as never})).toMatchObject({code:"nothing"});expect(await runMealScan({...input,kind:"photo",mime:"image/jpeg"},{canRead:async()=>true,consume:async()=>true,aiKey:"k",fetcher:gateway([]) as never})).toMatchObject({code:"nothing"});});
});
describe("matcher",()=>{
 it("auto-picks the best of several generic results and returns no candidate list",async()=>{const many=Array.from({length:8},(_,i)=>({fdcId:i+1,description:`Toast variant ${i}`,dataType:"Branded"}));const [item]=await matchItems([{...egg,name:"toast",query:"toast"}],"k",usda({toast:many}));expect(item?.food).not.toBeNull();expect(item?.candidates).toEqual([]);expect(item?.clarify).toBeUndefined();});
 it("pickUnit maps grams/ounces/portions and falls back safely",()=>{const food={id:1,name:"x",brand:"",source:"F",basis:"100g" as const,values:{calories:1,protein:1,carbs:1,fat:1},portions:[{label:"1 slice",grams:30}],servingGrams:null};expect(pickUnit(food,3,"ounces")).toEqual({amount:3,unit:"oz"});expect(pickUnit(food,2,"slices")).toEqual({amount:2,unit:"1 slice"});expect(pickUnit(food,1,"bowl")).toEqual({amount:100,unit:"g"});});
 it("defaults meal from New York time",()=>{expect(mealForTime(new Date("2026-11-24T13:00:00Z"))).toBe("breakfast");expect(mealForTime(new Date("2026-11-24T23:30:00Z"))).toBe("dinner");});
});
describe("scanMeal handler",()=>{
 const invoke=scanMeal as unknown as (a:{data:unknown;context:unknown})=>Promise<{ok:boolean;code?:string}>;
 const rpc=vi.fn(async()=>({data:true,error:null}));
 beforeEach(()=>rpc.mockClear());
 it("rejects scanning into another user's diary before any rpc",async()=>{expect(await invoke({data:{clientId:"00000000-0000-0000-0000-000000000002",kind:"voice",mime:"audio/mp4",data:"AQID"},context:{userId:RICK_ID,supabase:{rpc}}})).toMatchObject({ok:false,code:"access"});expect(rpc).not.toHaveBeenCalled();});
 it("rejects oversized photos and unsupported types without consuming a scan",async()=>{const big=Buffer.alloc(MAX_IMAGE_BYTES+10).toString("base64");expect(await invoke({data:{clientId:RICK_ID,kind:"photo",mime:"image/jpeg",data:big},context:{userId:RICK_ID,supabase:{rpc}}})).toMatchObject({code:"too_large"});expect(await invoke({data:{clientId:RICK_ID,kind:"photo",mime:"image/heic",data:"AQID"},context:{userId:RICK_ID,supabase:{rpc}}})).toMatchObject({code:"unsupported"});expect(rpc).not.toHaveBeenCalled();});
 it("rejects oversized audio at validation",async()=>{await expect(Promise.resolve().then(()=>invoke({data:{clientId:RICK_ID,kind:"voice",mime:"audio/webm",data:"A".repeat(10_000_000)},context:{userId:RICK_ID,supabase:{rpc}}}))).rejects.toThrow();});
});

// @vitest-environment node
import { beforeEach, expect, it, vi } from "vitest";
import { makeCustomFood } from "../lib/custom-food";
const { state }=vi.hoisted(()=>({state:{host:"localhost",rows:[] as Record<string,unknown>[]}}));
vi.mock("@tanstack/react-start",()=>({createServerFn:()=>({middleware(){return this;},inputValidator(schema:{parse:(v:unknown)=>unknown}){return {handler:(fn:(args:unknown)=>unknown)=>(args:{data:unknown;context:unknown})=>fn({...args,data:schema.parse(args.data)})};}})}));
vi.mock("@tanstack/react-start/server",()=>({getRequest:()=>({url:`https://${state.host}/test`}),setResponseHeader:vi.fn()}));
vi.mock("@/integrations/supabase/auth-middleware",()=>({requireSupabaseAuth:{}}));
import { saveFood } from "../lib/food-diary.functions";
const clientId="00000000-0000-0000-0000-000000000002";
const food=makeCustomFood({name:"Custom fixture",servingDescription:"1 plate",quantity:1,calories:200,protein:10,carbs:30,fat:0}).food;
const data={clientId,date:"2026-11-08",meal:"lunch",food,amount:1.5,unit:"serving"};
const context={userId:clientId,supabase:{from:()=>({insert:async(row:Record<string,unknown>)=>{state.rows.push(row);return {error:null};}})}};
const invoke=saveFood as unknown as (args:{data:unknown;context:typeof context})=>Promise<unknown>;
beforeEach(()=>{state.host="bodybyrickfitness.com";state.rows=[];});
it("actual save handler persists custom description/null grams and scaled values",async()=>{await invoke({data,context});expect(state.rows[0]).toMatchObject({client_id:clientId,portion_unit:"serving (1 plate)",portion_grams:null,calories:300,protein:15,carbs:45,fat:0});});
it("server rejects nonfinite/negative custom nutrition before writes",async()=>{for(const value of [NaN,Infinity,-1,null]) await expect(Promise.resolve().then(()=>invoke({data:{...data,food:{...food,values:{...food.values,carbs:value}}},context}))).rejects.toThrow();expect(state.rows).toHaveLength(0);});
it("server rejects cross-client saves on production",async()=>{await expect(invoke({data:{...data,clientId:"00000000-0000-0000-0000-000000000003"},context})).rejects.toThrow(/own foods/);expect(state.rows).toHaveLength(0);});
it.each(["bodybyrickfitness.com","bodybyrick.lovable.app"])("allows own custom food on production host %s",async host=>{state.host=host;await expect(invoke({data,context})).resolves.toEqual({ok:true});expect(state.rows).toHaveLength(1);});
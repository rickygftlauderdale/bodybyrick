// @vitest-environment node
import { beforeEach,expect,it } from "vitest";
import { assistantRead } from "@/lib/assistant-api.server";
import { hashAssistantKey,assistantWindow } from "@/lib/assistant-key";
import { RICK_ID } from "@/lib/self-training";
let raw:string,key:any,filters:[string,string,unknown][],allowed=true;
const db={rpc:async()=>({data:allowed}),from:(table:string)=>{
 const q:any={select:()=>q,eq:(column:string,value:unknown)=>{filters.push([table,column,value]);return q;},gte:()=>q,lte:()=>q,in:()=>q,is:()=>q,update:()=>q,order:()=>q,
 maybeSingle:async()=>({data:filters.some(([t,c,v])=>t==='assistant_api_keys'&&c==='key_hash'&&v===key.hash)?key:null}),
 then:(resolve:any)=>Promise.resolve({data:table==='food_diary_entries'?[{id:'own',diary_date:'2026-11-17',meal:'lunch',food:{name:'Custom bowl',source:'Custom',id:null},amount:1,unit:'serving',calories:100,protein:10,carbs:12,fat:2}]:table==='workout_sessions'?[{id:'own',session_date:'2026-11-17',name:'Own session',status:'submitted',client_comment:'Note',session_sets:[{exercise_position:0,exercise_name:'Squat',set_number:1,reps:8,weight:45.359237,comment:'Own set'}]}]:null,error:null}).then(resolve)};return q;
}};
beforeEach(async()=>{raw='bbr_'+Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,'0')).join('');key={id:'key',client_id:RICK_ID,scopes:['diary:read','workouts:read'],revoked_at:null,hash:await hashAssistantKey(raw)};filters=[];allowed=true;});
const request=(token?:string,query='from=2026-11-01&to=2026-11-17')=>new Request('https://example.test/api/public/diary/entries?'+query,{headers:token?{Authorization:'Bearer '+token}:{}});
it('missing and wrong keys return 401',async()=>{expect((await assistantRead(request(),'diary',db)).status).toBe(401);expect((await assistantRead(request(raw.replace(/.$/,raw.endsWith('a')?'b':'a')),'diary',db)).status).toBe(401);});
it('revoked key cannot be reused',async()=>{key.revoked_at='2026-11-17';expect((await assistantRead(request(raw),'diary',db)).status).toBe(401);expect((await assistantRead(request(raw),'workouts',db)).status).toBe(401);});
it('missing scopes return 403',async()=>{key.scopes=[];expect((await assistantRead(request(raw),'diary',db)).status).toBe(403);});
it('93 days inclusive allowed; oversized, reversed and invalid windows return 400',async()=>{expect(assistantWindow.safeParse({from:'2026-01-01',to:'2026-04-03'}).success).toBe(true);for(const query of ['from=2026-01-01&to=2026-04-04','from=2026-11-17&to=2026-11-01','from=2026-02-30&to=2026-03-01'])expect((await assistantRead(request(raw,query),'diary',db)).status).toBe(400);});
it('database limit returns 429',async()=>{allowed=false;expect((await assistantRead(request(raw),'diary',db)).status).toBe(429);});
it.each(['diary','workouts'] as const)('%s ignores supplied other client identity and binds query to Ricardo',async kind=>{
 const response=await assistantRead(request(raw,'from=2026-11-01&to=2026-11-17&clientId=other'),kind,db);expect(response.status).toBe(200);
 expect(filters).toContainEqual([kind==='diary'?'food_diary_entries':'workout_sessions','client_id',RICK_ID]);
 expect(filters.some(([,c,v])=>c==='client_id'&&v==='other')).toBe(false);
 const body=await response.json();if(kind==='diary'){expect(body.totals).toEqual({calories:100,protein:10,carbs:12,fat:2});expect(body.days[0].entries[0].fdcId).toBeNull();}else expect(body.sessions[0].exercises[0].sets[0]).toEqual({set_number:1,reps:8,weight:100,weight_unit:'lb',note:'Own set'});
});
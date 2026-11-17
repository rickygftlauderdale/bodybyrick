// @vitest-environment node
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { beforeAll,afterAll,beforeEach,expect,it } from "vitest";
import { assistantWorkoutLog,newYorkDate } from "@/lib/assistant-workout.server";
import { assistantRead } from "@/lib/assistant-api.server";
import { hashAssistantKey } from "@/lib/assistant-key";
import { RICK_ID } from "@/lib/self-training";
const pg=new PGlite();let raw:string,keyId:string;
const other="00000000-0000-0000-0000-000000000002";
const payload={date:"2026-11-17",name:"Upper push",notes:"Felt strong",exercises:[{name:"  barbell bench press ",sets:[{reps:10,weight_lb:185},{reps:8,weight_lb:195}]},{name:"Cable fly",sets:[{reps:12}]}]};
const db={from:(table:string)=>{
 let eq:[string,unknown][]=[],range:[string,string,unknown][]=[],changes:any;
 const run=async()=>{if(changes){await pg.query('UPDATE assistant_api_keys SET last_used_at=$1 WHERE id=$2',[changes.last_used_at,keyId]);return {data:null};}
 if(table==='assistant_api_keys'){const rows=await pg.query('SELECT * FROM assistant_api_keys WHERE key_hash=$1',[eq.find(([c])=>c==='key_hash')?.[1]]);return {data:rows.rows[0]??null};}
 const client=eq.find(([c])=>c==='client_id')?.[1];const rows=await pg.query<any>(`SELECT s.*,coalesce((SELECT jsonb_agg(t) FROM session_sets t WHERE t.session_id=s.id),'[]') session_sets FROM workout_sessions s WHERE client_id=$1 AND status IN ('submitted','in_progress') AND session_date BETWEEN $2 AND $3`,[client,range[0]?.[2],range[1]?.[2]]);return {data:rows.rows};};
 const q:any={select:()=>q,eq:(c:string,v:unknown)=>{eq.push([c,v]);return q;},gte:(c:string,v:unknown)=>{range.push([c,'>=',v]);return q;},lte:(c:string,v:unknown)=>{range.push([c,'<=',v]);return q;},in:()=>q,order:()=>q,is:()=>q,update:(v:any)=>{changes=v;return q;},maybeSingle:run,then:(r:any)=>run().then(r)};return q;
},rpc:async(name:string,args:any)=>{try{const r=await pg.query<any>(name==='consume_assistant_request'?'SELECT consume_assistant_request($1) result':'SELECT log_assistant_workout($1,$2::jsonb) result',name==='consume_assistant_request'?[args._key]:[args._key,JSON.stringify(args._payload)]);return {data:r.rows[0]?.result};}catch{return {error:true};}}};
beforeAll(async()=>{
 await pg.exec(`CREATE ROLE authenticated;CREATE ROLE anon;CREATE ROLE service_role;CREATE SCHEMA auth;CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$SELECT NULL::uuid$$;
 CREATE FUNCTION has_role(uuid,text) RETURNS boolean LANGUAGE sql AS $$SELECT true$$;
 CREATE TABLE coach_clients(client_id uuid,coach_id uuid);INSERT INTO coach_clients VALUES('${RICK_ID}','${RICK_ID}');
 CREATE FUNCTION coach_of(uuid) RETURNS uuid LANGUAGE sql AS $$SELECT coach_id FROM coach_clients WHERE client_id=$1$$;
 CREATE TABLE exercises(id uuid DEFAULT gen_random_uuid(),name text,created_by uuid);
 INSERT INTO exercises(name,created_by) VALUES('Barbell bench press','${RICK_ID}');
 CREATE TABLE workout_sessions(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),client_id uuid,coach_id uuid,name text,session_date date,status text,submitted_at timestamptz,client_comment text,client_workout_id uuid,assignment_id uuid,template_id uuid,coach_feedback text,feedback_at timestamptz,created_at timestamptz DEFAULT now());
 CREATE TABLE session_sets(id uuid DEFAULT gen_random_uuid(),session_id uuid REFERENCES workout_sessions(id),exercise_position int,exercise_name text,set_number int,reps int CHECK(reps>0),weight numeric,comment text);
 CREATE TABLE client_workouts(id uuid,client_id uuid,coach_id uuid,title text,week int,day int,status text);CREATE TABLE assignments(id uuid,client_id uuid,status text);CREATE TABLE profiles(id uuid,full_name text);CREATE TABLE notifications(user_id uuid,title text,body text,link text);`);
 const compat=readFileSync('drizzle/migrations/0011_p2_legacy_backfill_session_compatibility.sql','utf8');await pg.exec(compat.slice(compat.indexOf('CREATE OR REPLACE FUNCTION public.guard_session()')));
 await pg.exec('CREATE TRIGGER session_guard BEFORE INSERT OR UPDATE ON workout_sessions FOR EACH ROW EXECUTE FUNCTION guard_session();');
 await pg.exec(readFileSync('drizzle/migrations/0029_assistant_read_keys.sql','utf8'));await pg.exec(readFileSync('drizzle/migrations/0030_assistant_completed_workout_logs.sql','utf8'));
},30000);
afterAll(()=>pg.close());
beforeEach(async()=>{raw='bbr_'+Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,'0')).join('');keyId=(await pg.query<{id:string}>('INSERT INTO assistant_api_keys(client_id,key_hash,last_four,scopes) VALUES($1,$2,$3,$4) RETURNING id',[RICK_ID,await hashAssistantKey(raw),'test',['workouts:log','workouts:read']])).rows[0]?.id??'';});
const request=(body:unknown=payload,token:string|undefined=raw)=>new Request('https://example.test/api/public/workouts/log',{method:'POST',headers:token?{Authorization:'Bearer '+token}:{},body:JSON.stringify(body)});
it('missing, wrong and revoked keys return 401',async()=>{expect((await assistantWorkoutLog(request(payload,''),db)).status).toBe(401);expect((await assistantWorkoutLog(request(payload,raw.replace(/.$/,raw.endsWith('a')?'b':'a')),db)).status).toBe(401);await pg.query('UPDATE assistant_api_keys SET revoked_at=now() WHERE id=$1',[keyId]);expect((await assistantWorkoutLog(request(),db)).status).toBe(401);});
it('missing workouts:log returns 403',async()=>{await pg.query("UPDATE assistant_api_keys SET scopes=ARRAY['workouts:read'] WHERE id=$1",[keyId]);expect((await assistantWorkoutLog(request(),db)).status).toBe(403);});
it('limit returns 429',async()=>{await pg.query('UPDATE assistant_api_keys SET request_count=60 WHERE id=$1',[keyId]);expect((await assistantWorkoutLog(request(),db)).status).toBe(429);});
it.each([{...payload,exercises:[]},{...payload,date:'2026-02-30'},{...payload,exercises:Array(41).fill(payload.exercises[0])},{...payload,exercises:[{name:'x',sets:Array(21).fill({reps:1})}]},{...payload,exercises:[{name:'x',sets:[{reps:0}]}]},{...payload,exercises:[{name:'x',sets:[{reps:1,weight_lb:2001}]}]}])('invalid input returns 400',async body=>{expect((await assistantWorkoutLog(request(body),db)).status).toBe(400);});
it('idempotent submitted history rows store kg and GET returns lb; supplied client identity ignored',async()=>{
 const body={...payload,client_request_id:'retry-1',client_id:other};const first=await (await assistantWorkoutLog(request(body),db)).json();expect(first.ok).toBe(true);expect(first.replayed).toBe(false);
 const replay=await (await assistantWorkoutLog(request({...body,name:'Changed'}),db)).json();expect(replay.replayed).toBe(true);expect(replay.session).toEqual(first.session);
 const row=(await pg.query<any>('SELECT * FROM workout_sessions WHERE id=$1',[first.session.id])).rows[0];expect(row.client_id).toBe(RICK_ID);expect(row.coach_id).toBe(RICK_ID);expect(row.status).toBe('submitted');expect(row.submitted_at).not.toBeNull();expect(row.client_comment).toBe('Felt strong');expect(row.client_workout_id).toBeNull();
 expect((await pg.query('SELECT * FROM workout_sessions WHERE client_id=$1',[other])).rows).toHaveLength(0);
 const sets=(await pg.query<any>('SELECT * FROM session_sets WHERE session_id=$1 ORDER BY exercise_position,set_number',[first.session.id])).rows;expect(sets).toHaveLength(3);expect(Number(sets[0].weight)).toBeCloseTo(83.91458845,8);expect(sets[0].exercise_position).toBe(0);expect(sets[0].set_number).toBe(1);expect(sets[2].weight).toBeNull();expect(first.session.exercises[0].matched).toBe(true);expect(first.session.exercises[1].matched).toBe(false);
 const get=await assistantRead(new Request('https://example.test/api/public/workouts?from=2026-11-17&to=2026-11-17&client_id='+other,{headers:{Authorization:'Bearer '+raw}}),'workouts',db);const read=await get.json();expect(read.sessions.some((s:any)=>s.id===first.session.id&&s.status==='submitted')).toBe(true);expect(read.sessions.find((s:any)=>s.id===first.session.id).exercises[0].sets[0].weight).toBe(185);
 expect((await pg.query('SELECT * FROM assistant_workout_logs WHERE session_id=$1',[first.session.id])).rows).toHaveLength(1);
});
it('set failure rolls back session and idempotency receipt',async()=>{const count=(await pg.query('SELECT * FROM workout_sessions')).rows.length;await expect(pg.query('SELECT log_assistant_workout($1,$2::jsonb)',[keyId,JSON.stringify({...payload,client_request_id:'failure',exercises:[{name:'x',sets:[{reps:0}]}]})])).rejects.toThrow();expect((await pg.query('SELECT * FROM workout_sessions')).rows).toHaveLength(count);expect((await pg.query("SELECT * FROM assistant_workout_logs WHERE request_id='failure'")).rows).toHaveLength(0);});
it('ordinary users have no receipt or logging RPC permissions',async()=>{await pg.exec('SET ROLE authenticated');try{await expect(pg.query('SELECT * FROM assistant_workout_logs')).rejects.toThrow(/permission/);await expect(pg.query('SELECT log_assistant_workout($1,$2::jsonb)',[keyId,JSON.stringify(payload)])).rejects.toThrow(/permission/);}finally{await pg.exec('RESET ROLE');}});
it('omitted date uses New York calendar day',()=>{expect(newYorkDate(new Date('2026-11-18T02:00:00Z'))).toBe('2026-11-17');});
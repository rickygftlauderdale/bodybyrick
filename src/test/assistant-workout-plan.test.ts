// @vitest-environment node
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { beforeAll,afterAll,beforeEach,expect,it } from "vitest";
import { assistantWorkoutPlan,parsePlanTarget } from "@/lib/assistant-plan.server";
import { hashAssistantKey } from "@/lib/assistant-key";
import { RICK_ID } from "@/lib/self-training";
import { assistantWorkoutTemplates } from "@/lib/assistant-templates.server";
const pg=new PGlite();let raw:string,keyId:string;
const other="00000000-0000-0000-0000-000000000002";
const payload={date:"2026-11-17",name:"B Protocol (back squat)",coach_note:"B Protocol coach note",exercises:[{name:"Back squat",group:"A",target:"5x5"},{name:"Lying leg curl",group:"B2",target:"3 x 12"},{name:"Leg extension",group:"B1",target:"3 x 8-12",notes:"Controlled"},{name:"RDL",group:"C",target:"2 x 17"},{name:"Weighted bridges",group:"D",target:"2 x 17"},{name:"Incline weighted abs",group:"E",target:"5 x 0:21"}]};
const db={from:()=>{let hash:unknown;const q:any={select:()=>q,eq:(_c:string,v:unknown)=>{hash=v;return q;},maybeSingle:async()=>({data:(await pg.query('SELECT * FROM assistant_api_keys WHERE key_hash=$1',[hash])).rows[0]??null})};return q;},rpc:async(name:string,args:any)=>{try{const allowed=['consume_assistant_request','log_assistant_workout_plan','read_assistant_workout_templates','save_assistant_workout_template'];if(!allowed.includes(name))throw new Error('Unexpected RPC');const r=await pg.query<any>(`SELECT ${name}($1${name==='consume_assistant_request'?'':',$2::jsonb'}) result`,name==='consume_assistant_request'?[args._key]:[args._key,JSON.stringify(args._payload)]);return {data:r.rows[0]?.result};}catch{return {error:true};}}};
beforeAll(async()=>{
 await pg.exec(`CREATE ROLE authenticated;CREATE ROLE anon;CREATE ROLE service_role;CREATE SCHEMA auth;CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$SELECT NULL::uuid$$;CREATE FUNCTION has_role(uuid,text) RETURNS boolean LANGUAGE sql AS $$SELECT true$$;
 CREATE TABLE exercises(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),name text,created_by uuid);INSERT INTO exercises(name,created_by) VALUES('Back squat','${RICK_ID}'),('RDL','${other}');
 CREATE TABLE client_workouts(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),client_id uuid,coach_id uuid,program_name text,week int,day int,scheduled_date date,title text,instructions text,status text);
 CREATE TABLE client_blocks(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),workout_id uuid REFERENCES client_workouts(id),position int,label text,kind text CHECK(kind IN ('straight','superset','circuit')),section_type text DEFAULT 'Strength/Power');
 CREATE TABLE client_exercises(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),block_id uuid REFERENCES client_blocks(id),position int,exercise_id uuid,name text,notes text);
 CREATE TABLE client_sets(exercise_row_id uuid REFERENCES client_exercises(id),set_number int,reps_min int CHECK(reps_min>0),reps_max int CHECK(reps_max>=reps_min),duration_sec int CHECK(duration_sec>0),duration_max_sec int CHECK(duration_max_sec>=duration_sec),target_weight_kg numeric,rpe numeric,rir numeric,pct_1rm numeric,note text DEFAULT '');
 CREATE TABLE workout_sessions(id uuid,client_workout_id uuid);`);
 await pg.exec(readFileSync('drizzle/migrations/0029_assistant_read_keys.sql','utf8'));await pg.exec(readFileSync('drizzle/migrations/0032_assistant_workout_plans.sql','utf8'));
 await pg.exec(readFileSync('drizzle/migrations/0009_p2_program_structure.sql','utf8').split('CREATE TABLE public.client_workouts')[0] ?? '');
 await pg.exec('ALTER TABLE programs ADD COLUMN archived_at timestamptz;ALTER TABLE program_sets ADD COLUMN duration_max_sec int;');
 await pg.exec(readFileSync('drizzle/migrations/0033_assistant_saved_workout_library.sql','utf8'));
 await pg.exec(readFileSync('drizzle/migrations/0034_fix_assistant_template_reads_and_copy.sql','utf8'));
},30000);
afterAll(()=>pg.close());
beforeEach(async()=>{raw='bbr_'+Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,'0')).join('');keyId=(await pg.query<{id:string}>('INSERT INTO assistant_api_keys(client_id,key_hash,last_four,scopes) VALUES($1,$2,$3,$4) RETURNING id',[RICK_ID,await hashAssistantKey(raw),'test',['workouts:plan']])).rows[0]?.id??'';});
const request=(body:unknown=payload,token=raw)=>new Request('https://example.test/api/public/workouts/plan',{method:'POST',headers:{Authorization:'Bearer '+token},body:JSON.stringify(body)});
it('missing malformed unknown and revoked keys return 401',async()=>{
 for(const token of ['', 'bbr_bad','bbr_'+'f'.repeat(64)])expect((await assistantWorkoutPlan(request(payload,token),db)).status).toBe(401);
 await pg.query('UPDATE assistant_api_keys SET revoked_at=now() WHERE id=$1',[keyId]);expect((await assistantWorkoutPlan(request(),db)).status).toBe(401);
});
it('wrong key owner cannot write',async()=>{const count=(await pg.query('SELECT * FROM client_workouts')).rows.length;const wrong={...db,from:()=>{const q:any={select:()=>q,eq:()=>q,maybeSingle:async()=>({data:{id:keyId,client_id:other,scopes:['workouts:plan']}})};return q;}};expect((await assistantWorkoutPlan(request(),wrong)).status).toBe(401);expect((await pg.query('SELECT * FROM client_workouts')).rows).toHaveLength(count);});
it('scope and rate limits are enforced',async()=>{await pg.query("UPDATE assistant_api_keys SET scopes=ARRAY['workouts:read'] WHERE id=$1",[keyId]);expect((await assistantWorkoutPlan(request(),db)).status).toBe(403);await pg.query("UPDATE assistant_api_keys SET scopes=ARRAY['workouts:plan'],request_count=60 WHERE id=$1",[keyId]);expect((await assistantWorkoutPlan(request(),db)).status).toBe(429);});
it.each([{...payload,date:'2026-02-30'},{...payload,exercises:[]},{...payload,name:' '},{...payload,name:'x'.repeat(201)},{...payload,exercises:Array(41).fill(payload.exercises[0])},...['bad','21 x 5','0 x 5','5 x 0','5 x 10001','5 x 12-8','5 x 1:60'].map(target=>({...payload,exercises:[{name:'x',group:'A',target}]})),{...payload,exercises:[{name:'x',group:'BAD',target:'5x5'}]}])('invalid workout saves nothing',async body=>{const count=(await pg.query('SELECT * FROM client_workouts')).rows.length;expect((await assistantWorkoutPlan(request(body),db)).status).toBe(400);expect((await pg.query('SELECT * FROM client_workouts')).rows).toHaveLength(count);});
it('oversize or malformed JSON is rejected before saving',async()=>{expect((await assistantWorkoutPlan(request({...payload,coach_note:'x'.repeat(129000)}),db)).status).toBe(400);expect((await assistantWorkoutPlan(new Request('https://example.test',{method:'POST',headers:{Authorization:'Bearer '+raw},body:'{bad'}),db)).status).toBe(400);});
it('assigned copy, sorted superset, timed sets, library matches and atomic replay',async()=>{
 const response=await assistantWorkoutPlan(request({...payload,client_id:other,client_request_id:'plan-1'}),db);expect(response.headers.get('Cache-Control')).toBe('no-store');const first=await response.json();expect(first.ok).toBe(true);expect(first.replayed).toBe(false);
 const replay=await (await assistantWorkoutPlan(request({...payload,client_request_id:'plan-1',name:'Changed'}),db)).json();expect(replay.replayed).toBe(true);expect(replay.workout).toEqual(first.workout);
 const rows=(await pg.query<any>('SELECT * FROM client_workouts WHERE id=$1',[first.workout.id])).rows;expect(rows).toHaveLength(1);expect(rows[0]).toMatchObject({client_id:RICK_ID,coach_id:RICK_ID,status:'assigned',title:payload.name,instructions:payload.coach_note});expect(new Date(rows[0].scheduled_date).toISOString().slice(0,10)).toBe('2026-11-17');expect((await pg.query('SELECT * FROM workout_sessions')).rows).toHaveLength(0);expect((await pg.query('SELECT * FROM client_workouts WHERE client_id=$1',[other])).rows).toHaveLength(0);
 const blocks=(await pg.query<any>('SELECT * FROM client_blocks WHERE workout_id=$1 ORDER BY position',[first.workout.id])).rows;expect(blocks.map(b=>[b.label,b.kind])).toEqual([['A','straight'],['B','superset'],['C','straight'],['D','straight'],['E','straight']]);
 expect((await pg.query<any>('SELECT name FROM client_exercises WHERE block_id=$1 ORDER BY position',[blocks[1].id])).rows.map(e=>e.name)).toEqual(['Leg extension','Lying leg curl']);
 expect((await pg.query<any>('SELECT s.* FROM client_sets s JOIN client_exercises e ON e.id=s.exercise_row_id WHERE e.block_id=$1',[blocks[4].id])).rows.map(s=>s.duration_sec)).toEqual([21,21,21,21,21]);
 expect(first.workout.exercises[0].matched).toBe(true);expect(first.workout.exercises.find((e:any)=>e.name==='RDL').matched).toBe(false);expect((await pg.query('SELECT * FROM assistant_workout_plans WHERE workout_id=$1',[first.workout.id])).rows).toHaveLength(1);
});
it('seconds and time ranges parse accurately',()=>{expect(parsePlanTarget('5 x 21s')).toMatchObject({count:5,duration_sec:21});expect(parsePlanTarget('2 x 1:00-1:30')).toMatchObject({duration_sec:60,duration_max_sec:90});});
it('a failed set insert rolls back the workout tree and receipt',async()=>{const count=(await pg.query('SELECT * FROM client_workouts')).rows.length;await expect(pg.query('SELECT log_assistant_workout_plan($1,$2::jsonb)',[keyId,JSON.stringify({date:payload.date,name:'Rollback',client_request_id:'fail',blocks:[{label:'A',kind:'straight',exercises:[{name:'x',group:'A',target:'bad',prescription:{count:1,reps_min:5,reps_max:2}}]}]})])).rejects.toThrow();expect((await pg.query('SELECT * FROM client_workouts')).rows).toHaveLength(count);expect((await pg.query("SELECT * FROM assistant_workout_plans WHERE request_id='fail'")).rows).toHaveLength(0);});
it('three exercises sharing a letter create a circuit; instructions wins',async()=>{const r=await (await assistantWorkoutPlan(request({...payload,instructions:'Preferred',exercises:['C3','C1','C2'].map(group=>({name:group,group,target:'1x1'}))}),db)).json();expect(r.workout.instructions).toBe('Preferred');expect(r.workout.exercises.map((e:any)=>e.group)).toEqual(['C1','C2','C3']);expect((await pg.query<any>('SELECT kind FROM client_blocks WHERE workout_id=$1',[r.workout.id])).rows[0]?.kind).toBe('circuit');});
it('receipt and RPC are unavailable to ordinary roles',async()=>{await pg.exec('SET ROLE authenticated');try{await expect(pg.query('SELECT * FROM assistant_workout_plans')).rejects.toThrow(/permission/);await expect(pg.query('SELECT log_assistant_workout_plan($1,$2)',[keyId,JSON.stringify(payload)])).rejects.toThrow(/permission/);}finally{await pg.exec('RESET ROLE');}});
const templateRequest=(body:unknown=payload,method='POST',token=raw)=>new Request('https://example.test/api/public/workout_templates',{method,headers:{Authorization:'Bearer '+token},...(method==='POST'?{body:JSON.stringify(body)}:{})});
async function saveTemplate(body:unknown=payload){const r=await assistantWorkoutTemplates(templateRequest(body),db);expect(r.status).toBe(200);return (await r.json()).template;}
it('template creation uses plan scope, reads use read scope, and no scopes change',async()=>{
 const t=await saveTemplate();expect((await assistantWorkoutTemplates(templateRequest(null,'GET'),db)).status).toBe(403);
 await pg.query("UPDATE assistant_api_keys SET scopes=ARRAY['workouts:read'] WHERE id=$1",[keyId]);
 expect((await assistantWorkoutTemplates(templateRequest(),db)).status).toBe(403);
 expect((await assistantWorkoutTemplates(templateRequest(null,'GET'),db,t.id)).status).toBe(200);
 expect((await pg.query<any>('SELECT scopes FROM assistant_api_keys WHERE id=$1',[keyId])).rows[0]?.scopes).toEqual(['workouts:read']);
});
it('template missing malformed unknown revoked and other-owner keys are denied',async()=>{
 for(const token of ['','bbr_bad','bbr_'+'f'.repeat(64)])expect((await assistantWorkoutTemplates(templateRequest(payload,'POST',token),db)).status).toBe(401);
 await pg.query('UPDATE assistant_api_keys SET revoked_at=now() WHERE id=$1',[keyId]);expect((await assistantWorkoutTemplates(templateRequest(),db)).status).toBe(401);
 const wrong={...db,from:()=>{const q:any={select:()=>q,eq:()=>q,maybeSingle:async()=>({data:{id:keyId,client_id:other,scopes:['workouts:plan','workouts:read']}})};return q;}};
 expect((await assistantWorkoutTemplates(templateRequest(),wrong)).status).toBe(401);
});
it('templates share the 60 request rate limit',async()=>{await pg.query('UPDATE assistant_api_keys SET request_count=60 WHERE id=$1',[keyId]);expect((await assistantWorkoutTemplates(templateRequest(),db)).status).toBe(429);});
it.each([{name:' '},{name:'X',exercises:[]},{...payload,name:'x'.repeat(201)},{...payload,coach_note:'x'.repeat(10001)},{...payload,from_workout_id:'bad'},{name:'X',exercises:[{name:'x',group:'AA',target:'5x5'}]},{name:'X',exercises:[{name:'x',group:'A',target:'5x0'}]}])('invalid template saves no rows',async body=>{const count=(await pg.query('SELECT id FROM program_workouts')).rows.length;expect((await assistantWorkoutTemplates(templateRequest(body),db)).status).toBe(400);expect((await pg.query('SELECT id FROM program_workouts')).rows).toHaveLength(count);});
it('template bound and malformed JSON are rejected',async()=>{expect((await assistantWorkoutTemplates(templateRequest({...payload,coach_note:'x'.repeat(128001)}),db)).status).toBe(400);expect((await assistantWorkoutTemplates(new Request('https://example.test',{method:'POST',headers:{Authorization:'Bearer '+raw},body:'{'}),db)).status).toBe(400);});
it('template replay creates one tree; lists are newest first and only internal Ricardo templates',async()=>{
 const first=await saveTemplate({...payload,client_request_id:'template-replay'});const replay=await (await assistantWorkoutTemplates(templateRequest({...payload,name:'Changed',client_request_id:'template-replay'}),db)).json();expect(replay.replayed).toBe(true);expect(replay.template).toEqual(first);
 const latest=await saveTemplate({...payload,name:'Newest'});
 await pg.query("INSERT INTO programs(coach_id,name) VALUES($1,'Unrelated')",[other]);
 await pg.query("UPDATE assistant_api_keys SET scopes=ARRAY['workouts:read'] WHERE id=$1",[keyId]);
 const response=await assistantWorkoutTemplates(templateRequest(null,'GET'),db);expect(response.headers.get('Cache-Control')).toBe('no-store');const list=await response.json();expect(list.templates[0].id).toBe(latest.id);expect(list.templates.filter((t:any)=>t.id===first.id)).toHaveLength(1);expect(list.templates[0]).toEqual({id:latest.id,name:'Newest',exercise_count:6,created_at:latest.created_at});
 expect((await assistantWorkoutTemplates(templateRequest(null,'GET'),db,other)).status).toBe(404);
 expect((await pg.query<any>('SELECT * FROM programs WHERE assistant_library')).rows).toHaveLength(1);
 await pg.exec('SET ROLE authenticated');try{expect((await pg.query('SELECT * FROM programs WHERE assistant_library')).rows).toHaveLength(0);await expect(pg.query('SELECT * FROM assistant_template_receipts')).rejects.toThrow(/permission/);await expect(pg.query('SELECT save_assistant_workout_template($1,$2::jsonb)',[keyId,'{}'])).rejects.toThrow(/permission/);}finally{await pg.exec('RESET ROLE');}
});
it('copying own planned workout preserves prescriptions and rejects another client or missing workout',async()=>{
 const planned=await (await assistantWorkoutPlan(request(),db)).json();const t=await saveTemplate({name:'Copy',from_workout_id:planned.workout.id});expect(t.instructions).toBe(payload.coach_note);expect(t.exercise_count).toBe(6);expect(t.exercises.at(-1).target).toBe('5 x 21s');
 await pg.query('UPDATE client_workouts SET client_id=$1 WHERE id=$2',[other,planned.workout.id]);expect((await assistantWorkoutTemplates(templateRequest({name:'Bad',from_workout_id:planned.workout.id}),db)).status).toBe(404);expect((await assistantWorkoutTemplates(templateRequest({name:'Missing',from_workout_id:other}),db)).status).toBe(404);
});
it('plan from template defaults name/notes and accepts replacement exercises and overrides',async()=>{
 const t=await saveTemplate();const original=await (await assistantWorkoutPlan(request({template_id:t.id,date:'2026-11-17'}),db)).json();expect(original.workout).toMatchObject({name:payload.name,instructions:payload.coach_note,status:'assigned'});expect(original.workout.exercises).toHaveLength(6);
 const override=await (await assistantWorkoutPlan(request({template_id:t.id,name:'Override',instructions:'New notes',exercises:[{name:'Face pulls',group:'A',target:'3x15'}]}),db)).json();expect(override.workout).toMatchObject({name:'Override',instructions:'New notes',status:'assigned'});expect(override.workout.exercises).toHaveLength(1);expect((await pg.query('SELECT * FROM workout_sessions')).rows).toHaveLength(0);
});
it('compose filters groups, remaps successive pieces, appends extras and saves atomically with replay',async()=>{
 const t=await saveTemplate();const mix={name:'Mix A+B',date:'2026-11-18',compose:[{template_id:t.id,exercise_groups:['A','B1','B2']},{template_id:t.id,exercise_groups:['E']}],exercises:[{name:'Face pulls',group:'A',target:'3x15'}],save_as_template:true,save_as_template_name:'Saved mix',client_request_id:'mix'};
 const r=await (await assistantWorkoutPlan(request(mix),db)).json();expect(r.workout.exercises.map((e:any)=>e.group)).toEqual(['A','B1','B2','C','D']);expect(r.workout.status).toBe('assigned');expect(r.template_id).toBeTruthy();expect((await pg.query<any>('SELECT kind FROM client_blocks WHERE workout_id=$1 ORDER BY position',[r.workout.id])).rows.map(b=>b.kind)).toEqual(['straight','superset','straight','straight']);
 const replay=await (await assistantWorkoutPlan(request(mix),db)).json();expect(replay.template_id).toBe(r.template_id);expect(replay.replayed).toBe(true);expect((await pg.query<any>('SELECT title FROM program_workouts WHERE id=$1',[r.template_id])).rows[0]?.title).toBe('Saved mix');expect((await pg.query('SELECT * FROM workout_sessions')).rows).toHaveLength(0);
});
it('save_as_template without an explicit name uses the workout name',async()=>{const r=await (await assistantWorkoutPlan(request({...payload,save_as_template:true}),db)).json();expect((await pg.query<any>('SELECT title FROM program_workouts WHERE id=$1',[r.template_id])).rows[0]?.title).toBe(payload.name);});
it('invalid mix, unknown selection, missing template and combined exercise overflow save nothing',async()=>{
 const t=await saveTemplate();const before=(await pg.query('SELECT * FROM client_workouts')).rows.length;
 for(const body of [{name:'Mix',template_id:t.id,compose:[{template_id:t.id}]},{name:'Mix',compose:[{template_id:t.id,exercise_groups:['Z']}]},{name:'Mix',compose:Array(8).fill({template_id:t.id})}])expect((await assistantWorkoutPlan(request(body),db)).status).toBe(400);
 expect((await assistantWorkoutPlan(request({template_id:other}),db)).status).toBe(404);expect((await pg.query('SELECT * FROM client_workouts')).rows).toHaveLength(before);
});
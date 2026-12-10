// @vitest-environment node
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import seed from "@/data/bbr-templates-v2-seed.json";
import plan from "@/data/client-remap-plan.json";
const db = new PGlite();
const coach = "1fe3ff05-5438-40ba-a02b-fc96ced83984";
beforeAll(async () => {
 await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role; CREATE SCHEMA auth;
 CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
 CREATE TABLE profiles(id uuid PRIMARY KEY,email text); CREATE TABLE user_roles(user_id uuid,role text);
 INSERT INTO profiles VALUES('${coach}','rickygftlauderdale@gmail.com'); INSERT INTO user_roles VALUES('${coach}','coach');
 CREATE FUNCTION has_role(uuid,text) RETURNS boolean LANGUAGE sql AS $$ SELECT EXISTS(SELECT 1 FROM user_roles WHERE user_id=$1 AND role=$2) $$;
 CREATE TABLE exercises(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),created_by uuid,name text,tracking_type text,instructions text DEFAULT '',created_at timestamptz DEFAULT now());
 CREATE TABLE coach_clients(coach_id uuid,client_id uuid UNIQUE,status text,ends_at timestamptz);
 CREATE FUNCTION is_coach_of(uuid) RETURNS boolean LANGUAGE sql AS $$ SELECT EXISTS(SELECT 1 FROM coach_clients WHERE coach_id=auth.uid() AND client_id=$1) $$;
 CREATE TABLE workout_sessions(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),assignment_id uuid);
 CREATE TABLE session_sets(id uuid PRIMARY KEY DEFAULT gen_random_uuid());`);
 for (const name of ["0009_p2_program_structure","0010_p2_atomic_assignment_and_duplicates","0014_p2_protect_started_workout_copies","0016_set_target_ranges","0024_v2_templates_archive_restore_remap"]) await db.exec(readFileSync(`drizzle/migrations/${name}.sql`,"utf8"));
  // Apply the isolated date anchor before every remap test, including rollback.
  // Production migrations are read unchanged and never run against app data.
  const current=(await db.query<{d:string}>("SELECT CURRENT_DATE::text d")).rows[0]?.d;
  const sql=readFileSync("drizzle/migrations/0024_v2_templates_archive_restore_remap.sql","utf8");
  if(current!=="2026-11-09") {
   const fn=sql.slice(sql.indexOf("CREATE FUNCTION public.remap_bodybyrick_v2"),sql.indexOf("REVOKE ALL ON FUNCTION public.remap_bodybyrick_v2"));
   await db.exec(fn.replace("CREATE FUNCTION","CREATE OR REPLACE FUNCTION").replaceAll("'2026-11-09'::date","CURRENT_DATE"));
  }
 await db.exec(`SET request.jwt.claim.sub='${coach}'; INSERT INTO programs(name) VALUES('Old program');`);
 for (const c of plan.clients) {
  await db.query("INSERT INTO profiles VALUES($1,'client@test.invalid')",[c.client_id]);
  await db.query("INSERT INTO client_workouts(coach_id,client_id,scheduled_date,title) VALUES($1,$2,CURRENT_DATE,'Today'),($1,$2,CURRENT_DATE+1,'Old future')",[coach,c.client_id]);
  if (!["R2","P"].includes(c.initial)) await db.query("INSERT INTO coach_clients(coach_id,client_id,status) VALUES($1,$2,'active')",[coach,c.client_id]);
 }
},60000);
afterAll(()=>db.close());
const restore = () => db.query<{result:{programsAdded:number;programsArchived:number;exercisesAdded:number}}>("SELECT restore_bodybyrick_v2($1,$2::jsonb) result",[coach,JSON.stringify(seed)]);
describe.sequential("exact v2 template release",()=>{
 it("imports exactly six programs and 84 workouts, archives without deleting trees",async()=>{
  expect((await restore()).rows[0]?.result).toEqual({programsAdded:6,programsArchived:1,exercisesAdded:30});
  expect((await db.query<{n:number}>("SELECT count(*)::int n FROM program_workouts")).rows[0]?.n).toBe(84);
  expect((await db.query<{n:number}>("SELECT count(*)::int n FROM programs WHERE archived_at IS NOT NULL")).rows[0]?.n).toBe(1);
 });
 it("preserves every structured set value and exact note",async()=>{
  const rows=(await db.query<Record<string,unknown>>("SELECT * FROM program_sets")).rows;
  for(const p of seed.programs) for(const w of p.w) for(const b of w.b) for(const e of b.e) for(const s of e.s){
   const compact=s as Record<string,unknown>; const row=rows.find(r=>r['id']===s.id);
   expect(row).toBeDefined();
   for(const [short,long] of Object.entries({a:"reps_min",z:"reps_max",i:"rir",im:"rir_max",rs:"rest_sec",rm:"rest_max_sec",ps:"per_side",u:"duration_sec",um:"duration_max_sec",o:"note"})) {
    const actual=row?.[long]; const expected=compact[short]??(short==="o"?"":null);
    expect(actual===null?null:["rir","rir_max"].includes(long)?Number(actual):actual).toEqual(expected);
   }
  }
 });
 it("keeps weekday semantics, superset/circuit and instructions exactly",async()=>{
  for(const p of seed.programs){
   const rows=(await db.query<{day:number;instructions:string;id:string}>("SELECT id,day,instructions FROM program_workouts WHERE program_id=$1",[p.id])).rows;
   expect([...new Set(rows.map(w=>w.day))].sort()).toEqual(p.name.startsWith("Beginner")?[1,2,4,6]:[1,2,3,5,6]);
   for(const w of p.w) expect(rows.find(r=>r.id===w.id)?.instructions).toBe(w.i);
  }
  expect((await db.query<{n:number}>("SELECT count(*)::int n FROM program_blocks WHERE kind='superset'")).rows[0]?.n).toBe(66);
  expect((await db.query<{n:number}>("SELECT count(*)::int n FROM program_blocks WHERE kind='circuit'")).rows[0]?.n).toBe(3);
 });
 it("restores idempotently and rejects old ids and non-owner targets",async()=>{
  expect((await restore()).rows[0]?.result).toEqual({programsAdded:0,programsArchived:0,exercisesAdded:0});
  await expect(db.query("SELECT seed_bodybyrick_program($1,$2::jsonb)",[coach,JSON.stringify({id:"00000000-0000-0000-0000-000000000099"})])).rejects.toThrow("v2");
  await expect(db.query("SELECT restore_bodybyrick_v2($1,$2::jsonb)",[plan.clients[0]?.client_id,JSON.stringify(seed)])).rejects.toThrow("Coach Rick");
 });
 it("denies direct client execution of privileged restore/remap",async()=>{
  await db.exec("SET ROLE authenticated");
  await expect(restore()).rejects.toThrow("permission denied");
  await expect(db.query("SELECT remap_bodybyrick_v2($1,$2::jsonb)",[coach,JSON.stringify(plan)])).rejects.toThrow("permission denied");
  await db.exec("RESET ROLE");
 });
 it("rolls back all client deletes and new links when assignment fails mid-flight",async()=>{
  await db.query("UPDATE coach_clients SET status='pending' WHERE client_id=$1",[plan.clients[1]?.client_id]);
  const before=(await db.query("SELECT id FROM client_workouts ORDER BY id")).rows;
  await expect(db.query("SELECT remap_bodybyrick_v2($1,$2::jsonb)",[coach,JSON.stringify(plan)])).rejects.toThrow("active clients");
  expect((await db.query("SELECT id FROM client_workouts ORDER BY id")).rows).toEqual(before);
  expect((await db.query<{n:number}>("SELECT count(*)::int n FROM coach_clients")).rows[0]?.n).toBe(3);
  await db.query("UPDATE coach_clients SET status='active' WHERE client_id=$1",[plan.clients[1]?.client_id]);
 });
 it("remaps all five, preserves today and started futures, and copies all targets",async()=>{
  const started=(await db.query<{id:string}>("INSERT INTO client_workouts(coach_id,client_id,scheduled_date) VALUES($1,$2,CURRENT_DATE+2) RETURNING id",[coach,plan.clients[0]?.client_id])).rows[0]?.id;
  await db.query("INSERT INTO workout_sessions(client_workout_id) VALUES($1)",[started]);
  const today=(await db.query("SELECT id FROM client_workouts WHERE scheduled_date=CURRENT_DATE ORDER BY id")).rows;
  const r=(await db.query<{result:{futureAssigned:number}[]}>("SELECT remap_bodybyrick_v2($1,$2::jsonb) result",[coach,JSON.stringify(plan)])).rows[0]?.result;
  expect(r?.map(c=>c.futureAssigned)).toEqual([11,11,11,11,14]);
  expect((await db.query("SELECT id FROM client_workouts WHERE scheduled_date=CURRENT_DATE ORDER BY id")).rows).toEqual(today);
  expect((await db.query<{id:string}>("SELECT client_workout_id AS id FROM workout_sessions")).rows[0]?.id).toBe(started);
  expect((await db.query<{n:number}>("SELECT count(*)::int n FROM coach_clients WHERE status='active'")).rows[0]?.n).toBe(5);
  expect((await db.query<{n:number}>("SELECT count(*)::int n FROM client_workouts WHERE title='Old future'")).rows[0]?.n).toBe(0);
  expect((await db.query<{n:number}>("SELECT count(*)::int n FROM client_sets cs JOIN program_sets ps ON ps.id=cs.source_set_id WHERE (cs.reps_min,cs.reps_max,cs.rir,cs.rir_max,cs.rest_sec,cs.rest_max_sec,cs.per_side,cs.duration_sec,cs.duration_max_sec,cs.note) IS DISTINCT FROM (ps.reps_min,ps.reps_max,ps.rir,ps.rir_max,ps.rest_sec,ps.rest_max_sec,ps.per_side,ps.duration_sec,ps.duration_max_sec,ps.note)")).rows[0]?.n).toBe(0);
 },60000);
});
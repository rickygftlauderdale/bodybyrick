// @vitest-environment node
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
const db=new PGlite();
const coach="00000000-0000-0000-0000-000000000001", client="00000000-0000-0000-0000-000000000002";
let program:string, workout:string, set:string, copy:string;
beforeAll(async()=>{
  await db.exec(`CREATE ROLE authenticated; CREATE ROLE service_role; CREATE SCHEMA auth; CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$ SELECT nullif(current_setting('test.uid',true),'')::uuid $$; CREATE FUNCTION public.has_role(uuid,text) RETURNS boolean LANGUAGE sql AS $$ SELECT $1='${coach}'::uuid AND $2='coach' $$; CREATE TABLE exercises(id uuid PRIMARY KEY); CREATE TABLE coach_clients(coach_id uuid,client_id uuid,status text,ends_at timestamptz); CREATE FUNCTION is_coach_of(uuid) RETURNS boolean LANGUAGE sql AS $$ SELECT EXISTS(SELECT 1 FROM coach_clients WHERE coach_id=auth.uid() AND client_id=$1) $$; CREATE TABLE workout_sessions(id uuid PRIMARY KEY DEFAULT gen_random_uuid()); CREATE TABLE session_sets(id uuid PRIMARY KEY DEFAULT gen_random_uuid());`);
  await db.exec(readFileSync("drizzle/migrations/0009_p2_program_structure.sql","utf8"));
  await db.exec(readFileSync("drizzle/migrations/0010_p2_atomic_assignment_and_duplicates.sql","utf8"));
  await db.exec(readFileSync("drizzle/migrations/0012_p2_atomic_editor_save.sql","utf8"));
  await db.exec(readFileSync("drizzle/migrations/0013_p2_editor_row_validation.sql","utf8"));
  await db.exec(readFileSync("drizzle/migrations/0014_p2_protect_started_workout_copies.sql","utf8"));
  await db.exec(readFileSync("drizzle/migrations/0016_set_target_ranges.sql","utf8"));
  await db.exec(`SET test.uid='${coach}'; INSERT INTO coach_clients VALUES('${coach}','${client}','active',null);`);
  program=(await db.query<{id:string}>("INSERT INTO programs(name) VALUES('Physique') RETURNING id")).rows[0]?.id??"";
  workout=(await db.query<{id:string}>("INSERT INTO program_workouts(program_id,week,day,title) VALUES($1,2,3,'Original') RETURNING id",[program])).rows[0]?.id??"";
  const block=(await db.query<{id:string}>("INSERT INTO program_blocks(workout_id) VALUES($1) RETURNING id",[workout])).rows[0]?.id??"";
  const exercise=(await db.query<{id:string}>("INSERT INTO program_exercises(block_id,name) VALUES($1,'Squat snapshot') RETURNING id",[block])).rows[0]?.id??"";
  set=(await db.query<{id:string}>("INSERT INTO program_sets(exercise_row_id,set_number,reps_min,reps_max,rest_sec,rest_max_sec,rir,rir_max,per_side) VALUES($1,1,4,7,60,90,2,3,'leg') RETURNING id",[exercise])).rows[0]?.id??"";
  copy=(await db.query<{id:string}>("SELECT assign_program($1,$2,'2026-11-03') AS id",[program,client])).rows[0]?.id??"";
},30000);
afterAll(()=>db.close());
describe.sequential("P2 real Postgres copy rules",()=>{
  it("copies rest, range and per-side targets to client copies and rejects backwards ranges",async()=>{
    const r=(await db.query<{rest:number;rmax:number;rir_max:number;side:string}>("SELECT rest_sec AS rest,rest_max_sec AS rmax,rir_max::int AS rir_max,per_side AS side FROM client_sets WHERE source_set_id=$1",[set])).rows[0];
    expect(r).toEqual({rest:60,rmax:90,rir_max:3,side:"leg"});
    await expect(db.query("UPDATE program_sets SET rest_max_sec=30 WHERE id=$1",[set])).rejects.toThrow();
    await expect(db.query("UPDATE program_sets SET per_side='foot' WHERE id=$1",[set])).rejects.toThrow();
  });
  it("saves changed ids atomically and rolls back on invalid rows",async()=>{
    const diffs=[{deleted:[],inserted:[],updated:[{id:workout,title:"Temporary"}]},{deleted:[],inserted:[],updated:[]},{deleted:[],inserted:[],updated:[]},{deleted:[],inserted:[],updated:[{id:set,rpe:11}]}];
    await expect(db.query("SELECT save_workout_changes(false,$1::jsonb)",[JSON.stringify(diffs)])).rejects.toThrow();
    expect((await db.query<{title:string}>("SELECT title FROM program_workouts WHERE id=$1",[workout])).rows[0]?.title).toBe("Original");
    const valid=[{deleted:[],inserted:[],updated:[]},{deleted:[],inserted:[],updated:[]},{deleted:[],inserted:[],updated:[]},{deleted:[],inserted:[],updated:[{id:set,rpe:8}]}];
    await db.query("SELECT save_workout_changes(false,$1::jsonb)",[JSON.stringify(valid)]);
    expect((await db.query<{rpe:number}>("SELECT rpe::int AS rpe FROM program_sets WHERE id=$1",[set])).rows[0]?.rpe).toBe(8);
  });
  it("clients can only read their own eligible copies and cannot write them",async()=>{
    await db.exec(`GRANT USAGE ON SCHEMA auth TO authenticated; GRANT SELECT ON coach_clients TO authenticated; SET ROLE authenticated; SET test.uid='${client}';`);
    expect((await db.query<{n:number}>("SELECT count(*)::int AS n FROM client_sets")).rows[0]?.n).toBe(1);
    expect((await db.query<{n:number}>("WITH updated AS (UPDATE client_workouts SET title='Tampered' RETURNING id) SELECT count(*)::int AS n FROM updated")).rows[0]?.n).toBe(0);
    await db.exec("SET test.uid='00000000-0000-0000-0000-000000000099'");
    expect((await db.query<{n:number}>("SELECT count(*)::int AS n FROM client_sets")).rows[0]?.n).toBe(0);
    await db.exec(`RESET ROLE; SET test.uid='${coach}'; UPDATE coach_clients SET status='leaving',ends_at=now()+interval '1 day'; SET ROLE authenticated; SET test.uid='${client}';`);
    expect((await db.query<{n:number}>("SELECT count(*)::int AS n FROM client_sets")).rows[0]?.n).toBe(1);
    await db.exec("RESET ROLE; UPDATE coach_clients SET ends_at=now()-interval '1 day'; SET ROLE authenticated;");
    expect((await db.query<{n:number}>("SELECT count(*)::int AS n FROM client_sets")).rows[0]?.n).toBe(0);
    await db.exec(`RESET ROLE; SET test.uid='${coach}'; UPDATE coach_clients SET status='active',ends_at=null;`);
  });
  it("schedules Week 2 Day 3 nine days after start",async()=>{expect((await db.query<{date:string}>("SELECT scheduled_date::text AS date FROM client_workouts WHERE id=$1",[copy])).rows[0]?.date).toBe("2026-11-12");});
  it("keeps client targets unchanged after program edits",async()=>{await db.query("UPDATE program_sets SET reps_min=12,reps_max=12 WHERE id=$1",[set]);expect((await db.query<{reps_min:number}>("SELECT reps_min FROM client_sets WHERE source_set_id=$1",[set])).rows[0]?.reps_min).toBe(4);});
  it("reassigning makes new copies with current targets",async()=>{await db.query("SELECT assign_program($1,$2,'2026-12-01')",[program,client]);expect((await db.query<{n:number}>("SELECT count(*)::int AS n FROM client_workouts")).rows[0]?.n).toBe(2);expect((await db.query<{reps_min:number}>("SELECT reps_min FROM client_sets ORDER BY reps_min")).rows.map(r=>r.reps_min)).toEqual([4,12]);});
  it("client copy edits never alter the program",async()=>{await db.query("UPDATE client_workouts SET title='Personal edit' WHERE id=$1",[copy]);expect((await db.query<{title:string}>("SELECT title FROM program_workouts WHERE id=$1",[workout])).rows[0]?.title).toBe("Original");});
  it("refuses pending, leaving and declined assignment",async()=>{for(const status of ["pending","leaving","declined"]){await db.query("UPDATE coach_clients SET status=$1",[status]);await expect(db.query("SELECT assign_program($1,$2,'2026-11-03')",[program,client])).rejects.toThrow("active clients");}await db.exec("UPDATE coach_clients SET status='active'");});
  it("refuses a client assigning a program",async()=>{await db.exec(`SET test.uid='${client}'`);await expect(db.query("SELECT assign_program($1,$2,'2026-11-03')",[program,client])).rejects.toThrow();await db.exec(`SET test.uid='${coach}'`);});
  it("duplicates one workout into another week and day",async()=>{await db.query("SELECT duplicate_program_workout($1,$2,3,4)",[workout,program]);expect((await db.query<{n:number}>("SELECT count(*)::int AS n FROM program_workouts WHERE program_id=$1",[program])).rows[0]?.n).toBe(2);});
  it("duplicates an entire program with independent targets",async()=>{const r=await db.query<{id:string}>("SELECT duplicate_program($1) AS id",[program]);expect(r.rows[0]?.id).not.toBe(program);expect((await db.query<{n:number}>("SELECT count(*)::int AS n FROM program_workouts WHERE program_id=$1",[r.rows[0]?.id])).rows[0]?.n).toBe(2);});
  it("program deletion keeps copies and session links",async()=>{await db.query("INSERT INTO workout_sessions(client_workout_id) VALUES($1)",[copy]);await expect(db.query("UPDATE client_workouts SET title='Rewrite log' WHERE id=$1",[copy])).rejects.toThrow("already started");await db.query("DELETE FROM programs WHERE id=$1",[program]);expect((await db.query<{n:number}>("SELECT count(*)::int AS n FROM client_workouts")).rows[0]?.n).toBe(2);expect((await db.query<{source_program_workout_id:null}>("SELECT source_program_workout_id FROM client_workouts WHERE id=$1",[copy])).rows[0]?.source_program_workout_id).toBeNull();expect((await db.query<{client_workout_id:string}>("SELECT client_workout_id FROM workout_sessions")).rows[0]?.client_workout_id).toBe(copy);});
});
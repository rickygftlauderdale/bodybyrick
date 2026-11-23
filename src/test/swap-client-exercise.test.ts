// @vitest-environment node
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { beforeAll, afterAll, describe, it, expect } from "vitest";

const db = new PGlite();
const coach = "00000000-0000-0000-0000-000000000001", client = "00000000-0000-0000-0000-000000000002", other = "00000000-0000-0000-0000-000000000003";
const library = "00000000-0000-0000-0000-000000000010", replacement = "00000000-0000-0000-0000-000000000011";
let exercise = "", startedExercise = "", otherExercise = "", coachExercise = "", programExercise = "", session = "", copy = "";
async function one<T>(sql: string, values: unknown[] = []): Promise<T> { const row = (await db.query<T>(sql, values)).rows[0]; if (!row) throw new Error("Missing fixture row"); return row; }
const as = (uid: string) => db.exec(`SET test.uid='${uid}'`);
const swap = (id: string, lib: string | null, name: string | null = null, sets: unknown = null) => db.query("SELECT swap_client_exercise($1,$2,$3,null,$4::jsonb)", [id, lib, name, sets == null ? null : JSON.stringify(sets)]);
beforeAll(async () => {
  await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role; CREATE SCHEMA auth;
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$ SELECT nullif(current_setting('test.uid',true),'')::uuid $$;
    CREATE FUNCTION has_role(uuid,text) RETURNS boolean LANGUAGE sql AS $$ SELECT $1='${coach}'::uuid AND $2='coach' $$;
    CREATE TABLE exercises(id uuid PRIMARY KEY,name text,instructions text,cues text,created_by uuid);
    CREATE TABLE coach_clients(coach_id uuid,client_id uuid,status text,ends_at timestamptz);
    CREATE FUNCTION is_coach_of(uuid) RETURNS boolean LANGUAGE sql AS $$ SELECT EXISTS(SELECT 1 FROM coach_clients WHERE coach_id=auth.uid() AND client_id=$1) $$;
    CREATE FUNCTION has_coaching_access() RETURNS boolean LANGUAGE sql AS $$ SELECT EXISTS(SELECT 1 FROM coach_clients WHERE client_id=auth.uid() AND (status='active' OR status='leaving' AND ends_at>now())) $$;
    CREATE FUNCTION can_read_exercise_owner(uuid) RETURNS boolean LANGUAGE sql AS $$ SELECT $1=auth.uid() OR EXISTS(SELECT 1 FROM coach_clients WHERE coach_id=$1 AND client_id=auth.uid() AND status='active') $$;
    CREATE TABLE workout_sessions(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),status text DEFAULT 'in_progress');
    CREATE TABLE session_sets(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),session_id uuid REFERENCES workout_sessions,exercise_name text,exercise_position integer,set_number integer,weight numeric,reps integer,UNIQUE(session_id,exercise_position,set_number));`);
  for (const name of ["0009_p2_program_structure", "0010_p2_atomic_assignment_and_duplicates", "0014_p2_protect_started_workout_copies", "0016_set_target_ranges", "0018_p3_client_move_skip", "0036_swap_client_exercise"])
    await db.exec(readFileSync(`drizzle/migrations/${name}.sql`, "utf8"));
  await as(coach);
  await db.exec(`INSERT INTO coach_clients VALUES('${coach}','${client}','active',null),('${coach}','${other}','active',null),('${coach}','${coach}','active',null);
    INSERT INTO exercises VALUES('${library}','Squat','Original instructions','Cues','${coach}'),('${replacement}','Lunge','New instructions','New cues','${coach}');`);
  const p = await one<{id:string}>("INSERT INTO programs(name) VALUES('Source') RETURNING id");
  const w = await one<{id:string}>("INSERT INTO program_workouts(program_id,week,day) VALUES($1,1,1) RETURNING id", [p.id]);
  // A first block and a later block both with local exercise position zero exercise flattened-index matching.
  for (let i = 0; i < 2; i++) {
    const b = await one<{id:string}>("INSERT INTO program_blocks(workout_id,position) VALUES($1,$2) RETURNING id", [w.id,i]);
    const e = await one<{id:string}>("INSERT INTO program_exercises(block_id,name,exercise_id) VALUES($1,'Squat',$2) RETURNING id", [b.id,library]);
    programExercise=e.id;
    await db.query("INSERT INTO program_sets(exercise_row_id,set_number,reps_min,reps_max,target_weight_kg) VALUES($1,1,8,10,50)", [e.id]);
  }
  const make = async (who: string) => (await one<{id:string}>("SELECT copy_program_workout($1,$2,current_date) AS id", [w.id,who])).id;
  const row = async (wid: string) => (await one<{id:string}>("SELECT e.id FROM client_exercises e JOIN client_blocks b ON b.id=e.block_id WHERE b.workout_id=$1 ORDER BY b.position DESC LIMIT 1", [wid])).id;
  copy=await make(client); exercise=await row(copy);
  const started=await make(client); startedExercise=await row(started);
  otherExercise=await row(await make(other));
  coachExercise=await row(await make(coach));
  session=(await one<{id:string}>("INSERT INTO workout_sessions(client_workout_id) VALUES($1) RETURNING id", [started])).id;
  await db.query("INSERT INTO session_sets(session_id,exercise_name,exercise_position,set_number,weight,reps,client_set_id) SELECT $1,'Squat',1,1,55,9,id FROM client_sets WHERE exercise_row_id=$2", [session,startedExercise]);
  await db.query("INSERT INTO session_sets(session_id,exercise_name,exercise_position,set_number,weight,reps) VALUES($1,'Squat',1,2,60,8),($1,'Squat',0,1,40,12)", [session]);
  await db.exec("GRANT USAGE ON SCHEMA auth TO authenticated; GRANT SELECT ON coach_clients,workout_sessions TO authenticated;");
  await as(client);
}, 30000);
afterAll(() => db.close());
describe.sequential("Assigned-copy exercise swaps", () => {
  it("assignee swaps an assigned exercise, recording the original library identity", async () => {
    await swap(exercise,replacement);
    expect(await one("SELECT name,original_exercise_name,original_exercise_id,swapped_by,instructions FROM client_exercises WHERE id=$1", [exercise])).toEqual({name:"Lunge",original_exercise_name:"Squat",original_exercise_id:library,swapped_by:client,instructions:"New instructions\nNew cues"});
    expect(await one("SELECT reps_min,reps_max,target_weight_kg FROM client_sets WHERE exercise_row_id=$1", [exercise])).toEqual({reps_min:8,reps_max:10,target_weight_kg:"50"});
  });
  it("custom keeps first original and never creates a library row", async () => {
    await swap(exercise,null,"  Hill walk  ");
    expect(await one("SELECT name,exercise_id,original_exercise_name,original_exercise_id FROM client_exercises WHERE id=$1",[exercise])).toEqual({name:"Hill walk",exercise_id:null,original_exercise_name:"Squat",original_exercise_id:library});
    expect(await one("SELECT count(*)::int AS n FROM exercises")).toEqual({n:2});
  });
  it("in-progress swap renames linked and flattened-position extra logs without changing results", async () => {
    await swap(startedExercise,replacement);
    expect((await db.query("SELECT exercise_name,weight,reps FROM session_sets WHERE session_id=$1 AND exercise_position=1 ORDER BY set_number", [session])).rows).toEqual([{exercise_name:"Lunge",weight:"55",reps:9},{exercise_name:"Lunge",weight:"60",reps:8}]);
    expect(await one("SELECT exercise_name FROM session_sets WHERE session_id=$1 AND exercise_position=0",[session])).toEqual({exercise_name:"Squat"});
  });
  it("optional targets affect only selected exercise and retain existing logged set links", async () => {
    const before=await one<{id:string}>("SELECT id FROM client_sets WHERE exercise_row_id=$1",[startedExercise]);
    await swap(startedExercise,null,"Bike",[{set_number:1,duration_sec:120,note:"Easy"},{set_number:2,duration_sec:180}]);
    expect(await one("SELECT id,duration_sec,note FROM client_sets WHERE exercise_row_id=$1 AND set_number=1",[startedExercise])).toEqual({id:before.id,duration_sec:120,note:"Easy"});
    expect(await one("SELECT client_set_id FROM session_sets WHERE session_id=$1 AND exercise_position=1 AND set_number=1",[session])).toEqual({client_set_id:before.id});
    expect(await one("SELECT reps_min FROM client_sets WHERE exercise_row_id=$1",[otherExercise])).toEqual({reps_min:8});
    expect(await one("SELECT name FROM program_exercises WHERE id=$1",[programExercise])).toEqual({name:"Squat"});
  });
  it("invalid ranges roll back identity and targets", async () => {
    await expect(swap(startedExercise,null,"Bad",[{set_number:1,reps_min:10,reps_max:2}])).rejects.toThrow();
    expect(await one("SELECT name FROM client_exercises WHERE id=$1",[startedExercise])).toEqual({name:"Bike"});
  });
  it("logger upsert works after swap at the original flattened position", async () => {
    await db.query("INSERT INTO session_sets(session_id,exercise_name,exercise_position,set_number,weight,reps) VALUES($1,'Bike',1,2,65,7) ON CONFLICT(session_id,exercise_position,set_number) DO UPDATE SET exercise_name=excluded.exercise_name,weight=excluded.weight,reps=excluded.reps",[session]);
    expect(await one("SELECT exercise_name,weight,reps FROM session_sets WHERE session_id=$1 AND exercise_position=1 AND set_number=2",[session])).toEqual({exercise_name:"Bike",weight:"65",reps:7});
  });
  it("unset swap flag still blocks raw name and reps updates after start", async () => {
    await expect(db.query("UPDATE client_exercises SET name='Bypass' WHERE id=$1",[startedExercise])).rejects.toThrow(/already started/);
    await expect(db.query("UPDATE client_sets SET reps_min=1 WHERE exercise_row_id=$1",[startedExercise])).rejects.toThrow(/already started/);
  });
  it("different assignee and coach cannot swap another client's copy", async () => {
    await as(other); await expect(swap(exercise,replacement)).rejects.toThrow(/Only the assignee/);
    await as(coach); await expect(swap(exercise,replacement)).rejects.toThrow(/Only the assignee/);
    await as(client);
  });
  it("coach can swap his own My Training assigned copy", async () => {
    await as(coach); await swap(coachExercise,replacement);
    expect(await one("SELECT name,swapped_by FROM client_exercises WHERE id=$1",[coachExercise])).toEqual({name:"Lunge",swapped_by:coach});
    await as(client);
  });
  it("requires an eligible link and coaching access", async () => {
    await db.query("UPDATE coach_clients SET status='declined' WHERE client_id=$1",[client]);
    await expect(swap(exercise,replacement)).rejects.toThrow(/coaching access/);
    await db.query("UPDATE coach_clients SET status='active' WHERE client_id=$1",[client]);
  });
  it("unavailable library and conflicting/empty choices are rejected", async () => {
    await expect(swap(exercise,"00000000-0000-0000-0000-000000000099")).rejects.toThrow(/not available/);
    await expect(swap(exercise,replacement,"Custom")).rejects.toThrow(/Choose one/);
    await expect(swap(exercise,null,"  ")).rejects.toThrow(/Choose one/);
  });
  it("submitted session locks swaps, even if copy status is assigned", async () => {
    await db.query("UPDATE workout_sessions SET status='submitted' WHERE id=$1",[session]);
    await expect(swap(startedExercise,replacement)).rejects.toThrow(/Submitted/);
    await as(coach);
    await db.query("UPDATE client_workouts SET status='submitted' WHERE id=$1",[copy]);
    await as(client);
    await expect(swap(exercise,replacement)).rejects.toThrow(/Submitted/);
  });
  it("authenticated-only execution and select-only client policies remain", async () => {
    expect(await one("SELECT has_function_privilege('anon','swap_client_exercise(uuid,uuid,text,text,jsonb)','EXECUTE') AS allowed")).toEqual({allowed:false});
    await db.exec("SET ROLE authenticated"); await as(client);
    expect((await db.query("UPDATE client_exercises SET name='No policy' WHERE id=$1",[otherExercise])).affectedRows).toBe(0);
    await db.exec("RESET ROLE");
  });
});
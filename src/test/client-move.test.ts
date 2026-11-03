// @vitest-environment node
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const db = new PGlite();
const coach = "00000000-0000-0000-0000-000000000001", client = "00000000-0000-0000-0000-000000000002", other = "00000000-0000-0000-0000-000000000003";
let mine: string, theirs: string, started: string, startedSet: string;
const as = (uid: string) => db.exec(`SET test.uid='${uid}'`);
const one = async <T,>(sql: string, p: unknown[] = []) => (await db.query<T>(sql, p)).rows[0];

beforeAll(async () => {
  await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role; CREATE SCHEMA auth;
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$ SELECT nullif(current_setting('test.uid',true),'')::uuid $$;
    CREATE FUNCTION public.has_role(uuid,text) RETURNS boolean LANGUAGE sql AS $$ SELECT $1='${coach}'::uuid AND $2='coach' $$;
    CREATE TABLE exercises(id uuid PRIMARY KEY); CREATE TABLE coach_clients(coach_id uuid,client_id uuid,status text,ends_at timestamptz);
    CREATE FUNCTION is_coach_of(uuid) RETURNS boolean LANGUAGE sql AS $$ SELECT EXISTS(SELECT 1 FROM coach_clients WHERE coach_id=auth.uid() AND client_id=$1) $$;
    CREATE TABLE workout_sessions(id uuid PRIMARY KEY DEFAULT gen_random_uuid()); CREATE TABLE session_sets(id uuid PRIMARY KEY DEFAULT gen_random_uuid());`);
  for (const f of ["0009_p2_program_structure", "0010_p2_atomic_assignment_and_duplicates", "0012_p2_atomic_editor_save", "0013_p2_editor_row_validation", "0014_p2_protect_started_workout_copies", "0016_set_target_ranges", "0018_p3_client_move_skip"])
    await db.exec(readFileSync(`drizzle/migrations/${f}.sql`, "utf8"));
  await as(coach);
  await db.exec(`INSERT INTO coach_clients VALUES('${coach}','${client}','active',null),('${coach}','${other}','active',null)`);
  const program = (await one<{ id: string }>("INSERT INTO programs(name) VALUES('P') RETURNING id"))!.id;
  const w = (await one<{ id: string }>("INSERT INTO program_workouts(program_id,week,day,title) VALUES($1,1,1,'Legs') RETURNING id", [program]))!.id;
  const b = (await one<{ id: string }>("INSERT INTO program_blocks(workout_id) VALUES($1) RETURNING id", [w]))!.id;
  const e = (await one<{ id: string }>("INSERT INTO program_exercises(block_id,name) VALUES($1,'Squat') RETURNING id", [b]))!.id;
  await db.query("INSERT INTO program_sets(exercise_row_id,set_number,reps_min,reps_max) VALUES($1,1,8,10)", [e]);
  const copy = (start: string, who: string) => one<{ id: string }>("SELECT copy_program_workout($1,$2,$3) AS id", [w, who, start]).then(r => r!.id);
  mine = await copy("2026-11-03", client); started = await copy("2026-11-04", client); theirs = await copy("2026-11-03", other);
  await db.query("INSERT INTO workout_sessions(client_workout_id) VALUES($1)", [started]);
  startedSet = (await one<{ id: string }>("SELECT s.id FROM client_sets s JOIN client_exercises e ON e.id=s.exercise_row_id JOIN client_blocks b ON b.id=e.block_id WHERE b.workout_id=$1", [started]))!.id;
  await db.exec(`GRANT USAGE ON SCHEMA auth TO authenticated; GRANT SELECT ON coach_clients, workout_sessions TO authenticated; SET ROLE authenticated;`);
  await as(client);
}, 30000);
afterAll(() => db.close());

describe.sequential("P3 client move and skip", () => {
  it("lets a client move their workout and keeps the first original date across moves", async () => {
    await db.query("UPDATE client_workouts SET scheduled_date='2026-11-05' WHERE id=$1", [mine]);
    await db.query("UPDATE client_workouts SET scheduled_date='2026-10-01' WHERE id=$1", [mine]);
    expect(await one("SELECT scheduled_date::text AS d, original_date::text AS o FROM client_workouts WHERE id=$1", [mine])).toEqual({ d: "2026-10-01", o: "2026-11-03" });
  });
  it("lets a client skip and unskip but not submit or edit the title", async () => {
    await db.query("UPDATE client_workouts SET status='skipped' WHERE id=$1", [mine]);
    await db.query("UPDATE client_workouts SET status='assigned' WHERE id=$1", [mine]);
    await expect(db.query("UPDATE client_workouts SET status='submitted' WHERE id=$1", [mine])).rejects.toThrow();
    await expect(db.query("UPDATE client_workouts SET title='Mine now' WHERE id=$1", [mine])).rejects.toThrow(/move or skip/);
    await expect(db.query("UPDATE client_workouts SET original_date='2020-01-01' WHERE id=$1", [mine])).resolves.toBeDefined();
    expect((await one<{ o: string }>("SELECT original_date::text AS o FROM client_workouts WHERE id=$1", [mine]))?.o).toBe("2026-11-03");
  });
  it("blocks client edits to targets", async () => {
    const r = await db.query("UPDATE client_sets SET reps_min=1 WHERE id=$1", [startedSet]);
    expect(r.affectedRows).toBe(0);
  });
  it("allows moving a started workout while its sets stay locked", async () => {
    await db.query("UPDATE client_workouts SET scheduled_date='2026-11-06' WHERE id=$1", [started]);
    expect((await one<{ d: string }>("SELECT scheduled_date::text AS d FROM client_workouts WHERE id=$1", [started]))?.d).toBe("2026-11-06");
    await db.exec("RESET ROLE"); await as(coach);
    await expect(db.query("UPDATE client_sets SET reps_min=1 WHERE id=$1", [startedSet])).rejects.toThrow(/already started/);
    await db.exec("SET ROLE authenticated"); await as(client);
  });
  it("cannot touch another client's workout", async () => {
    const r = await db.query("UPDATE client_workouts SET scheduled_date='2026-12-01' WHERE id=$1", [theirs]);
    expect(r.affectedRows).toBe(0);
  });
});

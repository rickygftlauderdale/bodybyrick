// @vitest-environment node
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import seed from "@/data/bodybyrick-template-seed.json";

const db = new PGlite();
const coach = "00000000-0000-0000-0000-000000000001", client = "00000000-0000-0000-0000-000000000002";
beforeAll(async () => {
  await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role; CREATE SCHEMA auth;
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$ SELECT nullif(current_setting('test.uid',true),'')::uuid $$;
    CREATE TABLE user_roles(user_id uuid, role text);
    INSERT INTO user_roles VALUES('${coach}','coach'),('${client}','client');
    CREATE FUNCTION public.has_role(uuid,text) RETURNS boolean LANGUAGE sql AS $$ SELECT EXISTS(SELECT 1 FROM user_roles WHERE user_id=$1 AND role=$2) $$;
    CREATE TABLE exercises(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), created_by uuid, name text, tracking_type text, instructions text, created_at timestamptz DEFAULT now());
    CREATE TABLE exercise_alternates(exercise_id uuid, alternate_id uuid, PRIMARY KEY(exercise_id, alternate_id));
    CREATE TABLE coach_clients(coach_id uuid,client_id uuid,status text,ends_at timestamptz);
    CREATE FUNCTION is_coach_of(uuid) RETURNS boolean LANGUAGE sql AS $$ SELECT false $$;
    CREATE TABLE workout_sessions(id uuid PRIMARY KEY DEFAULT gen_random_uuid()); CREATE TABLE session_sets(id uuid PRIMARY KEY DEFAULT gen_random_uuid());`);
  await db.exec(readFileSync("drizzle/migrations/0009_p2_program_structure.sql", "utf8"));
  for (const f of ["0015_seed_program_template_functions", "0016_set_target_ranges", "0017_normalize_template_set_targets", "0020_beginner_simpler_workouts"]) await db.exec(readFileSync(`drizzle/migrations/${f}.sql`, "utf8"));
}, 60000);
afterAll(() => db.close());

const count = async (t: string) => (await db.query<{ n: number }>(`SELECT count(*)::int AS n FROM ${t}`)).rows[0]?.n;
async function runSeed() {
  const lib = (await db.query<{ n: number }>("SELECT seed_bodybyrick_library($1,$2::jsonb) AS n", [coach, JSON.stringify(seed.library)])).rows[0]?.n;
  let programs = 0;
  for (const p of seed.programs) if ((await db.query<{ ok: boolean }>("SELECT seed_bodybyrick_program($1,$2::jsonb) AS ok", [coach, JSON.stringify(p)])).rows[0]?.ok) programs++;
  return { lib, programs };
}

describe.sequential("starter template seed", () => {
  it("seeds the full set once, then is a no-op", async () => {
    expect(await runSeed()).toEqual({ lib: 76, programs: 21 });
    const before = { a: await count("exercise_alternates"), s: await count("program_sets") };
    expect(await runSeed()).toEqual({ lib: 0, programs: 0 });
    expect(await count("exercises")).toBe(76);
    expect(await count("programs")).toBe(21);
    expect(await count("program_workouts")).toBe(336);
    expect(await count("program_sets")).toBe(7402);
    expect((await db.query<{ n: number }>("SELECT count(rest_sec)::int AS n FROM program_sets")).rows[0]?.n).toBe(6950);
    expect((await db.query<{ n: number }>("SELECT count(per_side)::int AS n FROM program_sets")).rows[0]?.n).toBe(496);
    expect({ a: await count("exercise_alternates"), s: await count("program_sets") }).toEqual(before);
  }, 60000);
  it("refuses a non-coach target", async () => {
    await expect(db.query("SELECT seed_bodybyrick_library($1,$2::jsonb)", [client, JSON.stringify(seed.library)])).rejects.toThrow(/not a coach/);
    await expect(db.query("SELECT seed_bodybyrick_program($1,$2::jsonb)", [client, JSON.stringify(seed.programs[0])])).rejects.toThrow(/not a coach/);
  });
  it("beginner programs carry simpler names and plain how-to lines, still linked to the library", async () => {
    const r = await db.query<{ total: number; howto: number; linked: number }>(
      `SELECT count(*)::int total,
              count(*) filter (where e.notes like 'How to do it:%')::int howto,
              count(*) filter (where e.exercise_id is not null)::int linked
       FROM program_exercises e
       JOIN program_blocks b ON b.id = e.block_id
       JOIN program_workouts w ON w.id = b.workout_id
       JOIN programs p ON p.id = w.program_id
       WHERE right(trim(p.name), 8) = 'Beginner'`);
    expect(r.rows[0]).toEqual({ total: 744, howto: 744, linked: 744 });
    // display names are the simpler snapshot; the library keeps the original name
    const ren = await db.query<{ n: number; bad: number }>(
      `SELECT count(*)::int n,
              count(*) filter (where x.name = e.name)::int bad
       FROM program_exercises e
       JOIN program_blocks b ON b.id = e.block_id
       JOIN program_workouts w ON w.id = b.workout_id
       JOIN programs p ON p.id = w.program_id
       JOIN exercises x ON x.id = e.exercise_id
       WHERE right(trim(p.name), 8) = 'Beginner' AND e.name <> x.name`);
    expect(ren.rows[0]?.n).toBe(144);
    expect(ren.rows[0]?.bad).toBe(0);
  });
});

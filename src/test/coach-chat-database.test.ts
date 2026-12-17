// @vitest-environment node
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
const db = new PGlite();
const coach = "00000000-0000-0000-0000-000000000001", me = "00000000-0000-0000-0000-000000000002", other = "00000000-0000-0000-0000-000000000003", locked = "00000000-0000-0000-0000-000000000004";
const as = (id: string | null) => db.exec(id ? `RESET ROLE; SET ROLE authenticated; SET request.jwt.claims='{"sub":"${id}"}'` : `RESET ROLE; RESET request.jwt.claims`);
const one = async <T,>(sql: string) => (await db.query<T>(sql)).rows[0] as T;
const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
beforeAll(async () => {
  await db.exec(`CREATE ROLE authenticated; CREATE ROLE anon; CREATE ROLE service_role; CREATE SCHEMA auth; GRANT USAGE ON SCHEMA auth TO authenticated;
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$SELECT (nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'sub')::uuid$$;
    CREATE FUNCTION public.has_coaching_access() RETURNS boolean LANGUAGE sql STABLE AS $$SELECT auth.uid() IN ('${me}'::uuid,'${other}'::uuid)$$;
    CREATE TABLE coach_clients(client_id uuid, coach_id uuid, status text, ends_at timestamptz);
    INSERT INTO coach_clients VALUES('${me}','${coach}','active',null);
    CREATE TABLE exercises(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text, created_by uuid);
    INSERT INTO exercises(name, created_by) VALUES('Back Squat','${coach}');
    CREATE TABLE workout_sessions(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), client_id uuid NOT NULL, name text, session_date date, status text NOT NULL DEFAULT 'in_progress', client_comment text, client_workout_id uuid);
    CREATE TABLE session_sets(session_id uuid REFERENCES workout_sessions(id), exercise_position int, exercise_name text, set_number int, reps int, weight numeric, comment text);
    ALTER TABLE workout_sessions ENABLE ROW LEVEL SECURITY; CREATE POLICY own ON workout_sessions FOR ALL TO authenticated USING(client_id=auth.uid()) WITH CHECK(client_id=auth.uid());
    CREATE TABLE client_workouts(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), coach_id uuid, client_id uuid, program_name text, week int, day int, scheduled_date date, title text, instructions text, status text);
    CREATE TABLE client_blocks(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), workout_id uuid REFERENCES client_workouts(id), position int, label text, kind text);
    CREATE TABLE client_exercises(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), block_id uuid REFERENCES client_blocks(id), position int, exercise_id uuid, name text, notes text);
    CREATE TABLE client_sets(exercise_row_id uuid REFERENCES client_exercises(id), set_number int, reps_min int, reps_max int, duration_sec int, duration_max_sec int);
    GRANT SELECT, INSERT, UPDATE ON workout_sessions, session_sets TO authenticated; GRANT SELECT ON exercises TO authenticated;`);
  await db.exec(readFileSync("drizzle/migrations/0040_ai_coach_chat.sql", "utf8").replaceAll("--> statement-breakpoint", ""));
  await db.exec(readFileSync("drizzle/migrations/0041_coach_voice_notes.sql", "utf8").replaceAll("--> statement-breakpoint", ""));
}, 30000);
afterAll(() => db.close());

describe("coach tables are private to their owner", () => {
  const owned = ["coach_profiles", "coach_memories", "coach_threads", "coach_action_log"];
  const seed: Record<string, string> = {
    coach_profiles: `INSERT INTO coach_profiles(goals) VALUES('lose fat')`,
    coach_memories: `INSERT INTO coach_memories(category,content) VALUES('injury','left knee')`,
    coach_threads: `INSERT INTO coach_threads(id,title) VALUES('10000000-0000-0000-0000-000000000001','mine')`,
    coach_action_log: `INSERT INTO coach_action_log(tool) VALUES('remember')`,
  };
  it("owner rows are stamped with the signed-in member and defaults apply", async () => {
    await as(me);
    for (const t of owned) await db.exec(seed[t] ?? "");
    await db.exec(`INSERT INTO coach_messages(thread_id,role,content) VALUES('10000000-0000-0000-0000-000000000001','user','hi')`);
    const p = await one<{ user_id: string; timezone: string; day_cutoff_hour: number }>("SELECT user_id,timezone,day_cutoff_hour FROM coach_profiles");
    expect(p).toMatchObject({ user_id: me, timezone: "America/New_York", day_cutoff_hour: 0 });
  });
  it.each([...owned, "coach_messages"])("another member cannot read, change or delete %s", async table => {
    await as(other);
    expect((await db.query(`SELECT * FROM ${table}`)).rows).toHaveLength(0);
    if (table === "coach_action_log") {
      await expect(db.query(`UPDATE ${table} SET tool='x'`)).rejects.toThrow(/permission/);
      await expect(db.query(`DELETE FROM ${table}`)).rejects.toThrow(/permission/);
    } else {
      expect((await db.query(`UPDATE ${table} SET user_id=user_id RETURNING 1`)).rows).toHaveLength(0);
      expect((await db.query(`DELETE FROM ${table} RETURNING 1`)).rows).toHaveLength(0);
    }
    await as(null);
    expect((await db.query(`SELECT * FROM ${table} WHERE user_id='${me}'`)).rows).toHaveLength(1);
  });
  it("a member cannot write rows for another member", async () => {
    await as(other);
    await expect(db.query(`INSERT INTO coach_profiles(user_id) VALUES('${me}')`)).rejects.toThrow();
    await expect(db.query(`INSERT INTO coach_memories(user_id,content) VALUES('${me}','x')`)).rejects.toThrow(/row-level security/);
    await expect(db.query(`INSERT INTO coach_threads(user_id) VALUES('${me}')`)).rejects.toThrow(/row-level security/);
    await expect(db.query(`INSERT INTO coach_action_log(user_id,tool) VALUES('${me}','x')`)).rejects.toThrow(/row-level security/);
    await expect(db.query(`INSERT INTO coach_messages(thread_id,user_id,role) VALUES('10000000-0000-0000-0000-000000000001','${me}','user')`)).rejects.toThrow(/row-level security/);
    // Not even under their own id inside someone else's thread.
    await expect(db.query(`INSERT INTO coach_messages(thread_id,role) VALUES('10000000-0000-0000-0000-000000000001','user')`)).rejects.toThrow(/row-level security/);
  });
  it("the owner cannot rewrite the action log", async () => {
    await as(me);
    await expect(db.query(`UPDATE coach_action_log SET tool='x'`)).rejects.toThrow(/permission/);
    await expect(db.query(`DELETE FROM coach_action_log`)).rejects.toThrow(/permission/);
  });
});

describe("daily message cap", () => {
  const consume = () => one<{ r: { allowed: boolean; reason?: string; used: number; limit: number } }>("SELECT consume_coach_message() r");
  it("allows 60 messages a day and refuses the 61st", async () => {
    await as(me);
    for (let i = 1; i <= 60; i++) expect((await consume()).r).toMatchObject({ allowed: true, used: i, limit: 60 });
    expect((await consume()).r).toMatchObject({ allowed: false, reason: "cap", limit: 60 });
    expect((await one<{ messages: number }>("SELECT messages FROM coach_usage")).messages).toBe(60);
  });
  it("members cannot reset or edit their counter, and cannot see anyone else's", async () => {
    await as(me);
    await expect(db.query(`UPDATE coach_usage SET messages=0`)).rejects.toThrow(/permission/);
    await expect(db.query(`DELETE FROM coach_usage`)).rejects.toThrow(/permission/);
    await expect(db.query(`INSERT INTO coach_usage(user_id,usage_date) VALUES('${me}','2020-01-01')`)).rejects.toThrow(/permission/);
    await as(other);
    expect((await db.query("SELECT * FROM coach_usage")).rows).toHaveLength(0);
    expect((await consume()).r).toMatchObject({ allowed: true, used: 1 });
  });
  it("members without coaching access and signed-out callers get nothing", async () => {
    await as(locked);
    expect((await consume()).r).toMatchObject({ allowed: false, reason: "access" });
    await as(null);
    expect((await consume()).r).toMatchObject({ allowed: false, reason: "access" });
  });
  it("token counts only ever land on the caller's own row", async () => {
    await as(other);
    await db.query("SELECT add_coach_tokens(500)");
    await as(null);
    const rows = (await db.query<{ user_id: string; tokens: string }>("SELECT user_id,tokens FROM coach_usage ORDER BY user_id")).rows;
    expect(rows.map(r => [r.user_id, Number(r.tokens)])).toEqual([[me, 0], [other, 500]]);
  });
});

describe("daily voice note cap", () => {
  type Gate = { r: { allowed: boolean; reason?: string; used: number; limit: number } };
  const voice = () => one<Gate>("SELECT consume_coach_voice_note() r");
  it("allows 40 voice notes a day, refuses the 41st, and leaves the 60-message cap alone", async () => {
    await as(me);
    for (let i = 1; i <= 40; i++) expect((await voice()).r).toMatchObject({ allowed: true, used: i, limit: 40 });
    expect((await voice()).r).toMatchObject({ allowed: false, reason: "cap", limit: 40 });
    expect(await one("SELECT messages, voice_notes FROM coach_usage")).toEqual({ messages: 60, voice_notes: 40 });
    expect((await one<{ r: number }>("SELECT coach_daily_message_limit() r")).r).toBe(60);
  });
  it("a voice note does not use up a message, and a member cannot raise or reset either counter", async () => {
    await as(other);
    expect((await voice()).r).toMatchObject({ allowed: true, used: 1 });
    expect(await one("SELECT messages, voice_notes FROM coach_usage")).toEqual({ messages: 1, voice_notes: 1 });
    await expect(db.query(`UPDATE coach_usage SET voice_notes=0`)).rejects.toThrow(/permission/);
    await expect(db.query(`UPDATE coach_usage SET spoken_replies=0`)).rejects.toThrow(/permission/);
    await expect(db.query(`DELETE FROM coach_usage`)).rejects.toThrow(/permission/);
  });
  it("read-aloud replies have their own 60-a-day counter", async () => {
    await as(other);
    expect((await one<Gate>("SELECT consume_coach_speech() r")).r).toMatchObject({ allowed: true, used: 1, limit: 60 });
    expect(await one("SELECT messages, voice_notes, spoken_replies FROM coach_usage")).toEqual({ messages: 1, voice_notes: 1, spoken_replies: 1 });
  });
  it("members without coaching access and signed-out callers get nothing", async () => {
    for (const who of [locked, null]) {
      await as(who);
      expect((await voice()).r).toMatchObject({ allowed: false, reason: "access" });
      expect((await one<Gate>("SELECT consume_coach_speech() r")).r).toMatchObject({ allowed: false, reason: "access" });
    }
    await as(null);
    expect((await db.query(`SELECT 1 FROM coach_usage WHERE user_id='${locked}'`)).rows).toHaveLength(0);
  });
});

describe("workout saves are scoped to the signed-in member", () => {
  it("log ignores any client or user id in the payload", async () => {
    await as(me);
    const r = await one<{ r: { session: { id: string; exercises: { name: string; matched: boolean }[] } } }>(`SELECT coach_log_workout('${JSON.stringify({ client_id: other, user_id: other, date: "2026-12-16", name: "Legs", notes: "", exercises: [{ name: "back squat", sets: [{ reps: 5, weight_lb: 225, weight_kg: 102.06 }] }] })}'::jsonb) r`);
    expect(r.r.session.exercises[0]).toMatchObject({ name: "Back Squat", matched: true });
    await as(null);
    expect(await one("SELECT client_id,status,name FROM workout_sessions")).toEqual({ client_id: me, status: "submitted", name: "Legs" });
    expect(await one<{ weight: string }>("SELECT reps,weight FROM session_sets")).toMatchObject({ reps: 5, weight: "102.06" });
    await as(other);
    expect((await db.query("SELECT * FROM workout_sessions")).rows).toHaveLength(0);
  });
  it("plan adds a new workout under the member's own coach and never touches a started one", async () => {
    await as(null);
    await db.exec(`INSERT INTO client_workouts(id,coach_id,client_id,program_name,week,day,scheduled_date,title,instructions,status) VALUES('20000000-0000-0000-0000-000000000001','${coach}','${me}','Rick plan',1,1,'${tomorrow}','Coach day','keep','assigned');
      INSERT INTO workout_sessions(client_id,name,client_workout_id) VALUES('${me}','Coach day','20000000-0000-0000-0000-000000000001');`);
    const before = await one("SELECT * FROM client_workouts WHERE id='20000000-0000-0000-0000-000000000001'");
    await as(me);
    const payload = { client_id: other, user_id: other, coach_id: other, date: tomorrow, name: "Push", instructions: "", blocks: [{ label: "A", kind: "straight", exercises: [{ name: "Back Squat", group: "A", target: "3 x 10", notes: "", prescription: { count: 3, reps_min: 10, reps_max: 10, duration_sec: null, duration_max_sec: null } }] }] };
    await db.query(`SELECT coach_plan_workout('${JSON.stringify(payload)}'::jsonb)`);
    await as(null);
    expect(await one("SELECT * FROM client_workouts WHERE id='20000000-0000-0000-0000-000000000001'")).toEqual(before);
    const added = (await db.query<{ coach_id: string; client_id: string; title: string; status: string }>("SELECT coach_id,client_id,title,status FROM client_workouts WHERE title='Push'")).rows;
    expect(added).toEqual([{ coach_id: coach, client_id: me, title: "Push", status: "assigned" }]);
    expect((await db.query("SELECT * FROM client_sets")).rows).toHaveLength(3);
    expect((await db.query(`SELECT * FROM client_workouts WHERE client_id='${other}' OR coach_id='${other}'`)).rows).toHaveLength(0);
  });
  it("plan is refused without coaching access, a coach link, or a sane date", async () => {
    const payload = (date: string) => JSON.stringify({ date, name: "X", blocks: [{ label: "A", kind: "straight", exercises: [] }] });
    await as(locked); await expect(db.query(`SELECT coach_plan_workout('${payload(tomorrow)}'::jsonb)`)).rejects.toThrow(/Unauthorized/);
    await as(other); await expect(db.query(`SELECT coach_plan_workout('${payload(tomorrow)}'::jsonb)`)).rejects.toThrow(/Unauthorized/);
    await as(me); await expect(db.query(`SELECT coach_plan_workout('${payload("2001-01-01")}'::jsonb)`)).rejects.toThrow(/Invalid date/);
  });
});

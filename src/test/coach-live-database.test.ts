// @vitest-environment node
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
const db = new PGlite();
const me = "00000000-0000-0000-0000-000000000002", other = "00000000-0000-0000-0000-000000000003", locked = "00000000-0000-0000-0000-000000000004";
const as = (id: string | null) => db.exec(id ? `RESET ROLE; SET ROLE authenticated; SET request.jwt.claims='{"sub":"${id}"}'` : `RESET ROLE; RESET request.jwt.claims`);
const one = async <T,>(sql: string) => (await db.query<T>(sql)).rows[0] as T;
type Gate = { r: { allowed: boolean; reason?: string; used: number; limit: number } };
const live = (seconds: number | null) => one<Gate>(`SELECT consume_coach_live_seconds(${seconds === null ? "NULL" : seconds}) r`);
const migration = readFileSync("drizzle/migrations/0042_coach_live_calls.sql", "utf8");
beforeAll(async () => {
  await db.exec(`CREATE ROLE authenticated; CREATE ROLE anon; CREATE ROLE service_role; CREATE SCHEMA auth; GRANT USAGE ON SCHEMA auth TO authenticated;
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$SELECT (nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'sub')::uuid$$;
    CREATE FUNCTION public.has_coaching_access() RETURNS boolean LANGUAGE sql STABLE AS $$SELECT auth.uid() IN ('${me}'::uuid,'${other}'::uuid)$$;
    CREATE TABLE coach_clients(client_id uuid, coach_id uuid, status text, ends_at timestamptz);
    CREATE TABLE exercises(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text, created_by uuid);
    CREATE TABLE workout_sessions(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), client_id uuid NOT NULL, name text, session_date date, status text NOT NULL DEFAULT 'in_progress', client_comment text, client_workout_id uuid);
    CREATE TABLE session_sets(session_id uuid REFERENCES workout_sessions(id), exercise_position int, exercise_name text, set_number int, reps int, weight numeric, comment text);
    CREATE TABLE client_workouts(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), coach_id uuid, client_id uuid, program_name text, week int, day int, scheduled_date date, title text, instructions text, status text);
    CREATE TABLE client_blocks(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), workout_id uuid REFERENCES client_workouts(id), position int, label text, kind text);
    CREATE TABLE client_exercises(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), block_id uuid REFERENCES client_blocks(id), position int, exercise_id uuid, name text, notes text);
    CREATE TABLE client_sets(exercise_row_id uuid REFERENCES client_exercises(id), set_number int, reps_min int, reps_max int, duration_sec int, duration_max_sec int);`);
  for (const file of ["0040_ai_coach_chat", "0041_coach_voice_notes"]) await db.exec(readFileSync(`drizzle/migrations/${file}.sql`, "utf8").replaceAll("--> statement-breakpoint", ""));
  await db.exec(migration.replaceAll("--> statement-breakpoint", ""));
}, 30000);
afterAll(() => db.close());

describe("who may start a live call", () => {
  it("members without coaching access and signed-out callers are refused and nothing is counted", async () => {
    for (const who of [locked, null]) {
      await as(who);
      expect((await live(0)).r).toMatchObject({ allowed: false, reason: "access" });
      expect((await live(30)).r).toMatchObject({ allowed: false, reason: "access", used: 0 });
    }
    await as(null);
    expect((await db.query("SELECT 1 FROM coach_usage")).rows).toHaveLength(0);
  });
  it("only signed-in members can run the routine at all", async () => {
    await as(null);
    await db.exec("SET ROLE anon");
    await expect(db.query("SELECT consume_coach_live_seconds(0)")).rejects.toThrow(/permission/);
  });
});

describe("daily live-call limit", () => {
  it("is 15 minutes, defined in one place", async () => {
    await as(me);
    expect((await one<{ r: number }>("SELECT coach_daily_live_seconds_limit() r")).r).toBe(900);
  });
  it("a member with time left may start, time adds up, and a call past 15 minutes is refused", async () => {
    await as(me);
    expect((await live(0)).r).toEqual({ allowed: true, used: 0, limit: 900 });
    for (let used = 60; used < 900; used += 60) expect((await live(60)).r).toEqual({ allowed: true, used, limit: 900 });
    // The last minute reaches the limit: the running call is told to end.
    expect((await live(60)).r).toEqual({ allowed: false, reason: "cap", used: 900, limit: 900 });
    // A new call the same day is refused before it starts, and the counter never goes past the limit.
    expect((await live(0)).r).toMatchObject({ allowed: false, reason: "cap", used: 900 });
    expect((await live(60)).r).toMatchObject({ allowed: false, reason: "cap", used: 900 });
  });
  it("live-call time is separate from the message and voice-note limits", async () => {
    await as(me);
    expect(await one("SELECT messages, voice_notes, spoken_replies, live_seconds FROM coach_usage")).toEqual({ messages: 0, voice_notes: 0, spoken_replies: 0, live_seconds: 900 });
    expect((await one<Gate>("SELECT consume_coach_message() r")).r).toMatchObject({ allowed: true, used: 1 });
  });
  it("one request can add at most a minute and can never take time off", async () => {
    await as(other);
    expect((await live(5000)).r).toMatchObject({ allowed: true, used: 60 });
    expect((await live(-500)).r).toMatchObject({ allowed: true, used: 60 });
    expect((await live(null)).r).toMatchObject({ allowed: true, used: 60 });
  });
  it("members cannot edit, reset or delete their counter, or see anyone else's", async () => {
    await as(me);
    await expect(db.query("UPDATE coach_usage SET live_seconds=0")).rejects.toThrow(/permission/);
    await expect(db.query("DELETE FROM coach_usage")).rejects.toThrow(/permission/);
    await expect(db.query(`INSERT INTO coach_usage(user_id, usage_date, live_seconds) VALUES('${me}', current_date + 1, 0)`)).rejects.toThrow(/permission/);
    expect(await db.query("SELECT user_id, live_seconds FROM coach_usage").then(r => r.rows)).toEqual([{ user_id: me, live_seconds: 900 }]);
    expect((await live(0)).r).toMatchObject({ allowed: false, reason: "cap" });
    await as(other);
    expect(await db.query("SELECT live_seconds FROM coach_usage").then(r => r.rows)).toEqual([{ live_seconds: 60 }]);
  });
});

describe("no call audio is stored", () => {
  it("the change adds one number of seconds and nothing that could hold sound", async () => {
    await as(null);
    const cols = (await db.query<{ table_name: string; column_name: string; data_type: string }>("SELECT table_name, column_name, data_type FROM information_schema.columns WHERE table_schema='public' AND table_name LIKE 'coach_%'")).rows;
    expect(cols.find(c => c.column_name === "live_seconds")).toMatchObject({ table_name: "coach_usage", data_type: "integer" });
    expect(cols.filter(c => c.data_type === "bytea" || /audio|recording|sound|clip/i.test(c.column_name))).toEqual([]);
    expect(migration).not.toMatch(/storage\.|bytea|CREATE TABLE/i);
  });
});

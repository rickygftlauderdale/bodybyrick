// @vitest-environment node
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { beforeAll, afterAll, describe, expect, it } from "vitest";
const db = new PGlite();
const coach = "00000000-0000-0000-0000-000000000001", client = "00000000-0000-0000-0000-000000000002", other = "00000000-0000-0000-0000-000000000003";
const tables = ["assignments","workout_sessions","session_sets","client_workouts","client_blocks","client_exercises","client_sets","workout_templates","template_exercises","exercises","exercise_alternates","checkins"];
const access = async () => (await db.query<{ ok: boolean }>("SELECT has_coaching_access() AS ok")).rows[0]?.ok;
beforeAll(async () => {
  await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role; CREATE SCHEMA auth; CREATE SCHEMA storage;
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$SELECT nullif(current_setting('test.uid',true),'')::uuid$$;
    CREATE FUNCTION has_role(uuid,text) RETURNS boolean LANGUAGE sql AS $$SELECT $1='${coach}'::uuid AND $2='coach'$$;
    CREATE TABLE profiles(id uuid PRIMARY KEY); INSERT INTO profiles VALUES('${coach}'),('${client}'),('${other}');
    CREATE TABLE coach_clients(client_id uuid,coach_id uuid,status text,ends_at timestamptz);
    GRANT SELECT ON coach_clients TO authenticated;
    INSERT INTO coach_clients VALUES('${client}','${coach}','active',null),('${other}','${coach}','active',null);
    CREATE TABLE subscriptions(user_id uuid,environment text,price_id text,status text,current_period_end timestamptz,cancel_at timestamptz,trial_end timestamptz);
    CREATE TABLE storage.objects(bucket_id text, name text); ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
    GRANT USAGE ON SCHEMA auth,storage TO authenticated; GRANT SELECT ON storage.objects TO authenticated;
    CREATE POLICY scoped_objects ON storage.objects FOR SELECT TO authenticated USING(name=auth.uid()::text OR has_role(auth.uid(),'coach'));
    INSERT INTO storage.objects VALUES('exercise-videos','${client}'),('checkin-photos','${client}');`);
  for (const t of tables) await db.exec(`CREATE TABLE ${t}(client_id uuid); ALTER TABLE ${t} ENABLE ROW LEVEL SECURITY; GRANT SELECT,INSERT ON ${t} TO authenticated; CREATE POLICY scoped ON ${t} FOR ALL TO authenticated USING(client_id=auth.uid() OR has_role(auth.uid(),'coach')) WITH CHECK(client_id=auth.uid() OR has_role(auth.uid(),'coach')); INSERT INTO ${t} VALUES('${client}'),('${other}');`);
  await db.exec(readFileSync("drizzle/migrations/0019_client_billing_access.sql", "utf8"));
  await db.exec(`SET ROLE authenticated; SET test.uid='${client}';`);
}, 30000);
afterAll(() => db.close());
async function subscription(env: string, status: string, verified: boolean, expired = false) {
  await db.exec(`RESET ROLE; DELETE FROM subscriptions; INSERT INTO subscriptions VALUES('${client}','${env}','workouts_monthly','${status}',now()+interval '${expired ? "-1" : "1"} day',null,now()+interval '14 days',${verified}); SET ROLE authenticated;`);
}
describe.sequential("payment access enforced by real RLS", () => {
  it("unpaid existing clients cannot read any coaching table or private media", async () => {
    expect(await access()).toBe(false);
    for (const t of tables) expect((await db.query(`SELECT * FROM ${t}`)).rows).toHaveLength(0);
    expect((await db.query("SELECT * FROM storage.objects")).rows).toHaveLength(0);
    await expect(db.exec(`INSERT INTO checkins VALUES('${client}')`)).rejects.toThrow(/row-level security/);
  });
  it("clients cannot grant themselves an exception", async () => {
    await expect(db.exec(`INSERT INTO client_billing_exceptions(client_id,coach_id) VALUES('${client}','${coach}')`)).rejects.toThrow(/row-level security/);
  });
  it("sandbox payments never unlock live coaching", async () => { await subscription("sandbox", "active", true); expect(await access()).toBe(false); });
  it("an uncompleted checkout never unlocks access", async () => { await subscription("live", "active", false); expect(await access()).toBe(false); });
  it("a verified live payment unlocks only the client own rows", async () => {
    await subscription("live", "active", true); expect(await access()).toBe(true);
    expect((await db.query("SELECT * FROM client_workouts")).rows).toEqual([{ client_id: client }]);
    expect((await db.query("SELECT * FROM storage.objects")).rows).toHaveLength(2);
  });
  it("a completed card-backed trial unlocks access", async () => { await subscription("live", "trialing", true); expect(await access()).toBe(true); });
  it("expired paid periods and incomplete payments remain locked", async () => {
    await subscription("live", "active", true, true); expect(await access()).toBe(false);
    await subscription("live", "incomplete", true); expect(await access()).toBe(false);
  });
  it("coach can grant and revoke an exception without deleting history", async () => {
    await db.exec(`SET test.uid='${coach}'; INSERT INTO client_billing_exceptions(client_id,coach_id) VALUES('${client}','${coach}'); SET test.uid='${client}';`);
    expect(await access()).toBe(true);
    await db.exec(`SET test.uid='${coach}'; DELETE FROM client_billing_exceptions WHERE client_id='${client}'; SET test.uid='${client}';`);
    expect(await access()).toBe(false);
    await db.exec(`SET test.uid='${coach}';`);
    expect((await db.query("SELECT * FROM client_workouts")).rows).toHaveLength(2);
    expect(await access()).toBe(true);
  });
});
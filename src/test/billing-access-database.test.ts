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
  await db.exec(readFileSync("drizzle/migrations/0026_no_card_approval_trial.sql", "utf8"));
  await db.exec(readFileSync("drizzle/migrations/0027_auto_approved_trial_invites.sql", "utf8"));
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
describe.sequential("auto-approved invite trial guard and access", () => {
 const fresh = "00000000-0000-0000-0000-000000000004";
 async function insert(status="active", mode="trial", interval="14 days") {
  await db.exec(`RESET ROLE; DELETE FROM coach_clients WHERE client_id='${fresh}'; DELETE FROM subscriptions WHERE user_id='${fresh}'; GRANT ALL ON coach_clients TO service_role; GRANT SELECT ON subscriptions TO service_role;`);
  await db.exec(`SET ROLE service_role; INSERT INTO coach_clients(client_id,coach_id,status,signup_mode,trial_ends_at) VALUES('${fresh}','${coach}','${status}','${mode}',now()+interval '${interval}'); SET ROLE authenticated; SET test.uid='${fresh}';`);
 }
 it("active trial insert grants exactly 14 card-free days", async () => {
  await db.exec(`RESET ROLE; CREATE POLICY service_links ON coach_clients FOR ALL TO service_role USING(true) WITH CHECK(true);`);
  await insert();
  expect(await access()).toBe(true);
  const row = (await db.query<{days:number}>(`SELECT extract(epoch FROM (trial_ends_at-now()))/86400 days FROM coach_clients WHERE client_id='${fresh}'`)).rows[0];
  expect(Number(row?.days)).toBeCloseTo(14,3);
 });
 it.each([['pending','trial','14 days'],['active','pay_now','14 days'],['active','trial','15 days'],['active','trial','-1 day']])("%s/%s/%s cannot grant a trial", async (status,mode,interval) => {
  await insert(status,mode,interval); expect(await access()).toBe(false);
  expect((await db.query(`SELECT trial_ends_at FROM coach_clients WHERE client_id='${fresh}'`)).rows[0]).toEqual({trial_ends_at:null});
 });
 it.each(['live','sandbox'])("prior %s subscription prevents an insertion trial", async env => {
  await insert(); await db.exec(`RESET ROLE; DELETE FROM coach_clients WHERE client_id='${fresh}'; INSERT INTO subscriptions(user_id,environment) VALUES('${fresh}','${env}'); SET ROLE service_role; INSERT INTO coach_clients(client_id,coach_id,status,signup_mode,trial_ends_at) VALUES('${fresh}','${coach}','active','trial',now()+interval '14 days'); SET ROLE authenticated;`);
  expect(await access()).toBe(false);
 });
 it("a prior deadline prevents a fresh trial on another link", async () => {
  await insert(); await db.exec(`SET ROLE service_role; INSERT INTO coach_clients(client_id,coach_id,status,signup_mode,trial_ends_at) VALUES('${fresh}','${other}','active','trial',now()+interval '14 days'); RESET ROLE;`);
  expect((await db.query(`SELECT trial_ends_at FROM coach_clients WHERE client_id='${fresh}' AND coach_id='${other}'`)).rows[0]).toEqual({trial_ends_at:null});
 });
 it("service role cannot replace a previously granted trial deadline", async () => {
  await insert(); await db.exec(`SET ROLE service_role;`);
  await expect(db.exec(`UPDATE coach_clients SET trial_ends_at=now()+interval '15 days' WHERE client_id='${fresh}'`)).rejects.toThrow(/cannot be replaced/);
 });
 it("authenticated clients cannot insert their own trial fields", async () => {
  await db.exec(`RESET ROLE; GRANT INSERT ON coach_clients TO authenticated; SET ROLE authenticated; SET test.uid='${fresh}';`);
  await expect(db.exec(`INSERT INTO coach_clients(client_id,coach_id,status,signup_mode,trial_ends_at) VALUES('${fresh}','${coach}','active','trial',now()+interval '14 days')`)).rejects.toThrow(/server-owned/);
 });
 it("removal immediately revokes a no-subscription trial while preserving workouts and checkins", async () => {
  await insert(); await db.exec(`RESET ROLE; INSERT INTO client_workouts VALUES('${fresh}'); INSERT INTO checkins VALUES('${fresh}'); SET ROLE authenticated;`);
  expect(await access()).toBe(true);
  await db.exec(`SET ROLE service_role; UPDATE coach_clients SET status='leaving',ends_at=now() WHERE client_id='${fresh}'; SET ROLE authenticated;`);
  expect(await access()).toBe(false);
  expect((await db.query(`SELECT * FROM client_workouts WHERE client_id='${fresh}'`)).rows).toHaveLength(0);
  await db.exec(`SET ROLE service_role; DELETE FROM coach_clients WHERE client_id='${fresh}'; RESET ROLE;`);
  expect((await db.query(`SELECT * FROM client_workouts WHERE client_id='${fresh}'`)).rows).toHaveLength(1);
  expect((await db.query(`SELECT * FROM checkins WHERE client_id='${fresh}'`)).rows).toHaveLength(1);
 });
});
describe.sequential("no-card trial real authenticated-role RLS", () => {
 async function reset(status="active", mode="trial") {
  await db.exec(`RESET ROLE; DELETE FROM subscriptions; DELETE FROM client_billing_exceptions; UPDATE coach_clients SET status='${status}', ends_at=NULL, trial_ends_at=NULL, signup_mode='${mode}' WHERE client_id='${client}'; SET ROLE authenticated; SET test.uid='${client}';`);
 }
 it("does not backfill existing active links", async () => { await reset(); expect(await access()).toBe(false); });
 it("pending approval starts exactly 14 days and unlocks only own history", async () => {
  await reset("pending");
  await db.exec(`RESET ROLE; UPDATE coach_clients SET status='active' WHERE client_id='${client}'; SET ROLE authenticated;`);
  const result = await db.query<{days:number}>(`SELECT extract(epoch FROM (trial_ends_at-now()))/86400 AS days FROM coach_clients WHERE client_id='${client}'`);
  expect(Number(result.rows[0]?.days)).toBeCloseTo(14,3);
  expect(await access()).toBe(true);
  expect((await db.query("SELECT * FROM client_workouts")).rows).toEqual([{client_id:client}]);
 });
 it("pay-now approval stays locked with no deadline", async () => {
  await reset("pending","pay_now"); await db.exec(`RESET ROLE; UPDATE coach_clients SET status='active' WHERE client_id='${client}'; SET ROLE authenticated;`);
  expect(await access()).toBe(false);
 });
 it.each(["sandbox","live"])("any prior %s subscription prevents approval trial", async env => {
  await reset("pending"); await subscription(env,"canceled",false,true);
  await db.exec(`RESET ROLE; UPDATE coach_clients SET status='active' WHERE client_id='${client}'; SET ROLE authenticated;`);
  expect((await db.query("SELECT trial_ends_at FROM coach_clients WHERE client_id='"+client+"'")).rows[0]).toEqual({trial_ends_at:null});
 });
 it("authenticated clients and coaches cannot edit server-owned trial fields or bypass approval", async () => {
  await reset("pending");
  await db.exec(`RESET ROLE; GRANT UPDATE ON coach_clients TO authenticated; ALTER TABLE coach_clients ENABLE ROW LEVEL SECURITY; CREATE POLICY test_links ON coach_clients FOR ALL TO authenticated USING(client_id=auth.uid() OR has_role(auth.uid(),'coach')) WITH CHECK(client_id=auth.uid() OR has_role(auth.uid(),'coach')); SET ROLE authenticated;`);
  await expect(db.exec(`UPDATE coach_clients SET trial_ends_at=now()+interval '14 days' WHERE client_id='${client}'`)).rejects.toThrow(/server-owned/);
  await expect(db.exec(`UPDATE coach_clients SET signup_mode='pay_now' WHERE client_id='${client}'`)).rejects.toThrow(/server-owned/);
  await db.exec(`SET test.uid='${coach}';`);
  await expect(db.exec(`UPDATE coach_clients SET trial_ends_at=now()+interval '14 days' WHERE client_id='${client}'`)).rejects.toThrow(/server-owned/);
  await expect(db.exec(`UPDATE coach_clients SET status='active' WHERE client_id='${client}'`)).rejects.toThrow(/Approval requires/);
 });
 it("expiry locks rows without deleting history; payment restores access", async () => {
  await reset(); await db.exec(`RESET ROLE; UPDATE coach_clients SET trial_ends_at=now()-interval '1 second' WHERE client_id='${client}'; SET ROLE authenticated;`);
  expect(await access()).toBe(false); expect((await db.query("SELECT * FROM client_workouts")).rows).toHaveLength(0);
  await subscription("live","active",true); expect(await access()).toBe(true); expect((await db.query("SELECT * FROM client_workouts")).rows).toHaveLength(1);
 });
 it("unexpired leaving links retain trial access but pending or expired leaving do not", async () => {
  await reset(); await db.exec(`RESET ROLE; UPDATE coach_clients SET trial_ends_at=now()+interval '14 days',status='leaving',ends_at=now()+interval '1 day' WHERE client_id='${client}'; SET ROLE authenticated;`);
  expect(await access()).toBe(true);
  await db.exec(`RESET ROLE; UPDATE coach_clients SET ends_at=now()-interval '1 day' WHERE client_id='${client}'; SET ROLE authenticated;`); expect(await access()).toBe(false);
  await db.exec(`RESET ROLE; UPDATE coach_clients SET status='pending' WHERE client_id='${client}'; SET ROLE authenticated;`); expect(await access()).toBe(false);
 });
});

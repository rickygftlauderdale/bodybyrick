// @vitest-environment node
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
const db=new PGlite();
const coach="1fe3ff05-5438-40ba-a02b-fc96ced83984",client="00000000-0000-0000-0000-000000000002",other="00000000-0000-0000-0000-000000000003",unassigned="00000000-0000-0000-0000-000000000004",fakeCoach="00000000-0000-0000-0000-000000000005";
beforeAll(async()=>{
 await db.exec(`CREATE ROLE authenticated;CREATE ROLE anon;CREATE ROLE service_role;CREATE SCHEMA auth;GRANT USAGE ON SCHEMA auth TO authenticated;
 CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$SELECT (nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'sub')::uuid$$;
 CREATE TYPE app_role AS ENUM ('coach','client');
 CREATE TABLE user_roles(user_id uuid,role app_role);
 INSERT INTO user_roles VALUES('${coach}','coach'),('${fakeCoach}','coach'),('${client}','client'),('${other}','client'),('${unassigned}','client');
 CREATE FUNCTION public.has_role(_user_id uuid,_role app_role) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$SELECT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=_user_id AND role=_role)$$;
 CREATE TABLE coach_clients(client_id uuid,coach_id uuid,status text,ends_at timestamptz);
 INSERT INTO coach_clients VALUES('${client}','${coach}','active',NULL),('${other}','${fakeCoach}','active',NULL);
 CREATE TABLE client_billing_exceptions(client_id uuid,coach_id uuid);
 INSERT INTO client_billing_exceptions VALUES('${client}','${coach}'),('${other}','${fakeCoach}');
 CREATE TABLE subscriptions(user_id uuid,environment text,checkout_verified boolean,price_id text,status text,current_period_end timestamptz,cancel_at timestamptz,trial_end timestamptz);`);
 const accessMigration=readFileSync("drizzle/migrations/0019_client_billing_access.sql","utf8");
 const start=accessMigration.indexOf("CREATE OR REPLACE FUNCTION public.has_coaching_access()");
 const end=accessMigration.indexOf("DO $$ DECLARE t",start);
 await db.exec(accessMigration.slice(start,end));
 await db.exec(readFileSync("drizzle/migrations/0022_preview_food_diary.sql","utf8"));
 await db.exec(readFileSync("drizzle/migrations/0023_diary_portion_metadata.sql","utf8"));
 // Hosted effective grants are broader than the original migration. Exercise
 // RLS even with CRUD granted, rather than mistaking privilege denial for RLS.
 await db.exec(`GRANT SELECT,INSERT,UPDATE,DELETE ON food_diary_entries,food_diary_targets TO authenticated,anon`);
 await db.exec(`INSERT INTO food_diary_entries(client_id,diary_date,meal,food,amount,unit) VALUES('${client}','2026-11-08','breakfast','{}',1,'serving'),('${other}','2026-11-08','breakfast','{}',1,'serving'); SET ROLE authenticated;SET request.jwt.claims='{"sub":"${client}","role":"authenticated"}';`);
},30000);
afterAll(()=>db.close());
const read=async()=> (await db.query("SELECT client_id FROM food_diary_entries")).rows;
describe.sequential("diary RLS against actual migration",()=>{
 it("own client reads only own entries",async()=>{await db.exec(`SET request.jwt.claims='{"sub":"${client}","role":"authenticated"}'`);expect(await read()).toEqual([{client_id:client}]);});
 it("client cannot write another diary",async()=>{await expect(db.exec(`INSERT INTO food_diary_entries(client_id,diary_date,meal,food,amount,unit) VALUES('${other}','2026-11-08','lunch','{}',1,'serving')`)).rejects.toThrow(/row-level security/);});
 it("client cannot assign own targets",async()=>{await expect(db.exec(`INSERT INTO food_diary_targets(client_id,coach_id,calories) VALUES('${client}','${client}',2000)`)).rejects.toThrow(/row-level security/);});
 it("assigned sole coach reads only assigned active clients",async()=>{await db.exec(`SET request.jwt.claims='{"sub":"${coach}","role":"authenticated"}'`);expect(await read()).toEqual([{client_id:client}]);});
 it("unassigned coach cannot read another client's entries",async()=>{expect((await db.query(`SELECT * FROM food_diary_entries WHERE client_id='${other}'`)).rows).toHaveLength(0);});
 it("another coach role grants no broad access",async()=>{await db.exec(`SET request.jwt.claims='{"sub":"${fakeCoach}","role":"authenticated"}'`);expect(await read()).toHaveLength(0);});
 it("unassigned client has no access",async()=>{await db.exec(`SET request.jwt.claims='{"sub":"${unassigned}","role":"authenticated"}'`);expect(await read()).toHaveLength(0);});
 it("pending and leaving links deny diary access",async()=>{for(const status of ['pending','leaving']){await db.exec(`RESET ROLE;UPDATE coach_clients SET status='${status}' WHERE client_id='${client}';SET ROLE authenticated;SET request.jwt.claims='{"sub":"${client}","role":"authenticated"}'`);expect(await read()).toHaveLength(0);}await db.exec(`RESET ROLE;UPDATE coach_clients SET status='active' WHERE client_id='${client}';SET ROLE authenticated;`);});
 it("billing lock denies own reads/inserts/deletes through actual access helper",async()=>{
  await db.exec(`RESET ROLE;DELETE FROM client_billing_exceptions WHERE client_id='${client}';SET ROLE authenticated;SET request.jwt.claims='{"sub":"${client}","role":"authenticated"}'`);
  expect(await read()).toHaveLength(0);
  await expect(db.exec(`INSERT INTO food_diary_entries(client_id,diary_date,meal,food,amount,unit) VALUES('${client}','2026-11-08','lunch','{}',1,'g')`)).rejects.toThrow(/row-level security/);
  expect((await db.query(`DELETE FROM food_diary_entries WHERE client_id='${client}' RETURNING id`)).rows).toHaveLength(0);
  await db.exec(`RESET ROLE;INSERT INTO client_billing_exceptions VALUES('${client}','${coach}');SET ROLE authenticated`);
 });
 it("clients cannot delete another client's entries",async()=>{await db.exec(`DELETE FROM food_diary_entries WHERE client_id='${other}';RESET ROLE;`);expect((await db.query(`SELECT * FROM food_diary_entries WHERE client_id='${other}'`)).rows).toHaveLength(1);await db.exec(`SET ROLE authenticated`);});
 it("assigned coach can set real targets but not log intake",async()=>{await db.exec(`SET request.jwt.claims='{"sub":"${coach}","role":"authenticated"}';INSERT INTO food_diary_targets(client_id,coach_id,calories) VALUES('${client}','${coach}',2150);`);expect((await db.query<{calories:string}>("SELECT calories FROM food_diary_targets")).rows[0]?.calories).toBe("2150");await expect(db.exec(`INSERT INTO food_diary_entries(client_id,diary_date,meal,food,amount,unit) VALUES('${client}','2026-11-08','lunch','{}',1,'serving')`)).rejects.toThrow(/row-level security/);});
 it("coach upsert/load preserves zero grams, updates existing row, and does not alter intake",async()=>{
  await db.exec(`INSERT INTO food_diary_targets(client_id,coach_id,calories,protein,carbs,fat) VALUES('${client}','${coach}',2200,0,150.5,NULL) ON CONFLICT(client_id) DO UPDATE SET calories=excluded.calories,protein=excluded.protein,carbs=excluded.carbs,fat=excluded.fat`);
  expect((await db.query("SELECT calories,protein,carbs,fat FROM food_diary_targets")).rows).toEqual([{calories:"2200",protein:"0",carbs:"150.5",fat:null}]);
  expect(await read()).toEqual([{client_id:client}]);
 });
 it("clients read assigned targets but cannot change own or others' targets",async()=>{
  await db.exec(`SET request.jwt.claims='{"sub":"${client}","role":"authenticated"}'`);
  expect((await db.query("SELECT protein FROM food_diary_targets")).rows).toEqual([{protein:"0"}]);
  expect((await db.query(`UPDATE food_diary_targets SET protein=999 WHERE client_id='${client}' RETURNING client_id`)).rows).toHaveLength(0);
  await expect(db.exec(`INSERT INTO food_diary_targets(client_id,coach_id,protein) VALUES('${other}','${client}',1)`)).rejects.toThrow(/row-level security/);
 });
 it("unassigned coach, fake coach and spoofed coach ownership cannot write targets",async()=>{
  await db.exec(`SET request.jwt.claims='{"sub":"${coach}","role":"authenticated"}'`);
  await expect(db.exec(`INSERT INTO food_diary_targets(client_id,coach_id,protein) VALUES('${other}','${coach}',1)`)).rejects.toThrow(/row-level security/);
  await expect(db.exec(`UPDATE food_diary_targets SET coach_id='${fakeCoach}' WHERE client_id='${client}'`)).rejects.toThrow(/row-level security/);
  await db.exec(`SET request.jwt.claims='{"sub":"${fakeCoach}","role":"authenticated"}'`);
  await expect(db.exec(`INSERT INTO food_diary_targets(client_id,coach_id,protein) VALUES('${other}','${fakeCoach}',1)`)).rejects.toThrow(/row-level security/);
  expect((await db.query(`UPDATE food_diary_targets SET protein=999 WHERE client_id='${client}' RETURNING client_id`)).rows).toHaveLength(0);
 });
 it("inactive assignment denies target updates",async()=>{
  await db.exec(`RESET ROLE;UPDATE coach_clients SET status='pending' WHERE client_id='${client}';SET ROLE authenticated;SET request.jwt.claims='{"sub":"${coach}","role":"authenticated"}'`);
  expect((await db.query(`UPDATE food_diary_targets SET protein=999 WHERE client_id='${client}' RETURNING client_id`)).rows).toHaveLength(0);
  await db.exec(`RESET ROLE;UPDATE coach_clients SET status='active' WHERE client_id='${client}';SET ROLE authenticated;`);
 });
 it("database preserves positive calories rule and nonnegative grams",async()=>{
  await expect(db.exec(`UPDATE food_diary_targets SET calories=0 WHERE client_id='${client}'`)).rejects.toThrow(/check constraint/);
  await expect(db.exec(`UPDATE food_diary_targets SET fat=-1 WHERE client_id='${client}'`)).rejects.toThrow(/check constraint/);
 });
 it("coach clears to unset without deleting targets or food entries; client sees unset",async()=>{
  await db.exec(`UPDATE food_diary_targets SET calories=NULL,protein=NULL,carbs=NULL,fat=NULL WHERE client_id='${client}';SET request.jwt.claims='{"sub":"${client}","role":"authenticated"}'`);
  expect((await db.query("SELECT calories,protein,carbs,fat FROM food_diary_targets")).rows).toEqual([{calories:null,protein:null,carbs:null,fat:null}]);
  expect(await read()).toEqual([{client_id:client}]);
 });
 it("clients cannot update cross-client entries or delete coach targets",async()=>{
  await db.exec(`SET request.jwt.claims='{"sub":"${client}","role":"authenticated"}'`);
  expect((await db.query(`UPDATE food_diary_entries SET calories=999 WHERE client_id='${other}' RETURNING id`)).rows).toHaveLength(0);
  expect((await db.query(`DELETE FROM food_diary_targets WHERE client_id='${client}' RETURNING client_id`)).rows).toHaveLength(0);
  await expect(db.exec(`INSERT INTO food_diary_targets(client_id,coach_id,protein) VALUES('${client}','${coach}',1)`)).rejects.toThrow(/row-level security/);
 });
 it("assigned coach cannot reassign target client ownership",async()=>{
  await db.exec(`SET request.jwt.claims='{"sub":"${coach}","role":"authenticated"}'`);
  await expect(db.exec(`UPDATE food_diary_targets SET client_id='${other}' WHERE client_id='${client}'`)).rejects.toThrow(/row-level security/);
 });
 it("inactive clients cannot insert or delete even their own entries",async()=>{
  await db.exec(`RESET ROLE;UPDATE coach_clients SET status='pending' WHERE client_id='${client}';SET ROLE authenticated;SET request.jwt.claims='{"sub":"${client}","role":"authenticated"}'`);
  await expect(db.exec(`INSERT INTO food_diary_entries(client_id,diary_date,meal,food,amount,unit) VALUES('${client}','2026-11-08','lunch','{}',1,'g')`)).rejects.toThrow(/row-level security/);
  expect((await db.query(`DELETE FROM food_diary_entries WHERE client_id='${client}' RETURNING id`)).rows).toHaveLength(0);
  await db.exec(`RESET ROLE;UPDATE coach_clients SET status='active' WHERE client_id='${client}';SET ROLE authenticated`);
 });
 it("portion metadata survives authenticated insert/readback beside untouched legacy entries",async()=>{
  const result=await db.query(`INSERT INTO food_diary_entries(client_id,diary_date,meal,food,amount,unit,portion_quantity,portion_unit,portion_grams,calories) VALUES('${client}','2026-11-08','lunch','{}',1.5,'cup',1.5,'cup',360,180) RETURNING id,portion_quantity,portion_unit,portion_grams,calories`);
  expect(result.rows[0]).toMatchObject({portion_quantity:"1.5",portion_unit:"cup",portion_grams:"360",calories:"180"});
  expect((await db.query(`SELECT portion_quantity FROM food_diary_entries WHERE meal='breakfast'`)).rows).toEqual([{portion_quantity:null}]);
 });
 it("anonymous role cannot read diary or targets despite table grants",async()=>{
  await db.exec(`RESET ROLE;SET ROLE anon;SET request.jwt.claims='{}'`);
  expect((await db.query("SELECT * FROM food_diary_entries")).rows).toHaveLength(0);
  expect((await db.query("SELECT * FROM food_diary_targets")).rows).toHaveLength(0);
  await db.exec(`RESET ROLE;SET ROLE authenticated`);
 });
 it("custom entry persists with null grams; assigned coach reads but cannot mutate",async()=>{
  await db.exec(`SET request.jwt.claims='{"sub":"${client}","role":"authenticated"}'`);
  await db.exec(`INSERT INTO food_diary_entries(client_id,diary_date,meal,food,amount,unit,portion_quantity,portion_unit,calories,protein,carbs,fat) VALUES('${client}','2026-11-08','snacks','{"name":"Custom bowl","source":"Custom","servingDescription":"1 bowl"}',1.5,'serving',1.5,'serving (1 bowl)',300,15,45,0)`);
  expect((await db.query("SELECT portion_grams,calories,carbs FROM food_diary_entries WHERE food->>'source'='Custom'")).rows).toEqual([{portion_grams:null,calories:"300",carbs:"45"}]);
  await db.exec(`SET request.jwt.claims='{"sub":"${other}","role":"authenticated"}'`);
  expect((await db.query("SELECT * FROM food_diary_entries WHERE food->>'source'='Custom'")).rows).toHaveLength(0);
  expect((await db.query("DELETE FROM food_diary_entries WHERE food->>'source'='Custom' RETURNING id")).rows).toHaveLength(0);
  await expect(db.exec(`INSERT INTO food_diary_entries(client_id,diary_date,meal,food,amount,unit) VALUES('${client}','2026-11-08','snacks','{"source":"Custom"}',1,'serving')`)).rejects.toThrow(/row-level security/);
  await db.exec(`SET request.jwt.claims='{"sub":"${coach}","role":"authenticated"}'`);
  expect((await db.query("SELECT * FROM food_diary_entries WHERE food->>'source'='Custom'")).rows).toHaveLength(1);
  expect((await db.query("UPDATE food_diary_entries SET calories=999 WHERE food->>'source'='Custom' RETURNING id")).rows).toHaveLength(0);
  expect((await db.query("DELETE FROM food_diary_entries WHERE food->>'source'='Custom' RETURNING id")).rows).toHaveLength(0);
  await expect(db.exec(`INSERT INTO food_diary_entries(client_id,diary_date,meal,food,amount,unit) VALUES('${client}','2026-11-08','snacks','{"source":"Custom"}',1,'serving')`)).rejects.toThrow(/row-level security/);
  await db.exec(`SET request.jwt.claims='{"sub":"${fakeCoach}","role":"authenticated"}'`);
  expect((await db.query("SELECT * FROM food_diary_entries WHERE food->>'source'='Custom'")).rows).toHaveLength(0);
 });

});
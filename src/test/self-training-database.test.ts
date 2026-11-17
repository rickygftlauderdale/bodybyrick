// @vitest-environment node
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { beforeAll, afterAll, expect, it } from "vitest";
import { RICK_ID } from "@/lib/self-training";
const db=new PGlite(), other="00000000-0000-0000-0000-000000000002";
async function as(id:string){await db.exec(`SET ROLE authenticated; SET request.jwt.claims='{"sub":"${id}","role":"authenticated"}'`);}
beforeAll(async()=>{
 await db.exec(`CREATE ROLE authenticated;CREATE ROLE anon;CREATE ROLE service_role;CREATE SCHEMA auth;GRANT USAGE ON SCHEMA auth TO authenticated;
 CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$SELECT (nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'sub')::uuid$$;
 CREATE TYPE app_role AS ENUM('coach','client'); CREATE TABLE profiles(id uuid PRIMARY KEY);CREATE TABLE user_roles(user_id uuid,role app_role,UNIQUE(user_id,role));
 CREATE FUNCTION has_role(uuid,app_role) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER AS $$SELECT EXISTS(SELECT 1 FROM user_roles WHERE user_id=$1 AND role=$2)$$;
 CREATE TABLE coach_clients(coach_id uuid,client_id uuid UNIQUE,checkin_interval_weeks int DEFAULT 1,status text DEFAULT 'active',ends_at timestamptz);
 CREATE TABLE client_billing_exceptions(client_id uuid PRIMARY KEY,coach_id uuid); CREATE TABLE subscriptions(user_id uuid,environment text,checkout_verified boolean,price_id text,status text,current_period_end timestamptz,cancel_at timestamptz,trial_end timestamptz);
 CREATE FUNCTION has_coaching_access() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER AS $$SELECT has_role(auth.uid(),'coach') OR EXISTS(SELECT 1 FROM client_billing_exceptions WHERE client_id=auth.uid())$$;
 CREATE FUNCTION is_coach_of(uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER AS $$SELECT EXISTS(SELECT 1 FROM coach_clients WHERE coach_id=auth.uid() AND client_id=$1)$$;
 CREATE TABLE exercises(id uuid PRIMARY KEY); CREATE TABLE workout_sessions(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),client_id uuid,coach_id uuid,status text DEFAULT 'in_progress'); CREATE TABLE session_sets(id uuid);CREATE TABLE notifications(user_id uuid,title text,body text,link text);
 INSERT INTO profiles VALUES('${RICK_ID}'),('${other}'); INSERT INTO user_roles VALUES('${RICK_ID}','coach'),('${other}','client'); INSERT INTO coach_clients VALUES('${RICK_ID}','${other}',1,'active',NULL);INSERT INTO client_billing_exceptions VALUES('${other}','${RICK_ID}');`);
 await db.exec(readFileSync('drizzle/migrations/0009_p2_program_structure.sql','utf8'));
 await db.exec(readFileSync('drizzle/migrations/0010_p2_atomic_assignment_and_duplicates.sql','utf8'));
 await db.exec(readFileSync('drizzle/migrations/0022_preview_food_diary.sql','utf8'));
 await db.exec(readFileSync('drizzle/migrations/0028_rick_self_training.sql','utf8'));
 await db.exec(`GRANT SELECT ON coach_clients TO authenticated;ALTER TABLE workout_sessions ENABLE ROW LEVEL SECURITY;GRANT SELECT,INSERT ON workout_sessions TO authenticated;
 CREATE POLICY own_session ON workout_sessions FOR ALL TO authenticated USING(client_id=auth.uid()) WITH CHECK(client_id=auth.uid());`);
},30000);
afterAll(()=>db.close());
it("migration adds only self client role, active link and exception without notifications",async()=>{
 expect((await db.query("SELECT role FROM user_roles WHERE user_id=$1 ORDER BY role",[RICK_ID])).rows).toEqual([{role:'coach'},{role:'client'}]);
 expect((await db.query("SELECT coach_id,status,checkin_interval_weeks FROM coach_clients WHERE client_id=$1",[RICK_ID])).rows).toEqual([{coach_id:RICK_ID,status:'active',checkin_interval_weeks:1}]);
 expect((await db.query("SELECT * FROM notifications")).rows).toHaveLength(0);
});
it("self diary and favorites can be inserted and read but another client cannot be written",async()=>{
 await as(RICK_ID);await db.query("INSERT INTO food_diary_entries(client_id,diary_date,meal,food,amount,unit) VALUES($1,'2026-11-17','lunch','{}',1,'serving')",[RICK_ID]);
 expect((await db.query("SELECT client_id FROM food_diary_entries")).rows).toEqual([{client_id:RICK_ID}]);
 await db.query("INSERT INTO food_diary_favorites(client_id,food) VALUES($1,'{}')",[RICK_ID]);
 await expect(db.query("INSERT INTO food_diary_entries(client_id,diary_date,meal,food,amount,unit) VALUES($1,'2026-11-17','lunch','{}',1,'serving')",[other])).rejects.toThrow(/row-level security/);
 await expect(db.query("INSERT INTO food_diary_favorites(client_id,food) VALUES($1,'{}')",[other])).rejects.toThrow(/row-level security/);
 // Existing assigned-coach read permission is deliberately unchanged.
 expect((await db.query<{ok:boolean}>("SELECT diary_can_read($1) ok",['00000000-0000-0000-0000-000000000099'])).rows[0]?.ok).toBe(false);
});
it("self is assignable through the actual existing assignment transaction",async()=>{
 await db.exec('RESET ROLE');await as(RICK_ID);
 const p=(await db.query<{id:string}>("INSERT INTO programs(name) VALUES('Isolation fixture') RETURNING id")).rows[0]?.id;
 await db.query("INSERT INTO program_workouts(program_id,week,day,title) VALUES($1,1,1,'Self training')",[p]);
 const rows=await db.query("SELECT assign_program($1,$2,'2026-11-17')",[p,RICK_ID]);expect(rows.rows).toHaveLength(1);
 expect((await db.query("SELECT client_id FROM client_workouts")).rows).toEqual([{client_id:RICK_ID}]);
});
it("another client cannot read/write self diary, favorites, workouts or session logs",async()=>{
 await as(other);
 expect((await db.query("SELECT * FROM food_diary_entries")).rows).toHaveLength(0);
 expect((await db.query("SELECT * FROM food_diary_favorites")).rows).toHaveLength(0);
 expect((await db.query("SELECT * FROM client_workouts")).rows).toHaveLength(0);
 await expect(db.query("INSERT INTO food_diary_entries(client_id,diary_date,meal,food,amount,unit) VALUES($1,'2026-11-17','lunch','{}',1,'serving')",[RICK_ID])).rejects.toThrow(/row-level security/);
 await expect(db.query("INSERT INTO client_workouts(coach_id,client_id,scheduled_date) VALUES($1,$1,'2026-11-17')",[RICK_ID])).rejects.toThrow(/row-level security/);
 await expect(db.query("INSERT INTO workout_sessions(client_id) VALUES($1)",[RICK_ID])).rejects.toThrow(/row-level security/);
 await as(RICK_ID);await expect(db.query("INSERT INTO workout_sessions(client_id) VALUES($1)",[other])).rejects.toThrow(/row-level security/);
});
it("self notifications are suppressed while real-client notifications remain",async()=>{
 await db.exec('RESET ROLE');await db.query("INSERT INTO notifications VALUES($1::uuid,'Ricardo sent a nutrition check-in','self','/coach/clients/'||$1::text)",[RICK_ID]);
 expect((await db.query("SELECT * FROM notifications")).rows).toHaveLength(0);
 await db.query("INSERT INTO notifications VALUES($1,'Client sent a nutrition check-in','client','/coach/clients/'||$2::text)",[RICK_ID,other]);
 expect((await db.query("SELECT * FROM notifications")).rows).toHaveLength(1);
});
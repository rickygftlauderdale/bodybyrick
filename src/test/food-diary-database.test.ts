// @vitest-environment node
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
const db=new PGlite();
const coach="1fe3ff05-5438-40ba-a02b-fc96ced83984",client="00000000-0000-0000-0000-000000000002",other="00000000-0000-0000-0000-000000000003",unassigned="00000000-0000-0000-0000-000000000004",fakeCoach="00000000-0000-0000-0000-000000000005";
beforeAll(async()=>{
 await db.exec(`CREATE ROLE authenticated;CREATE ROLE service_role;CREATE SCHEMA auth;GRANT USAGE ON SCHEMA auth TO authenticated;
 CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$SELECT nullif(current_setting('test.uid',true),'')::uuid$$;
 CREATE FUNCTION has_role(uuid,text) RETURNS boolean LANGUAGE sql AS $$SELECT CASE WHEN $2='coach' THEN $1 IN ('${coach}'::uuid,'${fakeCoach}'::uuid) ELSE $1 IN ('${client}'::uuid,'${other}'::uuid,'${unassigned}'::uuid) END$$;
 CREATE FUNCTION has_coaching_access() RETURNS boolean LANGUAGE sql AS $$SELECT coalesce(current_setting('test.access',true),'true')<>'false'$$;
 CREATE TABLE coach_clients(client_id uuid,coach_id uuid,status text);
 INSERT INTO coach_clients VALUES('${client}','${coach}','active'),('${other}','${fakeCoach}','active');`);
 await db.exec(readFileSync("drizzle/migrations/0022_preview_food_diary.sql","utf8"));
 await db.exec(`INSERT INTO food_diary_entries(client_id,diary_date,meal,food,amount,unit) VALUES('${client}','2026-11-08','breakfast','{}',1,'serving'),('${other}','2026-11-08','breakfast','{}',1,'serving'); SET ROLE authenticated;SET test.uid='${client}';`);
},30000);
afterAll(()=>db.close());
const read=async()=> (await db.query("SELECT client_id FROM food_diary_entries")).rows;
describe.sequential("diary RLS against actual migration",()=>{
 it("own client reads only own entries",async()=>{await db.exec(`SET test.uid='${client}'`);expect(await read()).toEqual([{client_id:client}]);});
 it("client cannot write another diary",async()=>{await expect(db.exec(`INSERT INTO food_diary_entries(client_id,diary_date,meal,food,amount,unit) VALUES('${other}','2026-11-08','lunch','{}',1,'serving')`)).rejects.toThrow(/row-level security/);});
 it("client cannot assign own targets",async()=>{await expect(db.exec(`INSERT INTO food_diary_targets(client_id,coach_id,calories) VALUES('${client}','${client}',2000)`)).rejects.toThrow(/row-level security/);});
 it("assigned sole coach reads only assigned active clients",async()=>{await db.exec(`SET test.uid='${coach}'`);expect(await read()).toEqual([{client_id:client}]);});
 it("unassigned coach cannot read another client's entries",async()=>{expect((await db.query(`SELECT * FROM food_diary_entries WHERE client_id='${other}'`)).rows).toHaveLength(0);});
 it("another coach role grants no broad access",async()=>{await db.exec(`SET test.uid='${fakeCoach}'`);expect(await read()).toHaveLength(0);});
 it("unassigned client has no access",async()=>{await db.exec(`SET test.uid='${unassigned}'`);expect(await read()).toHaveLength(0);});
 it("pending and leaving links deny diary access",async()=>{for(const status of ['pending','leaving']){await db.exec(`RESET ROLE;UPDATE coach_clients SET status='${status}' WHERE client_id='${client}';SET ROLE authenticated;SET test.uid='${client}'`);expect(await read()).toHaveLength(0);}await db.exec(`RESET ROLE;UPDATE coach_clients SET status='active' WHERE client_id='${client}';SET ROLE authenticated;`);});
 it("billing lock denies client entries",async()=>{await db.exec(`SET test.uid='${client}';SET test.access='false'`);expect(await read()).toHaveLength(0);await db.exec(`SET test.access='true'`);});
 it("clients cannot delete another client's entries",async()=>{await db.exec(`DELETE FROM food_diary_entries WHERE client_id='${other}';RESET ROLE;`);expect((await db.query(`SELECT * FROM food_diary_entries WHERE client_id='${other}'`)).rows).toHaveLength(1);await db.exec(`SET ROLE authenticated`);});
 it("assigned coach can set real targets but not log intake",async()=>{await db.exec(`SET test.uid='${coach}';INSERT INTO food_diary_targets(client_id,coach_id,calories) VALUES('${client}','${coach}',2150);`);expect((await db.query<{calories:string}>("SELECT calories FROM food_diary_targets")).rows[0]?.calories).toBe("2150");await expect(db.exec(`INSERT INTO food_diary_entries(client_id,diary_date,meal,food,amount,unit) VALUES('${client}','2026-11-08','lunch','{}',1,'serving')`)).rejects.toThrow(/row-level security/);});
});
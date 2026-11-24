// @vitest-environment node
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { beforeAll, afterAll, expect, it } from "vitest";
const db=new PGlite(),me="00000000-0000-0000-0000-000000000002",other="00000000-0000-0000-0000-000000000003";
async function as(id:string){await db.exec(`SET ROLE authenticated; SET request.jwt.claims='{"sub":"${id}","role":"authenticated"}'`);}
beforeAll(async()=>{
 await db.exec(`CREATE ROLE authenticated;CREATE ROLE anon;CREATE ROLE service_role;CREATE SCHEMA auth;GRANT USAGE ON SCHEMA auth TO authenticated;
 CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$SELECT (nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'sub')::uuid$$;
 CREATE FUNCTION public.diary_can_read(_client uuid) RETURNS boolean LANGUAGE sql STABLE AS $$SELECT _client='${me}'::uuid$$;`);
 await db.exec(readFileSync("drizzle/migrations/0037_food_ai_scan_cap.sql","utf8").replaceAll("--> statement-breakpoint",""));
},30000);
afterAll(()=>db.close());
const scan=async()=>(await db.query<{ok:boolean}>("SELECT consume_food_ai_scan() ok")).rows[0]?.ok;
it("allows 30 combined scans per day and rejects the 31st",async()=>{await as(me);for(let i=1;i<=30;i++) expect(await scan()).toBe(true);expect(await scan()).toBe(false);});
it("users without diary access cannot consume scans",async()=>{await as(other);expect(await scan()).toBe(false);});
it("authenticated users cannot read or write the usage counter directly",async()=>{await as(me);await expect(db.query("SELECT * FROM food_ai_scan_usage")).rejects.toThrow(/permission/);await expect(db.query(`UPDATE food_ai_scan_usage SET count=0`)).rejects.toThrow(/permission/);});

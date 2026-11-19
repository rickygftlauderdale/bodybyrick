// @vitest-environment node
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { beforeAll, afterAll, expect, it } from "vitest";
const db=new PGlite();
const coach="00000000-0000-0000-0000-000000000001",other="00000000-0000-0000-0000-000000000002";
beforeAll(async()=>{
 await db.exec(`CREATE ROLE authenticated; CREATE ROLE anon; CREATE ROLE service_role; CREATE SCHEMA auth; CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$SELECT current_setting('test.uid')::uuid$$; CREATE FUNCTION has_role(uuid,text) RETURNS boolean LANGUAGE sql AS $$SELECT $1='${coach}'::uuid AND $2='coach'$$; CREATE TABLE programs(id uuid,coach_id uuid,name text,archived_at timestamptz,assistant_library boolean); CREATE TABLE program_workouts(id uuid,program_id uuid,week integer,day integer,title text);`);
 for(const [i,name,archived,saved,owner] of [[1,"Visible",false,false,coach],[2,"Stan saved workouts",true,true,coach],[3,"Old",true,false,coach],[4,"Other",false,false,other]] as const){
 const id=`00000000-0000-0000-0000-${String(i).padStart(12,"0")}`;
 await db.query("INSERT INTO programs VALUES($1,$2,$3,$4,$5)",[id,owner,name,archived?new Date():null,saved]);
 await db.query("INSERT INTO program_workouts VALUES($1,$1,1,2,$2)",[id,name]);
 }
 await db.exec(readFileSync("drizzle/migrations/0035_coach_assignable_workouts.sql","utf8"));
 await db.exec(`SET ROLE authenticated; SET test.uid='${coach}';`);
},30000);
afterAll(()=>db.close());
it("authenticated coach sees visible days and hidden saved singles, not archived/other programs",async()=>{expect((await db.query("SELECT title,saved FROM list_assignable_workouts()")).rows).toEqual([{title:"Visible",saved:false},{title:"Stan saved workouts",saved:true}]);});
it("non-coach gets no workouts",async()=>{await db.exec(`SET test.uid='${other}'`);expect((await db.query("SELECT * FROM list_assignable_workouts()")).rows).toEqual([]);});
it("another coach sees only their own days, never this coach's saved singles",async()=>{
 await db.exec(`RESET ROLE; CREATE OR REPLACE FUNCTION has_role(uuid,text) RETURNS boolean LANGUAGE sql AS $$SELECT $1 IN ('${coach}'::uuid,'${other}'::uuid) AND $2='coach'$$; SET ROLE authenticated; SET test.uid='${other}';`);
 expect((await db.query("SELECT title FROM list_assignable_workouts()")).rows).toEqual([{title:"Other"}]);
});
it("anonymous role cannot call the picker",async()=>{await db.exec("RESET ROLE; SET ROLE anon");await expect(db.query("SELECT * FROM list_assignable_workouts()")).rejects.toThrow(/permission denied/);});
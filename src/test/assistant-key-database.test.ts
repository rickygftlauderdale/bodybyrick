// @vitest-environment node
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { beforeAll,afterAll,expect,it } from "vitest";
import { RICK_ID } from "@/lib/self-training";
import { hashAssistantKey } from "@/lib/assistant-key";
const db=new PGlite();let id:string;
beforeAll(async()=>{await db.exec(`CREATE ROLE authenticated;CREATE ROLE anon;CREATE ROLE service_role;CREATE SCHEMA auth;GRANT USAGE ON SCHEMA auth TO authenticated;CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$SELECT nullif(current_setting('test.uid',true),'')::uuid$$;CREATE FUNCTION has_role(uuid,text) RETURNS boolean LANGUAGE sql AS $$SELECT $1='${RICK_ID}'::uuid AND $2='coach'$$;`);await db.exec(readFileSync('drizzle/migrations/0029_assistant_read_keys.sql','utf8'));},30000);
afterAll(()=>db.close());
it('only Ricardo can create/select own keys under authenticated-role RLS',async()=>{
 await db.exec(`SET ROLE authenticated;SET test.uid='${RICK_ID}'`);
 const hash=await hashAssistantKey(String(crypto.randomUUID()));id=(await db.query<{id:string}>('INSERT INTO assistant_api_keys(client_id,key_hash,last_four) VALUES($1,$2,$3) RETURNING id',[RICK_ID,hash,'test'])).rows[0]?.id??'';
 await db.exec(`SET test.uid='00000000-0000-0000-0000-000000000002'`);
 expect((await db.query('SELECT * FROM assistant_api_keys')).rows).toHaveLength(0);
 await expect(db.query('INSERT INTO assistant_api_keys(client_id,key_hash,last_four) VALUES($1,$2,$3)',[RICK_ID,await hashAssistantKey(crypto.randomUUID()),'test'])).rejects.toThrow(/row-level security/);
 expect((await db.query('UPDATE assistant_api_keys SET revoked_at=now() RETURNING id')).rows).toHaveLength(0);
});
it('atomic database limiter permits 60 and denies 61; resets after 10 minutes; revocation denies reuse',async()=>{
 await db.exec('RESET ROLE');for(let i=0;i<60;i++)expect((await db.query<{ok:boolean}>('SELECT consume_assistant_request($1) ok',[id])).rows[0]?.ok).toBe(true);
 expect((await db.query<{ok:boolean}>('SELECT consume_assistant_request($1) ok',[id])).rows[0]?.ok).toBe(false);
 await db.query("UPDATE assistant_api_keys SET window_started_at=now()-interval '10 minutes' WHERE id=$1",[id]);expect((await db.query<{ok:boolean}>('SELECT consume_assistant_request($1) ok',[id])).rows[0]?.ok).toBe(true);
 await db.exec(`SET ROLE authenticated;SET test.uid='${RICK_ID}'`);await db.query('UPDATE assistant_api_keys SET revoked_at=now() WHERE id=$1',[id]);await db.exec('RESET ROLE');expect((await db.query<{ok:boolean}>('SELECT consume_assistant_request($1) ok',[id])).rows[0]?.ok).toBe(false);
});
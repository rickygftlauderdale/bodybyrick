// @vitest-environment node
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
const db = new PGlite();
const member = '00000000-0000-0000-0000-000000000002';
const coach = '00000000-0000-0000-0000-000000000001';
const sql = (name: string) => readFileSync(`drizzle/migrations/${name}.sql`, 'utf8');
beforeAll(async () => {
  await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role; CREATE SCHEMA auth;
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$ SELECT nullif(current_setting('test.uid',true),'')::uuid $$;
    CREATE FUNCTION has_role(uuid,text) RETURNS boolean LANGUAGE sql AS $$ SELECT $1='${coach}'::uuid AND $2='coach' $$;
    CREATE TABLE coach_clients(client_id uuid,coach_id uuid,status text,ends_at timestamptz,trial_ends_at timestamptz);
    INSERT INTO coach_clients VALUES('${member}','${coach}','active',null,null);
    CREATE TABLE client_billing_exceptions(client_id uuid,coach_id uuid);
    CREATE TABLE subscriptions(id serial,user_id uuid,environment text,checkout_verified boolean,price_id text,status text,current_period_end timestamptz,cancel_at timestamptz,trial_end timestamptz,created_at timestamptz DEFAULT now());
    CREATE TABLE checkins(client_id uuid,summary text);
    INSERT INTO checkins VALUES('${member}','existing history');
    ALTER TABLE checkins ENABLE ROW LEVEL SECURITY;
    GRANT SELECT,INSERT,UPDATE ON checkins TO authenticated;
    CREATE POLICY own_checkins ON checkins FOR ALL TO authenticated USING(client_id=auth.uid()) WITH CHECK(client_id=auth.uid());
    CREATE FUNCTION has_coaching_access() RETURNS boolean LANGUAGE sql AS $$ SELECT true $$;
    CREATE TABLE coach_usage(user_id uuid,usage_date date,messages integer DEFAULT 0, tokens integer DEFAULT 0,UNIQUE(user_id,usage_date));
    GRANT USAGE ON SCHEMA auth TO authenticated;`);
  const base = sql('0040_ai_coach_chat');
  await db.exec(base.slice(base.indexOf('CREATE FUNCTION public.coach_daily_message_limit'), base.indexOf('CREATE FUNCTION public.add_coach_tokens')));
  await db.exec(sql('0041_coach_voice_notes'));
  await db.exec(sql('0042_coach_live_calls'));
  await db.exec(sql('0043_self_guided_memberships'));
  await db.exec(`GRANT EXECUTE ON FUNCTION has_coaching_access() TO authenticated; SET ROLE authenticated; SET test.uid='${member}';`);
}, 30000);
afterAll(() => db.close());
async function plan(price: string, options: { env?: string; verified?: boolean; expired?: boolean; status?: string; trial?: boolean } = {}) {
  await db.exec(`RESET ROLE; DELETE FROM subscriptions; DELETE FROM coach_usage; UPDATE coach_clients SET status='active',ends_at=null,trial_ends_at=${options.trial ? "now()+interval '10 days'" : 'null'}; DELETE FROM client_billing_exceptions;
    INSERT INTO subscriptions(user_id,environment,checkout_verified,price_id,status,current_period_end,trial_end) VALUES('${member}','${options.env ?? 'live'}',${options.verified ?? true},'${price}','${options.status ?? 'active'}',now()+interval '${options.expired ? '-1' : '1'} day',now()+interval '1 day');
    SET ROLE authenticated; SET test.uid='${member}';`);
}
async function access() {
  return (await db.query<{workouts:boolean; ai:boolean; personal:boolean}>(`SELECT has_coaching_access() workouts,has_ai_coach_access() ai,has_personal_coaching_access() personal`)).rows[0];
}
async function gates() {
  return (await db.query<{a: {allowed:boolean;reason?:string}; b: {allowed:boolean}; c: {allowed:boolean}; d: {allowed:boolean}}>(`SELECT consume_coach_message() a,consume_coach_voice_note() b,consume_coach_speech() c,consume_coach_live_seconds(0) d`)).rows[0];
}
describe.sequential('self-guided membership enforcement', () => {
  it('$29 retains workouts and blocks every AI entry point before counting usage', async () => {
    await plan('app_workouts_monthly');
    expect(await access()).toEqual({workouts:true,ai:false,personal:false});
    const g = await gates();
    expect([g?.a.allowed,g?.b.allowed,g?.c.allowed,g?.d.allowed]).toEqual([false,false,false,false]);
    await db.exec('RESET ROLE');
    expect((await db.query('SELECT * FROM coach_usage')).rows).toHaveLength(0);
    await db.exec('SET ROLE authenticated');
  });
  it('$29 cannot regain AI through a remaining free trial or coach billing exception', async () => {
    await plan('app_workouts_monthly',{trial:true});
    await db.exec(`RESET ROLE; INSERT INTO client_billing_exceptions VALUES('${member}','${coach}'); SET ROLE authenticated;`);
    expect(await access()).toEqual({workouts:true,ai:false,personal:false});
  });
  it('$39.99 includes workouts and all AI entry points without personal coaching', async () => {
    await plan('app_assistant_monthly');
    expect(await access()).toEqual({workouts:true,ai:true,personal:false});
    const g = await gates();
    expect([g?.a.allowed,g?.b.allowed,g?.c.allowed,g?.d.allowed]).toEqual([true,true,true,true]);
  });
  it.each(['app_workouts_monthly','app_assistant_monthly'])('%s cannot submit a weekly check-in and keeps history', async price => {
    await plan(price);
    await expect(db.exec(`INSERT INTO checkins VALUES('${member}','new')`)).rejects.toThrow(/row-level security/);
    expect((await db.query('SELECT * FROM checkins')).rows).toEqual([{client_id:member,summary:'existing history'}]);
  });
  it.each(['workouts_monthly','workouts_nutrition_monthly','all_inclusive_monthly'])('%s retains existing coached access', async price => {
    await plan(price);
    expect(await access()).toEqual({workouts:true,ai:true,personal:true});
  });
  it.each([{env:'sandbox'},{verified:false},{expired:true},{status:'incomplete'}])('unverified or ineligible payments never unlock workouts: %j', async options => {
    await plan('app_assistant_monthly',options);
    expect(await access()).toEqual({workouts:false,ai:false,personal:false});
  });
  it('an expired leaving link cannot access any paid feature', async () => {
    await plan('app_assistant_monthly');
    await db.exec(`RESET ROLE; UPDATE coach_clients SET status='leaving',ends_at=now()-interval '1 second'; SET ROLE authenticated;`);
    expect(await access()).toEqual({workouts:false,ai:false,personal:false});
  });
  it('a newer $29 subscription cannot be overridden by an older AI membership', async () => {
    await plan('app_workouts_monthly');
    await db.exec(`RESET ROLE; INSERT INTO subscriptions(user_id,environment,checkout_verified,price_id,status,current_period_end,created_at) VALUES('${member}','live',true,'app_assistant_monthly','active',now()+interval '1 day',now()-interval '1 day'); SET ROLE authenticated;`);
    expect(await access()).toEqual({workouts:true,ai:false,personal:false});
  });
});

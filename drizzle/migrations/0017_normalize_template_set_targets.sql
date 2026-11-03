-- Body By Rick: move rest, RPE/RIR ranges, per-side reps and time ranges out of the seeded templates' set notes
-- into the structured target columns added in the previous migration. Idempotent: only parses tokens still in the
-- note; values already set are kept (coalesce). Only touches the 21 starter programs (fixed ids). The restore seed
-- function is redefined to normalize the programs it creates.

create or replace function public.bbr_parse_set_note(p_note text)
returns jsonb language plpgsql immutable set search_path = public as $fn$
declare t text; m text[]; keep text[] := '{}'; r jsonb := '{}'::jsonb;
  mult int;
begin
  if p_note is null or p_note = '' then return jsonb_build_object('note', coalesce(p_note,'')); end if;
  foreach t in array string_to_array(p_note, ' · ') loop
    if t = '' then continue; end if;
    m := regexp_match(t, '^\d+(?:-\d+)?/(leg|side|arm) \(per (?:leg|side|arm)\)$');
    if m is not null then r := r || jsonb_build_object('per_side', m[1]); continue; end if;
    m := regexp_match(t, '^(\d+)-(\d+) s$');
    if m is not null then r := r || jsonb_build_object('duration_sec', m[1]::int, 'duration_max_sec', m[2]::int); continue; end if;
    m := regexp_match(t, '^RIR (\d+(?:\.\d+)?)-(\d+(?:\.\d+)?)$');
    if m is not null then r := r || jsonb_build_object('rir', m[1]::numeric, 'rir_max', m[2]::numeric); continue; end if;
    m := regexp_match(t, '^RPE (\d+(?:\.\d+)?)(?:-(\d+(?:\.\d+)?))?(?: \(RIR (\d+(?:\.\d+)?)(?:-(\d+(?:\.\d+)?))?\))?( on hard bits)?$');
    if m is not null then
      r := r || jsonb_build_object('rpe', m[1]::numeric);
      if m[2] is not null then r := r || jsonb_build_object('rpe_max', m[2]::numeric); end if;
      if m[3] is not null then r := r || jsonb_build_object('rir', m[3]::numeric); end if;
      if m[4] is not null then r := r || jsonb_build_object('rir_max', m[4]::numeric); end if;
      if m[5] is not null then keep := array_append(keep, 'RPE applies to the hard intervals'); end if;
      continue;
    end if;
    m := regexp_match(t, '^No rest - go to \w+$');
    if m is not null then r := r || jsonb_build_object('rest_sec', 0); continue; end if;
    m := regexp_match(t, '^Rest (\d+)(?:-(\d+))? (s|min)(?: \((.*)\))?$');
    if m is not null then
      mult := case when m[3] = 'min' then 60 else 1 end;
      r := r || jsonb_build_object('rest_sec', m[1]::int * mult);
      if m[2] is not null then r := r || jsonb_build_object('rest_max_sec', m[2]::int * mult); end if;
      if m[4] is not null then keep := array_append(keep, upper(left(m[4],1)) || substr(m[4],2)); end if;
      continue;
    end if;
    keep := array_append(keep, t);
  end loop;
  return r || jsonb_build_object('note', array_to_string(keep, ' · '));
end $fn$;
revoke all on function public.bbr_parse_set_note(text) from public, anon, authenticated;

create or replace function public.bbr_normalize_program_sets(p_program uuid)
returns integer language plpgsql security definer set search_path = public as $fn$
declare n integer;
begin
  with targets as (
    select s.id, public.bbr_parse_set_note(s.note) j
    from public.program_sets s
    join public.program_exercises e on e.id = s.exercise_row_id
    join public.program_blocks b on b.id = e.block_id
    join public.program_workouts w on w.id = b.workout_id
    where w.program_id = p_program
  )
  update public.program_sets s set
    rest_sec         = coalesce(s.rest_sec, (t.j->>'rest_sec')::int),
    rest_max_sec     = coalesce(s.rest_max_sec, (t.j->>'rest_max_sec')::int),
    rpe              = coalesce(s.rpe, (t.j->>'rpe')::numeric),
    rpe_max          = coalesce(s.rpe_max, (t.j->>'rpe_max')::numeric),
    rir              = coalesce(s.rir, (t.j->>'rir')::numeric),
    rir_max          = coalesce(s.rir_max, (t.j->>'rir_max')::numeric),
    duration_sec     = coalesce(s.duration_sec, (t.j->>'duration_sec')::int),
    duration_max_sec = coalesce(s.duration_max_sec, (t.j->>'duration_max_sec')::int),
    per_side         = coalesce(s.per_side, t.j->>'per_side'),
    note             = t.j->>'note'
  from targets t
  where s.id = t.id and s.note is distinct from (t.j->>'note');
  get diagnostics n = row_count;
  return n;
end $fn$;
revoke all on function public.bbr_normalize_program_sets(uuid) from public, anon, authenticated;

create or replace function public.seed_bodybyrick_program(p_coach uuid, p jsonb)
returns boolean language plpgsql security definer set search_path = public as $fn$
declare pid uuid := (p->>'id')::uuid;
begin
  if p_coach is null or pid is null then return false; end if;
  if not exists (select 1 from public.user_roles where user_id = p_coach and role::text = 'coach') then
    raise exception 'seed target is not a coach';
  end if;
  if exists (select 1 from public.programs where id = pid) then return false; end if;
  insert into public.programs(id, coach_id, name, description) values (pid, p_coach, p->>'name', coalesce(p->>'d', ''));
  insert into public.program_workouts(id, program_id, week, day, title, instructions)
    select (w->>'id')::uuid, pid, (w->>'wk')::int, (w->>'dy')::int, coalesce(w->>'t', ''), coalesce(w->>'i', '')
    from jsonb_array_elements(p->'w') w;
  insert into public.program_blocks(id, workout_id, position, label, section_type, kind)
    select (b->>'id')::uuid, (w->>'id')::uuid, (b->>'p')::int, b->>'l', b->>'s', b->>'k'
    from jsonb_array_elements(p->'w') w, jsonb_array_elements(w->'b') b;
  insert into public.program_exercises(id, block_id, position, exercise_id, name, notes)
    select (e->>'id')::uuid, (b->>'id')::uuid, (e->>'p')::int,
      (select x.id from public.exercises x where x.created_by = p_coach and lower(trim(x.name)) = lower(trim(e->>'n')) order by x.created_at limit 1),
      e->>'n', coalesce(e->>'no', '')
    from jsonb_array_elements(p->'w') w, jsonb_array_elements(w->'b') b, jsonb_array_elements(b->'e') e;
  insert into public.program_sets(id, exercise_row_id, set_number, reps_min, reps_max, duration_sec, rpe, rir, note)
    select (s->>'id')::uuid, (e->>'id')::uuid, (s->>'n')::int, (s->>'a')::int, (s->>'z')::int, (s->>'u')::int,
      (s->>'r')::numeric, (s->>'i')::numeric, coalesce(s->>'o', '')
    from jsonb_array_elements(p->'w') w, jsonb_array_elements(w->'b') b, jsonb_array_elements(b->'e') e, jsonb_array_elements(e->'s') s;
  perform public.bbr_normalize_program_sets(pid);
  return true;
end $fn$;

revoke all on function public.seed_bodybyrick_program(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.seed_bodybyrick_program(uuid, jsonb) to service_role;

do $do$
declare pid uuid;
begin
  foreach pid in array array['6cd0be8c-2ffd-5ec9-868a-0243629dad69','9acd1615-8515-55b5-a1f4-faccf4caf4e5','94615b75-f4a2-5c3e-b9f3-1a7471b0fb0d','c03c63fa-7dae-5133-b43e-16937ee755da','ab6d5443-3e2d-52b9-8ca2-33e0f6015d49','2a898f62-7063-517e-9c8e-42357ee3b8ec','054eecdd-20fe-59f1-a4c2-0dfaffc93f42','d9d84130-7707-52b2-bd77-e1c1833c6179','aa4345ee-01ac-5ccd-a970-de96b3f27e23','07706f22-f41f-5e64-afe1-f26847a9b315','c7b4ac34-57f8-5ded-b8fb-2294a707a14c','2b7e82e8-44bc-505f-9e6f-1f8e5992c0a1','107acae1-7598-5c96-8401-995109619bc5','b3e52beb-607a-5048-afa4-f616cd6188d9','44021d05-393c-5c97-ae61-e504f552741a','3a94006b-f4e8-52b4-985a-bbcfbcc02090','77108eaa-0a42-52db-9778-624ec4a2fb2b','7549cfe3-9edf-5217-ae20-e40e5a6144a6','4781b3e2-a272-586e-abb4-f8f29ad8226f','0c2c4a5f-a11c-5c31-98ce-36cbebed01bb','150c094f-29bf-5b37-9799-1fc671658eec']::uuid[] loop
    if exists (select 1 from public.programs where id = pid) then
      perform public.bbr_normalize_program_sets(pid);
    end if;
  end loop;
end $do$;
-- Body By Rick: idempotent seed functions for the coach's starter library (76 exercises) and 21 program templates.
-- The data lives in the repo (src/data/bodybyrick-template-seed.json) and is passed in by a coach-only server action.
-- Exercises are added only when the coach has no exercise with the same name (case-insensitive); a program is
-- created only when its id doesn't exist yet. Never updates or deletes existing rows. Only service_role may execute.

create or replace function public.seed_bodybyrick_library(p_coach uuid, p_library jsonb)
returns integer language plpgsql security definer set search_path = public as $fn$
declare n integer;
begin
  if p_coach is null or p_library is null then return 0; end if;
  if not exists (select 1 from public.user_roles where user_id = p_coach and role::text = 'coach') then
    raise exception 'seed target is not a coach';
  end if;
  insert into public.exercises(created_by, name, tracking_type, instructions)
    select p_coach, x->>'name', x->>'tracking', coalesce(x->>'instructions', '')
    from jsonb_array_elements(p_library->'exercises') x
    where not exists (select 1 from public.exercises e
                      where e.created_by = p_coach and lower(trim(e.name)) = lower(trim(x->>'name')));
  get diagnostics n = row_count;
  insert into public.exercise_alternates(exercise_id, alternate_id)
    select ea.id, eb.id from jsonb_array_elements(p_library->'alternates') a
    join lateral (select e.id from public.exercises e where e.created_by = p_coach and lower(trim(e.name)) = lower(trim(a->>0)) order by e.created_at limit 1) ea on true
    join lateral (select e.id from public.exercises e where e.created_by = p_coach and lower(trim(e.name)) = lower(trim(a->>1)) order by e.created_at limit 1) eb on true
    where ea.id <> eb.id
    on conflict do nothing;
  return n;
end $fn$;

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
  return true;
end $fn$;

revoke all on function public.seed_bodybyrick_library(uuid, jsonb) from public, anon, authenticated;
revoke all on function public.seed_bodybyrick_program(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.seed_bodybyrick_library(uuid, jsonb) to service_role;
grant execute on function public.seed_bodybyrick_program(uuid, jsonb) to service_role;

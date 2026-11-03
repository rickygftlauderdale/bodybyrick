-- Body By Rick: make the beginner starter programs readable for first-time clients.
-- 1) seed_bodybyrick_program honors an optional simpler display name (e->>'dn') for the
--    exercise name snapshot, so starter data can show plain names while still matching
--    the library by the original name (e->>'n').
-- 2) The 7 "– Beginner" starter programs get simpler exercise names and a plain
--    "How to do it:" line above the existing coach note. Idempotent: rows already
--    carrying the line are left alone; library linkage (exercise_id) is never touched.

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
      coalesce(nullif(e->>'dn', ''), e->>'n'), coalesce(e->>'no', '')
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

with m(exercise_name, display_name, how_to) as (values
  ('General Warm-up','Warm-Up','Hop on a bike for 5 minutes, then do the listed warm-up moves to get loose.'),
  ('Goblet Squat',NULL,'Hold one dumbbell upright against your chest, sit down between your heels, then stand back up.'),
  ('Band Pull-Apart',NULL,'Hold a band straight out in front, pull it apart toward your chest, then slowly return.'),
  ('Dumbbell Bench Press',NULL,'Lie on the bench and press the dumbbells up from your chest until your arms are straight.'),
  ('Easy Bike Spin',NULL,'Pedal easily — just enough to keep moving and stay warm between exercises.'),
  ('Seated Cable Row',NULL,'Sit tall and pull the handle to your belly, squeezing your shoulder blades.'),
  ('Dumbbell Romanian Deadlift',NULL,'Soft knees, push your hips back and slide the dumbbells down your legs, then stand tall.'),
  ('Dumbbell Lateral Raise',NULL,'Raise both dumbbells out to shoulder height, leading with your elbows — no swinging.'),
  ('Front Plank',NULL,'Hold a straight line from head to heels on your forearms and toes, squeezing your glutes.'),
  ('Assault Bike Intervals','Bike Sprints','Pedal as hard as you can for the listed time, then rest and repeat.'),
  ('Trap Bar Deadlift','Hex Bar Deadlift','Stand inside the hex bar, grip the handles, brace your belly and stand up by pushing the floor away. Reset between reps.'),
  ('Lat Pulldown',NULL,'Pull the bar down to your chest, driving your elbows to your ribs, then let it rise slowly.'),
  ('Seated Dumbbell Shoulder Press',NULL,'Sit with back support and press both dumbbells straight overhead — don''t arch back.'),
  ('Dumbbell Split Squat',NULL,'Stand in a split stance and bend both knees to lower straight down, then push back up.'),
  ('Cable Triceps Pushdown',NULL,'Pin your elbows to your sides and push the handle down until your arms are straight.'),
  ('Dumbbell Hammer Curl',NULL,'Keep your elbows still at your sides and curl both dumbbells up, palms facing each other.'),
  ('Dead Bug',NULL,'Lie on your back, press your low back flat, and slowly lower opposite arm and leg.'),
  ('Incline Treadmill Walk',NULL,'Walk at an incline at a pace where you can still talk — this is your finisher.'),
  ('Leg Press',NULL,'Feet high and wide on the platform; lower with control and press back up without your butt lifting.'),
  ('Incline Dumbbell Press',NULL,'Set the bench to a low incline and press both dumbbells up from chest level.'),
  ('Chest-Supported Dumbbell Row',NULL,'Lie chest-down on the bench and row the dumbbells up, squeezing your shoulder blades.'),
  ('Lying Leg Curl',NULL,'Curl your heels toward your butt, then lower slowly over 3 seconds.'),
  ('Cable Face Pull',NULL,'Pull the rope toward your forehead with your thumbs back, squeezing your rear shoulders.'),
  ('Dumbbell Biceps Curl',NULL,'Curl both dumbbells from your sides to your shoulders through the full range.'),
  ('Pallof Press',NULL,'Stand sideways to the cable, press the handle straight out and hold — don''t let it twist you.'),
  ('Rower Intervals',NULL,'Row hard for the listed time, then rest and repeat — try to beat your split each week.'),
  ('Barbell Hip Thrust',NULL,'Shoulders on the bench, drive your hips up and squeeze your glutes 1 second at the top.'),
  ('Cable Kickback',NULL,'Lean slightly forward and kick your leg straight back, squeezing the glute — don''t arch your back.'),
  ('Seated Hip Abduction','Hip Abduction Machine','Sit in the machine and push your knees apart, leaning slightly forward for more glute.'),
  ('Dumbbell Step-Up',NULL,'Step onto a knee-high box, driving through the front heel to stand tall.'),
  ('Bulgarian Split Squat','Split Squat (rear foot on bench)','Rear foot on a bench behind you; lower straight down and push through the front foot.'),
  ('Cable Pull-Through','Cable Pull-Through (hip hinge)','Face away from the cable, hinge your hips back between your legs, then snap forward and squeeze.'),
  ('Cable Lateral Raise',NULL,'Raise your arm out to shoulder height, leading with the elbow — no swinging.'),
  ('Reverse Pec Deck','Rear Delt Fly Machine','Sit facing the machine and sweep your arms back, squeezing your rear shoulders.'),
  ('Assisted Pull-Up',NULL,'Pull your chin over the bar, using as little machine help as you can while still getting 6+ reps.'),
  ('Cable Chest Fly',NULL,'Bring both handles together in front of your chest in a hugging motion, then open slowly.'),
  ('Overhead Cable Triceps Extension',NULL,'Hold the rope overhead and straighten your elbows, keeping your upper arms still.'),
  ('Incline Dumbbell Curl',NULL,'Lie back on an incline bench and curl both dumbbells through the full range.'),
  ('Kettlebell Swing',NULL,'Hinge your hips back, then snap them forward to swing the bell to chest height — squeeze your glutes at the top.')
)
update public.program_exercises pe
set name = coalesce(m.display_name, pe.name),
    notes = case
      when pe.notes like 'How to do it:%' then pe.notes
      else 'How to do it: ' || m.how_to
        || case when coalesce(pe.notes, '') = '' then '' else E'\n' || pe.notes end
    end
from m
where lower(trim(pe.name)) = lower(trim(m.exercise_name))
  and exists (
    select 1
    from public.program_blocks b
    join public.program_workouts w on w.id = b.workout_id
    join public.programs p on p.id = w.program_id
    where b.id = pe.block_id and right(trim(p.name), 8) = 'Beginner'
  );

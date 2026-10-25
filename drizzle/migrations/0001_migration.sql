
-- Demo accounts and sample data
do $$
declare
  coach uuid := '11111111-1111-4111-8111-111111111111';
  maya uuid := '22222222-2222-4222-8222-222222222222';
  jordan uuid := '33333333-3333-4333-8333-333333333333';
  sam uuid := '44444444-4444-4444-8444-444444444444';
  t_upper uuid := 'aaaaaaaa-0000-4000-8000-000000000001';
  t_lower uuid := 'aaaaaaaa-0000-4000-8000-000000000002';
  u record;
begin
  for u in select * from (values
    (coach, 'coach@demo.fitcoach.app', 'Coach Ricardo', 'demo-coach-2026', null::timestamptz),
    (maya, 'maya@demo.fitcoach.app', 'Maya Chen', 'demo-client-2026', now() - interval '30 days'),
    (jordan, 'jordan@demo.fitcoach.app', 'Jordan Ellis', 'demo-client-2026', now() - interval '30 days'),
    (sam, 'sam@demo.fitcoach.app', 'Sam Okafor', 'demo-client-2026', now() - interval '30 days')
  ) as v(id, email, name, pw, invited)
  loop
    insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, invited_at,
      raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
      confirmation_token, recovery_token, email_change_token_new, email_change)
    values ('00000000-0000-0000-0000-000000000000', u.id, 'authenticated', 'authenticated', u.email,
      extensions.crypt(u.pw, extensions.gen_salt('bf')), now(), u.invited,
      '{"provider":"email","providers":["email"]}'::jsonb, jsonb_build_object('full_name', u.name),
      now() - interval '30 days', now(), '', '', '', '');
    insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
    values (gen_random_uuid(), u.id, u.id::text,
      jsonb_build_object('sub', u.id::text, 'email', u.email, 'email_verified', true), 'email', now(), now(), now());
  end loop;

  insert into public.user_roles (user_id, role) values (maya,'client'),(jordan,'client'),(sam,'client');
  insert into public.coach_clients (coach_id, client_id, checkin_interval_weeks) values
    (coach, maya, 1), (coach, jordan, 1), (coach, sam, 2);

  insert into public.workout_templates (id, coach_id, name, description) values
    (t_upper, coach, 'Upper Body A', 'Push/pull strength day. Rest 2 min between heavy sets.'),
    (t_lower, coach, 'Lower Body A', 'Squat-focused lower day.');
  insert into public.template_exercises (template_id, position, name, target_sets, target_reps, instructions) values
    (t_upper, 0, 'Bench Press', 4, '6-8', 'Shoulder blades pinned, touch mid-chest, 2s down.'),
    (t_upper, 1, 'Bent-Over Row', 3, '8-10', 'Flat back, pull to belly button, pause at top.'),
    (t_upper, 2, 'Overhead Press', 3, '8', 'Squeeze glutes, no lower-back arch.'),
    (t_upper, 3, 'Lat Pulldown', 3, '10-12', 'Lead with elbows, full stretch at top.'),
    (t_lower, 0, 'Back Squat', 4, '5', 'Brace before each rep, hit parallel.'),
    (t_lower, 1, 'Romanian Deadlift', 3, '8', 'Soft knees, hinge until hamstrings stretch.'),
    (t_lower, 2, 'Walking Lunge', 3, '10 / leg', 'Long stride, upright torso.'),
    (t_lower, 3, 'Calf Raise', 3, '15', 'Full range, 1s pause at top.');

  insert into public.assignments (id, coach_id, client_id, template_id, scheduled_date, status, note) values
    ('bbbbbbbb-0000-4000-8000-000000000001', coach, maya, t_upper, current_date - 7, 'submitted', ''),
    ('bbbbbbbb-0000-4000-8000-000000000002', coach, maya, t_lower, current_date - 2, 'submitted', ''),
    ('bbbbbbbb-0000-4000-8000-000000000003', coach, maya, t_upper, current_date, 'assigned', 'Try +2.5kg on bench if last week felt easy.'),
    ('bbbbbbbb-0000-4000-8000-000000000004', coach, maya, t_lower, current_date + 3, 'assigned', ''),
    ('bbbbbbbb-0000-4000-8000-000000000005', coach, jordan, t_lower, current_date - 4, 'submitted', ''),
    ('bbbbbbbb-0000-4000-8000-000000000006', coach, jordan, t_upper, current_date - 1, 'assigned', ''),
    ('bbbbbbbb-0000-4000-8000-000000000007', coach, sam, t_upper, current_date + 1, 'assigned', '');

  insert into public.workout_sessions (id, assignment_id, client_id, coach_id, template_id, name, session_date, status, client_comment, coach_feedback, feedback_at, submitted_at) values
    ('cccccccc-0000-4000-8000-000000000001', 'bbbbbbbb-0000-4000-8000-000000000001', maya, coach, t_upper, 'Upper Body A', current_date - 7, 'submitted',
      'Felt strong. Shoulder a bit tight on overhead press.', 'Great work Maya. Warm up the shoulder with band pull-aparts before pressing next time.', now() - interval '6 days', now() - interval '7 days'),
    ('cccccccc-0000-4000-8000-000000000002', 'bbbbbbbb-0000-4000-8000-000000000002', maya, coach, t_lower, 'Lower Body A', current_date - 2, 'submitted',
      'Squats moved well, lunges were brutal.', '', null, now() - interval '2 days'),
    ('cccccccc-0000-4000-8000-000000000003', 'bbbbbbbb-0000-4000-8000-000000000005', jordan, coach, t_lower, 'Lower Body A', current_date - 4, 'submitted',
      'Cut RDLs short, lower back felt off.', '', null, now() - interval '4 days');

  insert into public.session_sets (session_id, exercise_position, exercise_name, set_number, weight, reps, comment) values
    ('cccccccc-0000-4000-8000-000000000001',0,'Bench Press',1,50,8,''),('cccccccc-0000-4000-8000-000000000001',0,'Bench Press',2,52.5,7,''),
    ('cccccccc-0000-4000-8000-000000000001',0,'Bench Press',3,52.5,6,''),('cccccccc-0000-4000-8000-000000000001',0,'Bench Press',4,52.5,6,'Last rep slow'),
    ('cccccccc-0000-4000-8000-000000000001',1,'Bent-Over Row',1,40,10,''),('cccccccc-0000-4000-8000-000000000001',1,'Bent-Over Row',2,40,10,''),('cccccccc-0000-4000-8000-000000000001',1,'Bent-Over Row',3,40,9,''),
    ('cccccccc-0000-4000-8000-000000000001',2,'Overhead Press',1,30,8,''),('cccccccc-0000-4000-8000-000000000001',2,'Overhead Press',2,30,8,''),('cccccccc-0000-4000-8000-000000000001',2,'Overhead Press',3,30,6,'Shoulder tight'),
    ('cccccccc-0000-4000-8000-000000000001',3,'Lat Pulldown',1,45,12,''),('cccccccc-0000-4000-8000-000000000001',3,'Lat Pulldown',2,45,11,''),('cccccccc-0000-4000-8000-000000000001',3,'Lat Pulldown',3,45,10,''),
    ('cccccccc-0000-4000-8000-000000000002',0,'Back Squat',1,70,5,''),('cccccccc-0000-4000-8000-000000000002',0,'Back Squat',2,75,5,''),('cccccccc-0000-4000-8000-000000000002',0,'Back Squat',3,75,5,''),('cccccccc-0000-4000-8000-000000000002',0,'Back Squat',4,75,5,''),
    ('cccccccc-0000-4000-8000-000000000002',1,'Romanian Deadlift',1,60,8,''),('cccccccc-0000-4000-8000-000000000002',1,'Romanian Deadlift',2,60,8,''),('cccccccc-0000-4000-8000-000000000002',1,'Romanian Deadlift',3,60,8,''),
    ('cccccccc-0000-4000-8000-000000000002',2,'Walking Lunge',1,12,10,''),('cccccccc-0000-4000-8000-000000000002',2,'Walking Lunge',2,12,10,''),('cccccccc-0000-4000-8000-000000000002',2,'Walking Lunge',3,12,8,'Legs gone'),
    ('cccccccc-0000-4000-8000-000000000002',3,'Calf Raise',1,40,15,''),('cccccccc-0000-4000-8000-000000000002',3,'Calf Raise',2,40,15,''),('cccccccc-0000-4000-8000-000000000002',3,'Calf Raise',3,40,15,''),
    ('cccccccc-0000-4000-8000-000000000003',0,'Back Squat',1,90,5,''),('cccccccc-0000-4000-8000-000000000003',0,'Back Squat',2,95,5,''),('cccccccc-0000-4000-8000-000000000003',0,'Back Squat',3,95,4,''),('cccccccc-0000-4000-8000-000000000003',0,'Back Squat',4,95,4,''),
    ('cccccccc-0000-4000-8000-000000000003',1,'Romanian Deadlift',1,80,8,''),('cccccccc-0000-4000-8000-000000000003',1,'Romanian Deadlift',2,80,6,'Lower back twinge, stopped');

  insert into public.checkins (client_id, coach_id, summary, coach_reply, replied_at, created_at) values
    (maya, coach, 'Averaged 1,950 kcal and 130g protein. Hit protein 5 of 7 days. Weekend was a birthday dinner.', 'Solid week! Plan a protein-heavy lunch before social dinners.', now() - interval '8 days', now() - interval '9 days'),
    (maya, coach, 'Averaged 2,010 kcal, 138g protein. Logged every day in MyFitnessPal. Feeling less hungry in the evenings.', '', null, now() - interval '1 day'),
    (jordan, coach, 'Missed logging 3 days. Roughly 2,600 kcal on logged days. Work travel.', '', null, now() - interval '5 days');

  insert into public.notifications (user_id, title, body, link, created_at) values
    (coach, 'Maya Chen submitted a workout', 'Lower Body A', '/coach/sessions/cccccccc-0000-4000-8000-000000000002', now() - interval '2 days'),
    (coach, 'Jordan Ellis submitted a workout', 'Lower Body A', '/coach/sessions/cccccccc-0000-4000-8000-000000000003', now() - interval '4 days'),
    (coach, 'Maya Chen sent a nutrition check-in', 'Averaged 2,010 kcal, 138g protein.', '/coach/clients/22222222-2222-4222-8222-222222222222', now() - interval '1 day'),
    (maya, 'Coach feedback on Upper Body A', 'Great work Maya. Warm up the shoulder with band pull-aparts before pressing next time.', '/client/history/cccccccc-0000-4000-8000-000000000001', now() - interval '6 days');
end $$;

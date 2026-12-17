CREATE TABLE public.coach_profiles (
  user_id uuid PRIMARY KEY DEFAULT auth.uid(),
  goals text NOT NULL DEFAULT '' CHECK (length(goals) <= 2000),
  calories_target numeric CHECK (calories_target > 0 AND calories_target <= 20000),
  protein_target numeric CHECK (protein_target >= 0 AND protein_target <= 2000),
  carbs_target numeric CHECK (carbs_target >= 0 AND carbs_target <= 3000),
  fat_target numeric CHECK (fat_target >= 0 AND fat_target <= 1000),
  diet_prefs text NOT NULL DEFAULT '' CHECK (length(diet_prefs) <= 2000),
  injuries text NOT NULL DEFAULT '' CHECK (length(injuries) <= 2000),
  equipment text NOT NULL DEFAULT '' CHECK (length(equipment) <= 2000),
  coaching_style text CHECK (coaching_style IS NULL OR length(coaching_style) <= 200),
  timezone text NOT NULL DEFAULT 'America/New_York' CHECK (length(timezone) BETWEEN 1 AND 64),
  day_cutoff_hour integer NOT NULL DEFAULT 0 CHECK (day_cutoff_hour BETWEEN 0 AND 12),
  units text CHECK (units IS NULL OR units IN ('lb','kg')),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.coach_profiles TO authenticated;
GRANT ALL ON public.coach_profiles TO service_role;
ALTER TABLE public.coach_profiles ENABLE ROW LEVEL SECURITY;
CREATE POLICY coach_profiles_owner ON public.coach_profiles FOR ALL TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

CREATE TABLE public.coach_memories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid(),
  category text NOT NULL DEFAULT 'other' CHECK (category IN ('goal','routine','injury','preference','food_rule','schedule','other')),
  content text NOT NULL CHECK (length(btrim(content)) BETWEEN 1 AND 1000),
  source text NOT NULL DEFAULT 'member' CHECK (source IN ('member','inferred')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  archived_at timestamptz
);
CREATE INDEX coach_memories_user_idx ON public.coach_memories (user_id, archived_at, created_at);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.coach_memories TO authenticated;
GRANT ALL ON public.coach_memories TO service_role;
ALTER TABLE public.coach_memories ENABLE ROW LEVEL SECURITY;
CREATE POLICY coach_memories_owner ON public.coach_memories FOR ALL TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

CREATE TABLE public.coach_threads (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid(),
  title text NOT NULL DEFAULT '' CHECK (length(title) <= 200),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX coach_threads_user_idx ON public.coach_threads (user_id, created_at);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.coach_threads TO authenticated;
GRANT ALL ON public.coach_threads TO service_role;
ALTER TABLE public.coach_threads ENABLE ROW LEVEL SECURITY;
CREATE POLICY coach_threads_owner ON public.coach_threads FOR ALL TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

CREATE TABLE public.coach_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  thread_id uuid NOT NULL REFERENCES public.coach_threads(id) ON DELETE CASCADE,
  user_id uuid NOT NULL DEFAULT auth.uid(),
  role text NOT NULL CHECK (role IN ('user','assistant')),
  content text NOT NULL DEFAULT '' CHECK (length(content) <= 20000),
  tool_calls jsonb NOT NULL DEFAULT '[]'::jsonb,
  input_tokens integer,
  output_tokens integer,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX coach_messages_thread_idx ON public.coach_messages (thread_id, created_at);
CREATE INDEX coach_messages_user_idx ON public.coach_messages (user_id);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.coach_messages TO authenticated;
GRANT ALL ON public.coach_messages TO service_role;
ALTER TABLE public.coach_messages ENABLE ROW LEVEL SECURITY;
CREATE POLICY coach_messages_owner ON public.coach_messages FOR ALL TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id AND EXISTS (SELECT 1 FROM public.coach_threads t WHERE t.id = thread_id AND t.user_id = auth.uid()));

-- Audit trail: owners may read and append, never edit or delete.
CREATE TABLE public.coach_action_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid(),
  tool text NOT NULL CHECK (length(tool) BETWEEN 1 AND 100),
  args jsonb NOT NULL DEFAULT '{}'::jsonb,
  result jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX coach_action_log_user_idx ON public.coach_action_log (user_id, created_at);
GRANT SELECT, INSERT ON public.coach_action_log TO authenticated;
GRANT ALL ON public.coach_action_log TO service_role;
ALTER TABLE public.coach_action_log ENABLE ROW LEVEL SECURITY;
CREATE POLICY coach_action_log_read ON public.coach_action_log FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY coach_action_log_insert ON public.coach_action_log FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);

-- Usage counter: owners may read; only the functions below change it, so the cap cannot be reset.
CREATE TABLE public.coach_usage (
  user_id uuid NOT NULL,
  usage_date date NOT NULL,
  messages integer NOT NULL DEFAULT 0,
  tokens bigint NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, usage_date)
);
GRANT SELECT ON public.coach_usage TO authenticated;
GRANT ALL ON public.coach_usage TO service_role;
ALTER TABLE public.coach_usage ENABLE ROW LEVEL SECURITY;
CREATE POLICY coach_usage_read ON public.coach_usage FOR SELECT TO authenticated USING (auth.uid() = user_id);

-- The one place the daily member message limit is defined.
CREATE FUNCTION public.coach_daily_message_limit() RETURNS integer LANGUAGE sql IMMUTABLE SET search_path = public AS $$ SELECT 60 $$;

CREATE FUNCTION public.consume_coach_message() RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _uid uuid := auth.uid(); _day date := (now() AT TIME ZONE 'America/New_York')::date; _limit integer := public.coach_daily_message_limit(); _n integer;
BEGIN
  IF _uid IS NULL OR NOT public.has_coaching_access() THEN
    RETURN jsonb_build_object('allowed', false, 'reason', 'access', 'used', 0, 'limit', _limit);
  END IF;
  INSERT INTO public.coach_usage(user_id, usage_date, messages) VALUES (_uid, _day, 1)
  ON CONFLICT (user_id, usage_date) DO UPDATE SET messages = coach_usage.messages + 1
  WHERE coach_usage.messages < _limit
  RETURNING messages INTO _n;
  IF _n IS NULL THEN RETURN jsonb_build_object('allowed', false, 'reason', 'cap', 'used', _limit, 'limit', _limit); END IF;
  RETURN jsonb_build_object('allowed', true, 'used', _n, 'limit', _limit);
END $$;
REVOKE ALL ON FUNCTION public.consume_coach_message() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.consume_coach_message() TO authenticated;

CREATE FUNCTION public.add_coach_tokens(_tokens integer) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _uid uuid := auth.uid(); _day date := (now() AT TIME ZONE 'America/New_York')::date;
BEGIN
  IF _uid IS NULL OR _tokens IS NULL OR _tokens <= 0 THEN RETURN; END IF;
  UPDATE public.coach_usage SET tokens = tokens + least(_tokens, 5000000) WHERE user_id = _uid AND usage_date = _day;
END $$;
REVOKE ALL ON FUNCTION public.add_coach_tokens(integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.add_coach_tokens(integer) TO authenticated;

-- Completed workout logged from chat. Runs as the signed-in member under the existing
-- session rules; any client/user id inside the payload is ignored.
CREATE FUNCTION public.coach_log_workout(_payload jsonb) RETURNS jsonb LANGUAGE plpgsql SET search_path = public AS $$
DECLARE _uid uuid := auth.uid(); sid uuid; exercise jsonb; s jsonb; exercise_name text; matched boolean; pos int := 0; setnum int; result_exercises jsonb := '[]'; result_sets jsonb;
BEGIN
  IF _uid IS NULL THEN RAISE EXCEPTION 'Unauthorized'; END IF;
  IF length(btrim(coalesce(_payload->>'name',''))) NOT BETWEEN 1 AND 200 OR jsonb_typeof(_payload->'exercises') <> 'array' OR jsonb_array_length(_payload->'exercises') NOT BETWEEN 1 AND 40 THEN RAISE EXCEPTION 'Invalid workout'; END IF;
  INSERT INTO workout_sessions(client_id, name, session_date, client_comment)
  VALUES (_uid, btrim(_payload->>'name'), (_payload->>'date')::date, coalesce(_payload->>'notes','')) RETURNING id INTO sid;
  FOR exercise IN SELECT value FROM jsonb_array_elements(_payload->'exercises') LOOP
    IF jsonb_array_length(exercise->'sets') NOT BETWEEN 1 AND 20 THEN RAISE EXCEPTION 'Invalid workout'; END IF;
    SELECT name INTO exercise_name FROM exercises WHERE lower(btrim(name)) = lower(btrim(exercise->>'name')) ORDER BY id LIMIT 1;
    matched := FOUND; exercise_name := coalesce(exercise_name, btrim(exercise->>'name')); result_sets := '[]'; setnum := 0;
    FOR s IN SELECT value FROM jsonb_array_elements(exercise->'sets') LOOP
      setnum := setnum + 1;
      INSERT INTO session_sets(session_id, exercise_position, exercise_name, set_number, reps, weight, comment)
      VALUES (sid, pos, exercise_name, setnum, (s->>'reps')::int, (s->>'weight_kg')::numeric, '');
      result_sets := result_sets || jsonb_build_array(jsonb_build_object('set_number', setnum, 'reps', (s->>'reps')::int, 'weight', (s->>'weight_lb')::numeric, 'weight_unit', 'lb'));
    END LOOP;
    result_exercises := result_exercises || jsonb_build_array(jsonb_build_object('name', exercise_name, 'matched', matched, 'sets', result_sets));
    pos := pos + 1;
  END LOOP;
  UPDATE workout_sessions SET status = 'submitted' WHERE id = sid AND client_id = _uid;
  IF NOT FOUND THEN RAISE EXCEPTION 'Workout could not be saved'; END IF;
  RETURN jsonb_build_object('ok', true, 'session', jsonb_build_object('id', sid, 'date', _payload->>'date', 'name', btrim(_payload->>'name'), 'status', 'submitted', 'notes', coalesce(_payload->>'notes',''), 'exercises', result_exercises));
END $$;
REVOKE ALL ON FUNCTION public.coach_log_workout(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.coach_log_workout(jsonb) TO authenticated;

-- Workout scheduled from chat. Always adds a new workout for the signed-in member under
-- their own coach; it never updates or deletes an existing workout, started or not.
CREATE FUNCTION public.coach_plan_workout(_payload jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _uid uuid := auth.uid(); _coach uuid; _date date; wid uuid; bid uuid; eid uuid; library_id uuid; exercise_name text; block jsonb; exercise jsonb; prescription jsonb; bp int := 0; ep int; sn int; result_exercises jsonb := '[]';
BEGIN
  IF _uid IS NULL OR NOT public.has_coaching_access() THEN RAISE EXCEPTION 'Unauthorized'; END IF;
  SELECT coach_id INTO _coach FROM coach_clients WHERE client_id = _uid AND (status = 'active' OR (status = 'leaving' AND ends_at > now())) LIMIT 1;
  IF _coach IS NULL THEN RAISE EXCEPTION 'Unauthorized'; END IF;
  _date := (_payload->>'date')::date;
  IF _date IS NULL OR _date < (now() AT TIME ZONE 'America/New_York')::date - 1 OR _date > (now() AT TIME ZONE 'America/New_York')::date + 366 THEN RAISE EXCEPTION 'Invalid date'; END IF;
  IF length(btrim(coalesce(_payload->>'name',''))) NOT BETWEEN 1 AND 200 OR jsonb_typeof(_payload->'blocks') <> 'array' OR jsonb_array_length(_payload->'blocks') NOT BETWEEN 1 AND 40 THEN RAISE EXCEPTION 'Invalid workout'; END IF;
  PERFORM pg_advisory_xact_lock(hashtext(_uid::text));
  IF (SELECT count(*) FROM client_workouts WHERE client_id = _uid AND scheduled_date = _date) >= 6 THEN RAISE EXCEPTION 'Too many workouts on that day'; END IF;
  INSERT INTO client_workouts(coach_id, client_id, program_name, week, day, scheduled_date, title, instructions, status)
  VALUES (_coach, _uid, 'AI coach', 1, extract(isodow FROM _date), _date, btrim(_payload->>'name'), coalesce(_payload->>'instructions',''), 'assigned') RETURNING id INTO wid;
  FOR block IN SELECT value FROM jsonb_array_elements(_payload->'blocks') LOOP
    INSERT INTO client_blocks(workout_id, position, label, kind) VALUES (wid, bp, block->>'label', block->>'kind') RETURNING id INTO bid;
    ep := 0;
    FOR exercise IN SELECT value FROM jsonb_array_elements(block->'exercises') LOOP
      library_id := NULL; exercise_name := NULL;
      SELECT id, name INTO library_id, exercise_name FROM exercises WHERE created_by = _coach AND lower(btrim(name)) = lower(btrim(exercise->>'name')) ORDER BY id LIMIT 1;
      exercise_name := coalesce(exercise_name, btrim(exercise->>'name'));
      INSERT INTO client_exercises(block_id, position, exercise_id, name, notes) VALUES (bid, ep, library_id, exercise_name, coalesce(exercise->>'notes','')) RETURNING id INTO eid;
      prescription := exercise->'prescription';
      IF (prescription->>'count')::int NOT BETWEEN 1 AND 20 OR NOT (coalesce((prescription->>'reps_min')::int, 0) BETWEEN 1 AND 10000 OR coalesce((prescription->>'duration_sec')::int, 0) > 0) THEN RAISE EXCEPTION 'Invalid target'; END IF;
      FOR sn IN 1..(prescription->>'count')::int LOOP
        INSERT INTO client_sets(exercise_row_id, set_number, reps_min, reps_max, duration_sec, duration_max_sec)
        VALUES (eid, sn, (prescription->>'reps_min')::int, (prescription->>'reps_max')::int, (prescription->>'duration_sec')::int, (prescription->>'duration_max_sec')::int);
      END LOOP;
      result_exercises := result_exercises || jsonb_build_array(jsonb_build_object('name', exercise_name, 'group', exercise->>'group', 'matched', library_id IS NOT NULL, 'target', exercise->>'target', 'sets', (prescription->>'count')::int));
      ep := ep + 1;
    END LOOP;
    bp := bp + 1;
  END LOOP;
  RETURN jsonb_build_object('ok', true, 'workout', jsonb_build_object('id', wid, 'date', _date, 'name', btrim(_payload->>'name'), 'status', 'assigned', 'exercises', result_exercises));
END $$;
REVOKE ALL ON FUNCTION public.coach_plan_workout(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.coach_plan_workout(jsonb) TO authenticated;
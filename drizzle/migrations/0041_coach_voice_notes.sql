ALTER TABLE public.coach_usage ADD COLUMN voice_notes integer NOT NULL DEFAULT 0;
ALTER TABLE public.coach_usage ADD COLUMN spoken_replies integer NOT NULL DEFAULT 0;

-- The one place each daily limit is defined.
CREATE FUNCTION public.coach_daily_voice_limit() RETURNS integer LANGUAGE sql IMMUTABLE SET search_path = public AS $$ SELECT 40 $$;
CREATE FUNCTION public.coach_daily_speech_limit() RETURNS integer LANGUAGE sql IMMUTABLE SET search_path = public AS $$ SELECT 60 $$;

-- Counts one voice note for the signed-in member. Separate from the message cap; members cannot write coach_usage themselves.
CREATE FUNCTION public.consume_coach_voice_note() RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _uid uuid := auth.uid(); _day date := (now() AT TIME ZONE 'America/New_York')::date; _limit integer := public.coach_daily_voice_limit(); _n integer;
BEGIN
  IF _uid IS NULL OR NOT public.has_coaching_access() THEN
    RETURN jsonb_build_object('allowed', false, 'reason', 'access', 'used', 0, 'limit', _limit);
  END IF;
  INSERT INTO public.coach_usage(user_id, usage_date, voice_notes) VALUES (_uid, _day, 1)
  ON CONFLICT (user_id, usage_date) DO UPDATE SET voice_notes = coach_usage.voice_notes + 1
  WHERE coach_usage.voice_notes < _limit
  RETURNING voice_notes INTO _n;
  IF _n IS NULL THEN RETURN jsonb_build_object('allowed', false, 'reason', 'cap', 'used', _limit, 'limit', _limit); END IF;
  RETURN jsonb_build_object('allowed', true, 'used', _n, 'limit', _limit);
END $$;
REVOKE ALL ON FUNCTION public.consume_coach_voice_note() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.consume_coach_voice_note() TO authenticated;

-- Counts one reply read aloud for the signed-in member.
CREATE FUNCTION public.consume_coach_speech() RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _uid uuid := auth.uid(); _day date := (now() AT TIME ZONE 'America/New_York')::date; _limit integer := public.coach_daily_speech_limit(); _n integer;
BEGIN
  IF _uid IS NULL OR NOT public.has_coaching_access() THEN
    RETURN jsonb_build_object('allowed', false, 'reason', 'access', 'used', 0, 'limit', _limit);
  END IF;
  INSERT INTO public.coach_usage(user_id, usage_date, spoken_replies) VALUES (_uid, _day, 1)
  ON CONFLICT (user_id, usage_date) DO UPDATE SET spoken_replies = coach_usage.spoken_replies + 1
  WHERE coach_usage.spoken_replies < _limit
  RETURNING spoken_replies INTO _n;
  IF _n IS NULL THEN RETURN jsonb_build_object('allowed', false, 'reason', 'cap', 'used', _limit, 'limit', _limit); END IF;
  RETURN jsonb_build_object('allowed', true, 'used', _n, 'limit', _limit);
END $$;
REVOKE ALL ON FUNCTION public.consume_coach_speech() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.consume_coach_speech() TO authenticated;
ALTER TABLE public.coach_usage ADD COLUMN live_seconds integer NOT NULL DEFAULT 0;

-- The one place the daily live-call limit is defined, in seconds (900 = 15 minutes).
CREATE FUNCTION public.coach_daily_live_seconds_limit() RETURNS integer LANGUAGE sql IMMUTABLE SET search_path = public AS $$ SELECT 900 $$;

-- Counts live-call time for the signed-in member. Pass 0 to check before a call starts.
-- 'allowed' is true while time is left after counting. Only time is stored: never audio.
-- Members cannot write coach_usage themselves, and this routine can only add time, up to the limit.
CREATE FUNCTION public.consume_coach_live_seconds(_seconds integer) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _uid uuid := auth.uid(); _day date := (now() AT TIME ZONE 'America/New_York')::date; _limit integer := public.coach_daily_live_seconds_limit();
  _add integer := least(greatest(coalesce(_seconds, 0), 0), 60); _n integer;
BEGIN
  IF _uid IS NULL OR NOT public.has_coaching_access() THEN
    RETURN jsonb_build_object('allowed', false, 'reason', 'access', 'used', 0, 'limit', _limit);
  END IF;
  INSERT INTO public.coach_usage(user_id, usage_date, live_seconds) VALUES (_uid, _day, least(_add, _limit))
  ON CONFLICT (user_id, usage_date) DO UPDATE SET live_seconds = least(coach_usage.live_seconds + _add, _limit)
  RETURNING live_seconds INTO _n;
  IF _n >= _limit THEN RETURN jsonb_build_object('allowed', false, 'reason', 'cap', 'used', _n, 'limit', _limit); END IF;
  RETURN jsonb_build_object('allowed', true, 'used', _n, 'limit', _limit);
END $$;
REVOKE ALL ON FUNCTION public.consume_coach_live_seconds(integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.consume_coach_live_seconds(integer) TO authenticated;
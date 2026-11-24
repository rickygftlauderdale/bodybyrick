CREATE TABLE public.food_ai_scan_usage (
  user_id uuid NOT NULL,
  usage_date date NOT NULL,
  count integer NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, usage_date)
);
GRANT ALL ON public.food_ai_scan_usage TO service_role;
ALTER TABLE public.food_ai_scan_usage ENABLE ROW LEVEL SECURITY;
CREATE OR REPLACE FUNCTION public.consume_food_ai_scan()
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _uid uuid := auth.uid(); _day date := (now() AT TIME ZONE 'America/New_York')::date; _n integer;
BEGIN
  IF _uid IS NULL OR NOT public.diary_can_read(_uid) THEN RETURN false; END IF;
  INSERT INTO public.food_ai_scan_usage(user_id, usage_date, count) VALUES (_uid, _day, 1)
  ON CONFLICT (user_id, usage_date) DO UPDATE SET count = food_ai_scan_usage.count + 1
  WHERE food_ai_scan_usage.count < 30
  RETURNING count INTO _n;
  RETURN _n IS NOT NULL;
END $$;
REVOKE ALL ON FUNCTION public.consume_food_ai_scan() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.consume_food_ai_scan() TO authenticated;
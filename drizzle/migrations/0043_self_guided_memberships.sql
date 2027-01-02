CREATE FUNCTION public.current_membership_price() RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT s.price_id FROM public.subscriptions s WHERE s.user_id=auth.uid() AND s.environment='live' AND s.checkout_verified
 AND s.status IN ('active','trialing','past_due','canceled')
 AND (s.current_period_end>now() OR (s.current_period_end IS NULL AND s.status IN ('active','past_due')))
 AND (s.cancel_at IS NULL OR s.cancel_at>now()) AND (s.status<>'trialing' OR s.trial_end>now())
 ORDER BY s.created_at DESC,s.id DESC LIMIT 1
$$;
CREATE OR REPLACE FUNCTION public.has_coaching_access() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT public.has_role(auth.uid(),'coach') OR EXISTS (
 SELECT 1 FROM public.coach_clients l WHERE l.client_id=auth.uid()
 AND (l.status='active' OR (l.status='leaving' AND l.ends_at>now()))
 AND (l.trial_ends_at>now()
 OR EXISTS(SELECT 1 FROM public.client_billing_exceptions e WHERE e.client_id=l.client_id AND e.coach_id=l.coach_id)
 OR EXISTS(SELECT 1 FROM public.subscriptions s WHERE s.user_id=l.client_id AND s.environment='live' AND s.checkout_verified
 AND s.price_id IN ('app_workouts_monthly','app_assistant_monthly','workouts_monthly','workouts_nutrition_monthly','all_inclusive_monthly')
 AND s.status IN ('active','trialing','past_due','canceled')
 AND (s.current_period_end>now() OR (s.current_period_end IS NULL AND s.status IN ('active','past_due')))
 AND (s.cancel_at IS NULL OR s.cancel_at>now()) AND (s.status<>'trialing' OR s.trial_end>now()))))
$$;
CREATE FUNCTION public.has_ai_coach_access() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT public.has_coaching_access() AND (public.has_role(auth.uid(),'coach') OR COALESCE(public.current_membership_price(),'') <> 'app_workouts_monthly')
$$;
CREATE FUNCTION public.has_personal_coaching_access() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT public.has_coaching_access() AND (public.has_role(auth.uid(),'coach') OR COALESCE(public.current_membership_price(),'') NOT IN ('app_workouts_monthly','app_assistant_monthly'))
$$;
REVOKE ALL ON FUNCTION public.current_membership_price(),public.has_ai_coach_access(),public.has_personal_coaching_access() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.current_membership_price(),public.has_ai_coach_access(),public.has_personal_coaching_access() TO authenticated,service_role;
DO $$ DECLARE f record; BEGIN
 FOR f IN SELECT oid FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname IN ('consume_coach_message','consume_coach_voice_note','consume_coach_speech','consume_coach_live_seconds') LOOP
 EXECUTE replace(pg_get_functiondef(f.oid),'public.has_coaching_access()','public.has_ai_coach_access()');
 END LOOP;
END $$;
CREATE POLICY checkins_personal_coaching_insert ON public.checkins AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK(public.has_personal_coaching_access());
CREATE POLICY checkins_personal_coaching_update ON public.checkins AS RESTRICTIVE FOR UPDATE TO authenticated USING(public.has_personal_coaching_access()) WITH CHECK(public.has_personal_coaching_access());
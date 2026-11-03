ALTER TABLE public.subscriptions ADD COLUMN checkout_verified boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN public.subscriptions.checkout_verified IS 'Only the verified Stripe checkout completion webhook sets this; opening checkout never grants coaching access.';
CREATE TABLE public.client_billing_exceptions (
 client_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
 coach_id uuid NOT NULL REFERENCES public.profiles(id),
 created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT,INSERT,DELETE ON public.client_billing_exceptions TO authenticated;
GRANT ALL ON public.client_billing_exceptions TO service_role;
ALTER TABLE public.client_billing_exceptions ENABLE ROW LEVEL SECURITY;
CREATE POLICY exception_read ON public.client_billing_exceptions FOR SELECT TO authenticated USING (client_id=auth.uid() OR (coach_id=auth.uid() AND public.has_role(auth.uid(),'coach')));
CREATE POLICY exception_coach_insert ON public.client_billing_exceptions FOR INSERT TO authenticated WITH CHECK (coach_id=auth.uid() AND public.has_role(auth.uid(),'coach') AND EXISTS(SELECT 1 FROM public.coach_clients l WHERE l.client_id=client_billing_exceptions.client_id AND l.coach_id=auth.uid() AND l.status='active'));
CREATE POLICY exception_coach_delete ON public.client_billing_exceptions FOR DELETE TO authenticated USING (coach_id=auth.uid() AND public.has_role(auth.uid(),'coach'));
CREATE OR REPLACE FUNCTION public.has_coaching_access() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT public.has_role(auth.uid(),'coach') OR EXISTS (
 SELECT 1 FROM public.coach_clients l WHERE l.client_id=auth.uid()
 AND (l.status='active' OR (l.status='leaving' AND l.ends_at>now()))
 AND (EXISTS(SELECT 1 FROM public.client_billing_exceptions e WHERE e.client_id=l.client_id AND e.coach_id=l.coach_id)
 OR EXISTS(SELECT 1 FROM public.subscriptions s WHERE s.user_id=l.client_id AND s.environment='live' AND s.checkout_verified
 AND s.price_id IN ('workouts_monthly','workouts_nutrition_monthly','all_inclusive_monthly')
 AND s.status IN ('active','trialing','past_due','canceled')
 AND (s.current_period_end>now() OR (s.current_period_end IS NULL AND s.status IN ('active','past_due')))
 AND (s.cancel_at IS NULL OR s.cancel_at>now())
 AND (s.status<>'trialing' OR s.trial_end>now()))))
$$;
REVOKE ALL ON FUNCTION public.has_coaching_access() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.has_coaching_access() TO authenticated,service_role;
DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['assignments','workout_sessions','session_sets','client_workouts','client_blocks','client_exercises','client_sets','workout_templates','template_exercises','exercises','exercise_alternates','checkins'] LOOP
 EXECUTE format('CREATE POLICY billing_access_required ON public.%I AS RESTRICTIVE FOR ALL TO authenticated USING (public.has_coaching_access()) WITH CHECK (public.has_coaching_access())',t);
 END LOOP;
END $$;
CREATE POLICY billing_access_required ON storage.objects AS RESTRICTIVE FOR ALL TO authenticated USING (bucket_id NOT IN ('exercise-videos','checkin-photos') OR public.has_coaching_access()) WITH CHECK (bucket_id NOT IN ('exercise-videos','checkin-photos') OR public.has_coaching_access());
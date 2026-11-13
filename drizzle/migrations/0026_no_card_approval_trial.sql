ALTER TABLE public.coach_clients ADD COLUMN trial_ends_at timestamptz;
ALTER TABLE public.coach_clients ADD COLUMN signup_mode text CHECK (signup_mode IN ('trial','pay_now'));
COMMENT ON COLUMN public.coach_clients.trial_ends_at IS 'Server-owned no-card trial deadline; set once on eligible pending approval, never backfilled.';
COMMENT ON COLUMN public.coach_clients.signup_mode IS 'Server-recorded share-link choice; NULL on legacy links means default trial for pending approval only.';
CREATE FUNCTION public.guard_coach_client_trial() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
BEGIN
 IF current_user NOT IN ('service_role','postgres','supabase_admin') THEN
  IF TG_OP='INSERT' THEN
   IF NEW.trial_ends_at IS NOT NULL OR NEW.signup_mode IS NOT NULL THEN RAISE EXCEPTION 'Trial fields are server-owned'; END IF;
  ELSIF NEW.trial_ends_at IS DISTINCT FROM OLD.trial_ends_at OR NEW.signup_mode IS DISTINCT FROM OLD.signup_mode THEN
   RAISE EXCEPTION 'Trial fields are server-owned';
  END IF;
  IF TG_OP='UPDATE' AND OLD.status='pending' AND NEW.status='active' THEN RAISE EXCEPTION 'Approval requires the server'; END IF;
 ELSE
  IF TG_OP='UPDATE' AND OLD.status='pending' AND NEW.status='active' AND OLD.trial_ends_at IS NULL AND COALESCE(OLD.signup_mode,'trial')='trial'
   AND NOT EXISTS(SELECT 1 FROM public.subscriptions WHERE user_id=NEW.client_id) THEN
    NEW.trial_ends_at := now() + interval '14 days';
  END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER guard_coach_client_trial BEFORE INSERT OR UPDATE ON public.coach_clients FOR EACH ROW EXECUTE FUNCTION public.guard_coach_client_trial();
CREATE OR REPLACE FUNCTION public.has_coaching_access() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT public.has_role(auth.uid(),'coach') OR EXISTS (
 SELECT 1 FROM public.coach_clients l WHERE l.client_id=auth.uid()
 AND (l.status='active' OR (l.status='leaving' AND l.ends_at>now()))
 AND (l.trial_ends_at>now()
 OR EXISTS(SELECT 1 FROM public.client_billing_exceptions e WHERE e.client_id=l.client_id AND e.coach_id=l.coach_id)
 OR EXISTS(SELECT 1 FROM public.subscriptions s WHERE s.user_id=l.client_id AND s.environment='live' AND s.checkout_verified
 AND s.price_id IN ('workouts_monthly','workouts_nutrition_monthly','all_inclusive_monthly')
 AND s.status IN ('active','trialing','past_due','canceled')
 AND (s.current_period_end>now() OR (s.current_period_end IS NULL AND s.status IN ('active','past_due')))
 AND (s.cancel_at IS NULL OR s.cancel_at>now())
 AND (s.status<>'trialing' OR s.trial_end>now()))))
$$;
REVOKE ALL ON FUNCTION public.has_coaching_access() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.has_coaching_access() TO authenticated,service_role;
CREATE OR REPLACE FUNCTION public.guard_coach_client_trial() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
BEGIN
 IF current_user NOT IN ('service_role','postgres','supabase_admin') THEN
  IF TG_OP='INSERT' THEN
   IF NEW.trial_ends_at IS NOT NULL OR NEW.signup_mode IS NOT NULL THEN RAISE EXCEPTION 'Trial fields are server-owned'; END IF;
  ELSIF NEW.trial_ends_at IS DISTINCT FROM OLD.trial_ends_at OR NEW.signup_mode IS DISTINCT FROM OLD.signup_mode THEN
   RAISE EXCEPTION 'Trial fields are server-owned';
  END IF;
  IF TG_OP='UPDATE' AND OLD.status='pending' AND NEW.status='active' THEN RAISE EXCEPTION 'Approval requires the server'; END IF;
 ELSE
  IF TG_OP='INSERT' THEN
   IF NOT (NEW.status='active' AND NEW.signup_mode='trial'
    AND NEW.trial_ends_at>now() AND NEW.trial_ends_at<=now()+interval '14 days 1 minute'
    AND NOT EXISTS(SELECT 1 FROM public.subscriptions WHERE user_id=NEW.client_id)
    AND NOT EXISTS(SELECT 1 FROM public.coach_clients WHERE client_id=NEW.client_id AND trial_ends_at IS NOT NULL))
    OR NEW.signup_mode IS NULL OR NEW.trial_ends_at IS NULL THEN
     NEW.trial_ends_at := NULL;
   END IF;
  ELSIF current_user='service_role' AND OLD.trial_ends_at IS NOT NULL AND NEW.trial_ends_at IS DISTINCT FROM OLD.trial_ends_at THEN
   RAISE EXCEPTION 'A trial deadline cannot be replaced';
  ELSIF OLD.status='pending' AND NEW.status='active' AND OLD.trial_ends_at IS NULL AND COALESCE(OLD.signup_mode,'trial')='trial'
   AND NOT EXISTS(SELECT 1 FROM public.subscriptions WHERE user_id=NEW.client_id)
   AND NOT EXISTS(SELECT 1 FROM public.coach_clients WHERE client_id=NEW.client_id AND trial_ends_at IS NOT NULL) THEN
    NEW.trial_ends_at := now() + interval '14 days';
  END IF;
 END IF;
 RETURN NEW;
END $$;
COMMENT ON COLUMN public.coach_clients.trial_ends_at IS 'Server-owned one-time trial: validated active trial invite signup, or eligible legacy pending approval; never backfilled.';
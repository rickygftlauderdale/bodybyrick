ALTER TABLE public.coach_clients ADD COLUMN IF NOT EXISTS ends_at timestamptz;
ALTER TABLE public.coach_clients ADD COLUMN IF NOT EXISTS removal_subscriptions jsonb NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE public.coach_clients DROP CONSTRAINT coach_clients_status_check;
ALTER TABLE public.coach_clients ADD CONSTRAINT coach_clients_status_check CHECK (status IN ('pending','active','declined','leaving'));
COMMENT ON COLUMN public.coach_clients.ends_at IS 'Coach-requested removal deadline; access ends here even if Stripe webhook delivery is delayed.';
COMMENT ON COLUMN public.coach_clients.removal_subscriptions IS 'Stripe subscription IDs and environments scheduled by coach removal, used only for undo.';
CREATE OR REPLACE FUNCTION public.my_link_status()
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$ SELECT CASE WHEN status = 'leaving' AND (ends_at IS NULL OR ends_at <= now()) THEN 'declined' ELSE status END FROM public.coach_clients WHERE client_id = auth.uid() LIMIT 1 $$;
GRANT EXECUTE ON FUNCTION public.my_link_status() TO authenticated;
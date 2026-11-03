ALTER TABLE public.coach_clients ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'active';
ALTER TABLE public.coach_clients ADD CONSTRAINT coach_clients_status_check CHECK (status IN ('pending','active','declined'));

CREATE OR REPLACE FUNCTION public.handle_new_user()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
begin
  insert into public.profiles (id, full_name, email)
  values (new.id, coalesce(new.raw_user_meta_data->>'full_name', ''), coalesce(new.email, ''))
  on conflict (id) do nothing;
  -- Coach role is never granted on sign-up; only the owner account is a coach.
  return new;
end $function$;

CREATE OR REPLACE FUNCTION public.my_link_status()
 RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$ select status from public.coach_clients where client_id = auth.uid() limit 1 $$;
GRANT EXECUTE ON FUNCTION public.my_link_status() TO authenticated;
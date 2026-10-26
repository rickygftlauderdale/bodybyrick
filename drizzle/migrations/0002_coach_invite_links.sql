create table public.coach_invite_links (
  coach_id uuid primary key references public.profiles(id) on delete cascade,
  code text not null unique,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

grant select, insert, update, delete on public.coach_invite_links to authenticated;
grant all on public.coach_invite_links to service_role;

alter table public.coach_invite_links enable row level security;

create policy "coach reads own invite link"
  on public.coach_invite_links for select to authenticated
  using (auth.uid() = coach_id);

create policy "coach creates own invite link"
  on public.coach_invite_links for insert to authenticated
  with check (auth.uid() = coach_id);

create policy "coach updates own invite link"
  on public.coach_invite_links for update to authenticated
  using (auth.uid() = coach_id)
  with check (auth.uid() = coach_id);

create or replace function public.handle_new_user()
 returns trigger
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
begin
  insert into public.profiles (id, full_name, email)
  values (new.id, coalesce(new.raw_user_meta_data->>'full_name', ''), coalesce(new.email, ''))
  on conflict (id) do nothing;
  if new.invited_at is null and coalesce(new.raw_user_meta_data->>'client_signup', '') = '' then
    insert into public.user_roles (user_id, role) values (new.id, 'coach') on conflict do nothing;
  end if;
  return new;
end $function$;
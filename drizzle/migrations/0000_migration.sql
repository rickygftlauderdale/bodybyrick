
-- ============ ROLES & PROFILES ============
create type public.app_role as enum ('coach', 'client');

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default '',
  email text not null default '',
  created_at timestamptz not null default now()
);
grant select, update on public.profiles to authenticated;
grant all on public.profiles to service_role;
alter table public.profiles enable row level security;

create table public.user_roles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade not null,
  role app_role not null,
  unique (user_id, role)
);
grant select on public.user_roles to authenticated;
grant all on public.user_roles to service_role;
alter table public.user_roles enable row level security;
create policy "read own roles" on public.user_roles for select to authenticated using (user_id = auth.uid());

create or replace function public.has_role(_user_id uuid, _role app_role)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.user_roles where user_id = _user_id and role = _role)
$$;

-- ============ COACH <-> CLIENT ============
create table public.coach_clients (
  id uuid primary key default gen_random_uuid(),
  coach_id uuid not null,
  client_id uuid not null unique,
  checkin_interval_weeks int not null default 1 check (checkin_interval_weeks in (1, 2)),
  created_at timestamptz not null default now()
);
grant select, update on public.coach_clients to authenticated;
grant all on public.coach_clients to service_role;
alter table public.coach_clients enable row level security;

create or replace function public.is_coach_of(_client uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.coach_clients where coach_id = auth.uid() and client_id = _client)
$$;

create or replace function public.coach_of(_client uuid)
returns uuid language sql stable security definer set search_path = public as $$
  select coach_id from public.coach_clients where client_id = _client
$$;

create policy "coach or client reads link" on public.coach_clients for select to authenticated
  using (coach_id = auth.uid() or client_id = auth.uid());
create policy "coach updates link" on public.coach_clients for update to authenticated
  using (coach_id = auth.uid()) with check (coach_id = auth.uid());

create policy "read own, my clients, my coach" on public.profiles for select to authenticated
  using (id = auth.uid() or public.is_coach_of(id) or id = public.coach_of(auth.uid()));
create policy "update own profile" on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

-- New user: profile; self sign-ups (not invited) become coaches. Invited clients get their role from the invite step.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, full_name, email)
  values (new.id, coalesce(new.raw_user_meta_data->>'full_name', ''), coalesce(new.email, ''))
  on conflict (id) do nothing;
  if new.invited_at is null then
    insert into public.user_roles (user_id, role) values (new.id, 'coach') on conflict do nothing;
  end if;
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ============ TEMPLATES ============
create table public.workout_templates (
  id uuid primary key default gen_random_uuid(),
  coach_id uuid not null default auth.uid(),
  name text not null,
  description text not null default '',
  created_at timestamptz not null default now()
);
grant select, insert, update, delete on public.workout_templates to authenticated;
grant all on public.workout_templates to service_role;
alter table public.workout_templates enable row level security;

create table public.template_exercises (
  id uuid primary key default gen_random_uuid(),
  template_id uuid not null references public.workout_templates(id) on delete cascade,
  position int not null default 0,
  name text not null,
  target_sets int not null default 3 check (target_sets between 1 and 20),
  target_reps text not null default '10',
  instructions text not null default ''
);
grant select, insert, update, delete on public.template_exercises to authenticated;
grant all on public.template_exercises to service_role;
alter table public.template_exercises enable row level security;

-- ============ ASSIGNMENTS ============
create table public.assignments (
  id uuid primary key default gen_random_uuid(),
  coach_id uuid not null default auth.uid(),
  client_id uuid not null,
  template_id uuid not null references public.workout_templates(id) on delete cascade,
  scheduled_date date not null default current_date,
  note text not null default '',
  status text not null default 'assigned' check (status in ('assigned', 'submitted')),
  created_at timestamptz not null default now()
);
grant select, insert, update, delete on public.assignments to authenticated;
grant all on public.assignments to service_role;
alter table public.assignments enable row level security;
create policy "coach manages assignments" on public.assignments for all to authenticated
  using (coach_id = auth.uid()) with check (coach_id = auth.uid() and public.is_coach_of(client_id));
create policy "client reads own assignments" on public.assignments for select to authenticated
  using (client_id = auth.uid());

create or replace function public.can_view_template(_template uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.workout_templates where id = _template and coach_id = auth.uid())
      or exists (select 1 from public.assignments where template_id = _template and client_id = auth.uid())
$$;

create policy "coach manages templates" on public.workout_templates for all to authenticated
  using (coach_id = auth.uid()) with check (coach_id = auth.uid() and public.has_role(auth.uid(), 'coach'));
create policy "client reads assigned templates" on public.workout_templates for select to authenticated
  using (public.can_view_template(id));
create policy "coach manages exercises" on public.template_exercises for all to authenticated
  using (exists (select 1 from public.workout_templates t where t.id = template_id and t.coach_id = auth.uid()))
  with check (exists (select 1 from public.workout_templates t where t.id = template_id and t.coach_id = auth.uid()));
create policy "client reads assigned exercises" on public.template_exercises for select to authenticated
  using (public.can_view_template(template_id));

-- ============ SESSIONS ============
create table public.workout_sessions (
  id uuid primary key default gen_random_uuid(),
  assignment_id uuid unique references public.assignments(id) on delete set null,
  client_id uuid not null default auth.uid(),
  coach_id uuid,
  template_id uuid references public.workout_templates(id) on delete set null,
  name text not null,
  session_date date not null default current_date,
  status text not null default 'in_progress' check (status in ('in_progress', 'submitted')),
  client_comment text not null default '',
  coach_feedback text not null default '',
  feedback_at timestamptz,
  submitted_at timestamptz,
  created_at timestamptz not null default now()
);
grant select, insert, update, delete on public.workout_sessions to authenticated;
grant all on public.workout_sessions to service_role;
alter table public.workout_sessions enable row level security;
create policy "client reads own sessions" on public.workout_sessions for select to authenticated using (client_id = auth.uid());
create policy "client creates own sessions" on public.workout_sessions for insert to authenticated with check (client_id = auth.uid());
create policy "client edits open sessions" on public.workout_sessions for update to authenticated
  using (client_id = auth.uid() and status = 'in_progress') with check (client_id = auth.uid());
create policy "client deletes open sessions" on public.workout_sessions for delete to authenticated
  using (client_id = auth.uid() and status = 'in_progress');
create policy "coach reads client sessions" on public.workout_sessions for select to authenticated using (public.is_coach_of(client_id));
create policy "coach gives feedback" on public.workout_sessions for update to authenticated
  using (public.is_coach_of(client_id) and status = 'submitted') with check (public.is_coach_of(client_id));

create table public.session_sets (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.workout_sessions(id) on delete cascade,
  exercise_position int not null default 0,
  exercise_name text not null,
  set_number int not null,
  weight numeric,
  reps int,
  comment text not null default '',
  unique (session_id, exercise_position, set_number)
);
grant select, insert, update, delete on public.session_sets to authenticated;
grant all on public.session_sets to service_role;
alter table public.session_sets enable row level security;
create policy "client reads own sets" on public.session_sets for select to authenticated
  using (exists (select 1 from public.workout_sessions s where s.id = session_id and s.client_id = auth.uid()));
create policy "client writes sets on open sessions" on public.session_sets for all to authenticated
  using (exists (select 1 from public.workout_sessions s where s.id = session_id and s.client_id = auth.uid() and s.status = 'in_progress'))
  with check (exists (select 1 from public.workout_sessions s where s.id = session_id and s.client_id = auth.uid() and s.status = 'in_progress'));
create policy "coach reads client sets" on public.session_sets for select to authenticated
  using (exists (select 1 from public.workout_sessions s where s.id = session_id and public.is_coach_of(s.client_id)));

-- ============ CHECK-INS ============
create table public.checkins (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null default auth.uid(),
  coach_id uuid,
  summary text not null,
  photo_paths text[] not null default '{}',
  coach_reply text not null default '',
  replied_at timestamptz,
  created_at timestamptz not null default now()
);
grant select, insert, update on public.checkins to authenticated;
grant all on public.checkins to service_role;
alter table public.checkins enable row level security;
create policy "client reads own checkins" on public.checkins for select to authenticated using (client_id = auth.uid());
create policy "client creates checkins" on public.checkins for insert to authenticated with check (client_id = auth.uid());
create policy "coach reads checkins" on public.checkins for select to authenticated using (public.is_coach_of(client_id));
create policy "coach replies" on public.checkins for update to authenticated
  using (public.is_coach_of(client_id)) with check (public.is_coach_of(client_id));

-- ============ NOTIFICATIONS ============
create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  title text not null,
  body text not null default '',
  link text not null default '',
  read_at timestamptz,
  created_at timestamptz not null default now()
);
grant select, update on public.notifications to authenticated;
grant all on public.notifications to service_role;
alter table public.notifications enable row level security;
create policy "read own notifications" on public.notifications for select to authenticated using (user_id = auth.uid());
create policy "mark own read" on public.notifications for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- ============ GUARD TRIGGERS ============
create or replace function public.guard_session()
returns trigger language plpgsql security definer set search_path = public as $$
declare cname text;
begin
  if tg_op = 'INSERT' then
    new.coach_id := public.coach_of(new.client_id);
    return new;
  end if;
  if auth.uid() is null then return new; end if;
  if auth.uid() = old.client_id then
    -- clients cannot write coach feedback or change ownership
    new.coach_feedback := old.coach_feedback; new.feedback_at := old.feedback_at;
    new.client_id := old.client_id; new.coach_id := old.coach_id;
    if new.status = 'submitted' and old.status <> 'submitted' then
      new.submitted_at := now();
      update public.assignments set status = 'submitted' where id = new.assignment_id;
      select full_name into cname from public.profiles where id = new.client_id;
      insert into public.notifications (user_id, title, body, link)
      values (new.coach_id, coalesce(nullif(cname,''),'A client') || ' submitted a workout', new.name, '/coach/sessions/' || new.id);
    end if;
  else
    -- coach may only change feedback
    if new.coach_feedback is distinct from old.coach_feedback then new.feedback_at := now(); end if;
    new := jsonb_populate_record(old, jsonb_build_object('coach_feedback', new.coach_feedback, 'feedback_at', new.feedback_at));
    if new.coach_feedback <> '' and new.coach_feedback is distinct from old.coach_feedback then
      insert into public.notifications (user_id, title, body, link)
      values (new.client_id, 'Coach feedback on ' || new.name, left(new.coach_feedback, 140), '/client/history/' || new.id);
    end if;
  end if;
  return new;
end $$;
create trigger guard_session_ins before insert on public.workout_sessions for each row execute function public.guard_session();
create trigger guard_session_upd before update on public.workout_sessions for each row execute function public.guard_session();

create or replace function public.guard_checkin()
returns trigger language plpgsql security definer set search_path = public as $$
declare cname text;
begin
  if tg_op = 'INSERT' then
    new.coach_id := public.coach_of(new.client_id);
    new.coach_reply := ''; new.replied_at := null;
    if auth.uid() is not null then
      select full_name into cname from public.profiles where id = new.client_id;
      insert into public.notifications (user_id, title, body, link)
      values (new.coach_id, coalesce(nullif(cname,''),'A client') || ' sent a nutrition check-in', left(new.summary, 140), '/coach/clients/' || new.client_id);
    end if;
    return new;
  end if;
  if auth.uid() is null then return new; end if;
  new := jsonb_populate_record(old, jsonb_build_object('coach_reply', new.coach_reply, 'replied_at', now()));
  if new.coach_reply <> '' then
    insert into public.notifications (user_id, title, body, link)
    values (new.client_id, 'Coach replied to your check-in', left(new.coach_reply, 140), '/client/checkins');
  end if;
  return new;
end $$;
create trigger guard_checkin_ins before insert on public.checkins for each row execute function public.guard_checkin();
create trigger guard_checkin_upd before update on public.checkins for each row execute function public.guard_checkin();

-- ============ STORAGE POLICIES (bucket created separately) ============
create policy "client uploads own checkin photos" on storage.objects for insert to authenticated
  with check (bucket_id = 'checkin-photos' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "client reads own checkin photos" on storage.objects for select to authenticated
  using (bucket_id = 'checkin-photos' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "coach reads client checkin photos" on storage.objects for select to authenticated
  using (bucket_id = 'checkin-photos' and public.is_coach_of(((storage.foldername(name))[1])::uuid));

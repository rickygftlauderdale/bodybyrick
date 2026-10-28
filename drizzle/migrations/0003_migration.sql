create table public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  stripe_subscription_id text not null unique,
  stripe_customer_id text not null,
  product_id text not null,
  price_id text not null,
  status text not null default 'active',
  current_period_start timestamptz,
  current_period_end timestamptz,
  cancel_at_period_end boolean not null default false,
  cancel_at timestamptz,
  trial_end timestamptz,
  environment text not null default 'sandbox',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.subscriptions(user_id);
grant select on public.subscriptions to authenticated;
grant all on public.subscriptions to service_role;
alter table public.subscriptions enable row level security;
create policy "own or my client subs" on public.subscriptions for select to authenticated
  using (user_id = auth.uid() or public.is_coach_of(user_id));

create table public.payment_requests (
  id uuid primary key default gen_random_uuid(),
  coach_id uuid not null default auth.uid(),
  client_id uuid not null,
  sessions integer not null default 1 check (sessions between 1 and 100),
  amount_cents integer not null check (amount_cents >= 50 and amount_cents <= 10000000),
  note text not null default '',
  status text not null default 'pending',
  paid_at timestamptz,
  environment text,
  created_at timestamptz not null default now()
);
create index on public.payment_requests(client_id);
grant select, insert, delete on public.payment_requests to authenticated;
grant all on public.payment_requests to service_role;
alter table public.payment_requests enable row level security;
create policy "client reads own requests" on public.payment_requests for select to authenticated using (client_id = auth.uid());
create policy "coach reads requests" on public.payment_requests for select to authenticated using (coach_id = auth.uid());
create policy "coach creates requests" on public.payment_requests for insert to authenticated
  with check (coach_id = auth.uid() and public.is_coach_of(client_id) and status = 'pending' and paid_at is null);
create policy "coach deletes pending requests" on public.payment_requests for delete to authenticated
  using (coach_id = auth.uid() and status = 'pending');

create or replace function public.notify_payment_request() returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.notifications (user_id, title, body, link)
  values (new.client_id, 'Rick sent you a session offer', new.sessions || ' in-person session(s) · $' || to_char(new.amount_cents/100.0, 'FM999999990.00'), '/client/plans');
  return new;
end $$;
create trigger payment_request_notify after insert on public.payment_requests for each row execute function public.notify_payment_request();
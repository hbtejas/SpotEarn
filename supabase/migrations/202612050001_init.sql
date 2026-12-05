-- SpotEarn challenge schema
create extension if not exists pgcrypto;
create extension if not exists btree_gist;
create extension if not exists pg_cron;

create schema if not exists app;
grant usage on schema app to anon, authenticated, service_role;

do $$ begin
  create type public.app_role as enum ('driver','host','guard','admin','gov');
exception when duplicate_object then null; end $$;
do $$ begin
  create type public.spot_status as enum ('pending','approved','rejected');
exception when duplicate_object then null; end $$;
do $$ begin
  create type public.booking_status as enum ('hold','confirmed','checked_in','checked_out','cancelled','no_show');
exception when duplicate_object then null; end $$;
do $$ begin
  create type public.booking_type as enum ('hourly','full_day','monthly');
exception when duplicate_object then null; end $$;
do $$ begin
  create type public.payment_status as enum ('created','pending','escrow','released','refunded','failed','cancelled');
exception when duplicate_object then null; end $$;
do $$ begin
  create type public.payout_status as enum ('requested','approved','processing','paid','rejected','failed');
exception when duplicate_object then null; end $$;
do $$ begin
  create type public.dispute_status as enum ('open','resolved','rejected');
exception when duplicate_object then null; end $$;

create or replace function public.touch_updated_at() returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  name text not null default 'SpotEarn user',
  phone text not null unique,
  role public.app_role not null default 'driver',
  vehicle_number text,
  vehicle_type text,
  wallet_balance_paise bigint not null default 0 check (wallet_balance_paise >= 0),
  rating numeric(3,2) not null default 5,
  is_verified boolean not null default false,
  avatar_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger profiles_updated before update on public.profiles for each row execute function public.touch_updated_at();

create table if not exists public.spots (
  id uuid primary key default gen_random_uuid(),
  host_id uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  address text not null,
  city text not null default 'Bengaluru',
  area text not null,
  lat double precision not null,
  lng double precision not null,
  photos text[] not null default '{}',
  slot_no text,
  building_name text,
  vehicle_types text[] not null default '{bike,scooter,hatchback,sedan,suv}',
  price_per_hour_paise bigint not null check (price_per_hour_paise > 0),
  price_per_day_paise bigint,
  price_per_month_paise bigint,
  amenities text[] not null default '{}',
  is_listed boolean not null default false,
  auto_schedule jsonb,
  rating numeric(3,2) not null default 5,
  review_count integer not null default 0,
  status public.spot_status not null default 'pending',
  capacity integer not null default 1 check (capacity between 1 and 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger spots_updated before update on public.spots for each row execute function public.touch_updated_at();
create index if not exists spots_geo_idx on public.spots (lat, lng) where is_listed = true and status = 'approved';
create index if not exists spots_host_idx on public.spots(host_id);

create table if not exists public.bookings (
  id uuid primary key default gen_random_uuid(),
  spot_id uuid not null references public.spots(id) on delete restrict,
  driver_id uuid not null references public.profiles(id) on delete restrict,
  host_id uuid not null references public.profiles(id) on delete restrict,
  city text not null default 'Bengaluru' check (city='Bengaluru'),
  type public.booking_type not null default 'hourly',
  start_time timestamptz not null,
  end_time timestamptz not null,
  status public.booking_status not null default 'hold',
  base_amount_paise bigint not null,
  commission_paise bigint not null,
  gst_paise bigint not null,
  total_amount_paise bigint not null,
  host_earning_paise bigint not null,
  hold_expires_at timestamptz,
  qr_token text unique,
  gate_otp text,
  checked_in_at timestamptz,
  checked_out_at timestamptz,
  exit_verified_at timestamptz,
  exit_verified_by text,
  early_return_at timestamptz,
  refund_amount_paise bigint not null default 0,
  overstay_amount_paise bigint not null default 0,
  overstay_unpaid_paise bigint not null default 0,
  host_cancel_penalty_paise bigint not null default 0,
  host_cancel_penalty_unpaid_paise bigint not null default 0,
  cancel_reason text,
  cancelled_by text,
  idempotency_key text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint bookings_time_check check (end_time > start_time)
);
create trigger bookings_updated before update on public.bookings for each row execute function public.touch_updated_at();
create unique index if not exists bookings_idempotency_idx on public.bookings(driver_id, idempotency_key) where idempotency_key is not null;
create index if not exists bookings_spot_time_idx on public.bookings(spot_id,status,start_time,end_time);
create index if not exists bookings_driver_idx on public.bookings(driver_id,created_at desc);
create index if not exists bookings_host_idx on public.bookings(host_id,created_at desc);
create index if not exists bookings_active_hold_idx on public.bookings(hold_expires_at) where status = 'hold';

create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid references public.bookings(id) on delete set null,
  user_id uuid not null references public.profiles(id) on delete restrict,
  purpose text not null check (purpose in ('booking','wallet_topup')),
  provider text not null check (provider in ('razorpay','mock_upi','wallet')),
  razorpay_order_id text unique,
  razorpay_payment_id text,
  signature_verified boolean not null default false,
  amount_paise bigint not null check (amount_paise >= 0),
  expected_amount_paise bigint not null check (expected_amount_paise >= 0),
  refunded_amount_paise bigint not null default 0 check (refunded_amount_paise >= 0),
  status public.payment_status not null default 'created',
  idempotency_key text unique,
  utr text,
  metadata jsonb not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists payments_one_booking_idx on public.payments(booking_id) where purpose = 'booking' and status in ('escrow','released');
create index if not exists payments_user_idx on public.payments(user_id,created_at desc);
create trigger payments_updated before update on public.payments for each row execute function public.touch_updated_at();

create table if not exists public.webhook_events (
  id bigserial primary key,
  provider text not null,
  event_id text not null,
  payload_hash text not null,
  processed_at timestamptz,
  created_at timestamptz not null default now(),
  unique(provider,event_id)
);

create table if not exists public.wallet_transactions (
  id bigserial primary key,
  user_id uuid not null references public.profiles(id) on delete restrict,
  booking_id uuid references public.bookings(id) on delete set null,
  payment_id uuid references public.payments(id) on delete set null,
  payout_id uuid,
  type text not null,
  debit_paise bigint not null default 0 check (debit_paise >= 0),
  credit_paise bigint not null default 0 check (credit_paise >= 0),
  balance_after_paise bigint not null check (balance_after_paise >= 0),
  reason text,
  created_at timestamptz not null default now()
);
create index if not exists wallet_tx_user_idx on public.wallet_transactions(user_id,created_at desc);

create table if not exists public.payouts (
  id uuid primary key default gen_random_uuid(),
  host_id uuid not null references public.profiles(id) on delete restrict,
  amount_paise bigint not null check (amount_paise > 0),
  vpa text not null,
  status public.payout_status not null default 'requested',
  provider_ref text,
  utr text,
  failure_reason text,
  admin_note text,
  processed_by uuid references public.profiles(id),
  processed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger payouts_updated before update on public.payouts for each row execute function public.touch_updated_at();
create index if not exists payouts_host_idx on public.payouts(host_id,created_at desc);

create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.bookings(id) on delete cascade,
  sender_id uuid not null references public.profiles(id) on delete restrict,
  body text not null check (char_length(body) between 1 and 2000),
  created_at timestamptz not null default now()
);
create index if not exists messages_booking_idx on public.messages(booking_id,created_at);

create table if not exists public.reviews (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.bookings(id) on delete cascade,
  from_user uuid not null references public.profiles(id) on delete restrict,
  to_user uuid not null references public.profiles(id) on delete restrict,
  rating integer not null check (rating between 1 and 5),
  comment text check (char_length(comment) <= 1000),
  created_at timestamptz not null default now(),
  unique(booking_id,from_user)
);

create table if not exists public.disputes (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.bookings(id) on delete cascade,
  raised_by uuid not null references public.profiles(id) on delete restrict,
  reason text not null,
  details text,
  status public.dispute_status not null default 'open',
  refund_amount_paise bigint not null default 0,
  admin_note text,
  resolved_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  type text not null,
  title text not null,
  body text not null,
  data jsonb not null default '{}',
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists notifications_user_idx on public.notifications(user_id,created_at desc);

create table if not exists public.notification_queue (
  id bigserial primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  payload jsonb not null,
  status text not null default 'pending',
  attempts integer not null default 0,
  next_attempt_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
create index if not exists notification_queue_pending_idx on public.notification_queue(status,next_attempt_at);

create table if not exists public.favorites (
  user_id uuid not null references public.profiles(id) on delete cascade,
  spot_id uuid not null references public.spots(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key(user_id,spot_id)
);

create table if not exists public.saved_searches (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  label text not null default 'Saved search',
  filters jsonb not null default '{}',
  enabled boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.admin_logs (
  id bigserial primary key,
  actor_id uuid references public.profiles(id),
  action text not null,
  resource_type text not null,
  resource_id text,
  before jsonb,
  after jsonb,
  request_id text,
  created_at timestamptz not null default now()
);

create table if not exists public.guard_assignments (
  id uuid primary key default gen_random_uuid(),
  guard_id uuid not null references public.profiles(id) on delete cascade,
  building_name text not null,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique(guard_id,building_name)
);

create table if not exists public.rate_limits (
  key text not null,
  window_start timestamptz not null,
  count integer not null default 0,
  primary key(key,window_start)
);

create table if not exists public.login_attempts (
  id bigserial primary key,
  phone text not null,
  ip text,
  success boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists login_attempts_phone_idx on public.login_attempts(phone,created_at desc);

create table if not exists public.pilot_config (
  key text primary key,
  value jsonb not null
);
insert into public.pilot_config(key,value) values
  ('assumptions', '{"search_minutes_saved":20,"fuel_litres_per_hour":0.7,"co2_kg_per_hour":0.8,"pilot_baseline_congestion_hours":50000}'::jsonb)
on conflict (key) do nothing;

-- Public views: no phone, wallet, exact address, or slot number
create or replace view public.public_profiles as
  select id, name, rating, is_verified, role from public.profiles;
grant select on public.public_profiles to anon, authenticated;

create or replace view public.public_spots as
  select s.id, s.host_id, s.title, s.city, s.area, s.lat, s.lng, s.photos, s.building_name,
         s.vehicle_types, s.price_per_hour_paise, s.price_per_day_paise, s.price_per_month_paise,
         s.amenities, s.is_listed, s.rating, s.review_count, s.capacity,
         p.name as host_name
  from public.spots s join public.public_profiles p on p.id = s.host_id
  where s.is_listed = true and s.status = 'approved';
grant select on public.public_spots to anon, authenticated;

-- Helper functions
create or replace function app.current_role() returns text language sql stable security definer set search_path=public as $$
  select role::text from public.profiles where id = auth.uid()
$$;
create or replace function app.is_admin() returns boolean language sql stable security definer set search_path=public as $$
  select coalesce((select role = 'admin' from public.profiles where id = auth.uid()), false)
$$;
create or replace function app.is_gov() returns boolean language sql stable security definer set search_path=public as $$
  select coalesce((select role in ('gov','admin') from public.profiles where id = auth.uid()), false)
$$;
create or replace function app.is_participant(p_booking_id uuid) returns boolean language sql stable security definer set search_path=public as $$
  select exists(select 1 from public.bookings b where b.id = p_booking_id and (b.driver_id = auth.uid() or b.host_id = auth.uid() or app.is_admin()))
$$;
create or replace function app.guard_can_access(p_booking_id uuid) returns boolean language sql stable security definer set search_path=public as $$
  select exists(
    select 1 from public.bookings b
    join public.spots s on s.id = b.spot_id
    join public.guard_assignments g on g.guard_id = auth.uid() and g.active
    where b.id = p_booking_id and g.building_name = s.building_name
  )
$$;
grant execute on all functions in schema app to anon, authenticated, service_role;

alter table public.profiles enable row level security;
alter table public.spots enable row level security;
alter table public.bookings enable row level security;
alter table public.payments enable row level security;
alter table public.wallet_transactions enable row level security;
alter table public.payouts enable row level security;
alter table public.messages enable row level security;
alter table public.reviews enable row level security;
alter table public.disputes enable row level security;
alter table public.notifications enable row level security;
alter table public.notification_queue enable row level security;
alter table public.favorites enable row level security;
alter table public.saved_searches enable row level security;
alter table public.admin_logs enable row level security;
alter table public.guard_assignments enable row level security;
alter table public.rate_limits enable row level security;
alter table public.login_attempts enable row level security;
alter table public.pilot_config enable row level security;

-- Profiles
create policy profiles_select_self on public.profiles for select using (id = auth.uid() or app.is_admin());
create policy profiles_update_self on public.profiles for update using (id = auth.uid()) with check (id = auth.uid() and role in ('driver','host'));
create policy profiles_admin_all on public.profiles for all using (app.is_admin()) with check (app.is_admin());

-- Spots
create policy spots_private_read on public.spots for select using (host_id = auth.uid() or app.is_admin());
create policy spots_host_insert on public.spots for insert with check (host_id = auth.uid() and app.current_role() in ('host','admin') and status = 'pending');
create policy spots_host_update on public.spots for update using (host_id = auth.uid() or app.is_admin()) with check (host_id = auth.uid() or app.is_admin());
create policy spots_host_delete on public.spots for delete using (host_id = auth.uid() or app.is_admin());

-- Bookings: direct writes denied; RPCs are security definer
create policy bookings_read on public.bookings for select using (driver_id = auth.uid() or host_id = auth.uid() or app.is_admin() or app.guard_can_access(id));

-- Payments
create policy payments_read on public.payments for select using (user_id = auth.uid() or app.is_admin());
create policy wallet_tx_read on public.wallet_transactions for select using (user_id = auth.uid() or app.is_admin());
create policy payouts_read on public.payouts for select using (host_id = auth.uid() or app.is_admin());

-- Messages
create policy messages_read on public.messages for select using (app.is_participant(booking_id));
create policy messages_insert on public.messages for insert with check (sender_id = auth.uid() and app.is_participant(booking_id));

-- Reviews
create policy reviews_public_read on public.reviews for select using (true);
create policy reviews_insert on public.reviews for insert with check (from_user = auth.uid() and app.is_participant(booking_id));

-- Disputes
create policy disputes_read on public.disputes for select using (raised_by = auth.uid() or app.is_participant(booking_id) or app.is_admin());
create policy disputes_insert on public.disputes for insert with check (raised_by = auth.uid() and app.is_participant(booking_id));

-- User-owned
create policy notifications_own on public.notifications for select using (user_id = auth.uid() or app.is_admin());
create policy notifications_update_own on public.notifications for update using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy favorites_own on public.favorites for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy saved_searches_own on public.saved_searches for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy guard_assignments_read on public.guard_assignments for select using (guard_id = auth.uid() or app.is_admin());
create policy admin_logs_admin on public.admin_logs for select using (app.is_admin());
create policy pilot_config_read on public.pilot_config for select using (true);

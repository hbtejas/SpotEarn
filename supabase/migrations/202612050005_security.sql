-- Production privilege hardening and constrained status/role transitions
alter table public.webhook_events enable row level security;
revoke all on public.webhook_events from anon, authenticated;
revoke all on public.rate_limits from anon, authenticated;
revoke all on public.login_attempts from anon, authenticated;
revoke all on public.notification_queue from anon, authenticated;
revoke all on public.admin_logs from anon, authenticated;
revoke all on public.pilot_config from anon, authenticated;

revoke update on public.profiles from anon, authenticated;
grant select on public.profiles to authenticated;
grant update(name,vehicle_number,vehicle_type,avatar_url) on public.profiles to authenticated;
revoke update on public.spots from anon, authenticated;
grant select, insert on public.spots to authenticated;
grant update(title,address,area,lat,lng,photos,slot_no,building_name,vehicle_types,price_per_hour_paise,price_per_day_paise,price_per_month_paise,amenities,auto_schedule,gate_instructions,rules,society_permission) on public.spots to authenticated;

alter table public.spots add column if not exists rejection_reason text;
drop policy if exists spots_host_update on public.spots;
create policy spots_host_update on public.spots for update using (host_id=auth.uid() or app.is_admin()) with check (host_id=auth.uid() or app.is_admin());

drop policy if exists disputes_insert on public.disputes;
create policy disputes_insert on public.disputes for insert with check (
  raised_by=auth.uid() and status='open' and refund_amount_paise=0 and app.is_participant(booking_id)
);
drop policy if exists reviews_insert on public.reviews;
create policy reviews_insert on public.reviews for insert with check (
  from_user=auth.uid() and app.is_participant(booking_id) and exists(select 1 from public.bookings b where b.id=booking_id and b.status='checked_out')
);

create or replace function public.set_spot_listed(p_spot_id uuid,p_is_listed boolean)
returns public.spots language plpgsql security definer set search_path=public as $$
declare v_spot public.spots;
begin
  if not app.is_active_user() then raise exception 'ACCOUNT_BLOCKED'; end if;
  select * into v_spot from public.spots where id=p_spot_id for update;
  if not found or not (v_spot.host_id=auth.uid() or app.is_admin()) then raise exception 'FORBIDDEN'; end if;
  if p_is_listed and v_spot.status <> 'approved' then raise exception 'SPOT_NOT_APPROVED'; end if;
  update public.spots set is_listed=p_is_listed where id=p_spot_id returning * into v_spot;
  return v_spot;
end $$;
grant execute on function public.set_spot_listed(uuid,boolean) to authenticated;

create or replace function public.admin_review_spot(p_spot_id uuid,p_status public.spot_status,p_reason text default null)
returns public.spots language plpgsql security definer set search_path=public as $$
declare v_spot public.spots; v_before jsonb;
begin
  if not app.is_admin() then raise exception 'FORBIDDEN'; end if;
  if p_status not in ('approved','rejected') then raise exception 'BAD_STATUS'; end if;
  select * into v_spot from public.spots where id=p_spot_id for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  v_before:=to_jsonb(v_spot);
  update public.spots set status=p_status,is_listed=(p_status='approved'),rejection_reason=case when p_status='rejected' then p_reason else null end where id=p_spot_id returning * into v_spot;
  insert into public.admin_logs(actor_id,action,resource_type,resource_id,before,after)
    values(auth.uid(),'spot_'||p_status,'spot',v_spot.id::text,v_before,to_jsonb(v_spot));
  return v_spot;
end $$;
grant execute on function public.admin_review_spot(uuid,public.spot_status,text) to authenticated;

-- A host may switch role only through this function; wallet/verification/role fields are not directly writable.
create or replace function public.set_current_role(p_role public.app_role)
returns public.profiles language plpgsql security definer set search_path=public as $$
declare v_profile public.profiles;
begin
  if auth.uid() is null or not app.is_active_user() or p_role not in ('driver','host') then raise exception 'FORBIDDEN'; end if;
  update public.profiles set role=p_role where id=auth.uid() returning * into v_profile;
  return v_profile;
end $$;
grant execute on function public.set_current_role(public.app_role) to authenticated;

-- Blocked profiles are denied all participant/host/guard operations at the database layer.
create or replace function app.is_active_user() returns boolean language sql stable security definer set search_path=public as $$
  select coalesce((select blocked = false from public.profiles where id=auth.uid()), false)
$$;
create or replace function app.current_role() returns text language sql stable security definer set search_path=public as $$
  select role::text from public.profiles where id=auth.uid() and blocked=false
$$;
create or replace function app.is_admin() returns boolean language sql stable security definer set search_path=public as $$
  select coalesce((select role='admin' and blocked=false from public.profiles where id=auth.uid()), false)
$$;
create or replace function app.is_gov() returns boolean language sql stable security definer set search_path=public as $$
  select coalesce((select role in ('gov','admin') and blocked=false from public.profiles where id=auth.uid()), false)
$$;
create or replace function app.is_participant(p_booking_id uuid) returns boolean language sql stable security definer set search_path=public as $$
  select app.is_active_user() and exists(select 1 from public.bookings b where b.id=p_booking_id and (b.driver_id=auth.uid() or b.host_id=auth.uid()))
$$;
create or replace function app.guard_can_access(p_booking_id uuid) returns boolean language sql stable security definer set search_path=public as $$
  select app.is_active_user() and exists(select 1 from public.bookings b join public.spots s on s.id=b.spot_id join public.guard_assignments g on g.guard_id=auth.uid() and g.active where b.id=p_booking_id and g.building_name=s.building_name)
$$;

-- Row policies deny blocked participants; public listing views remain discoverable.
drop policy if exists spots_private_read on public.spots;
create policy spots_private_read on public.spots for select using ((app.is_active_user() and host_id=auth.uid()) or app.is_admin());
drop policy if exists spots_host_insert on public.spots;
create policy spots_host_insert on public.spots for insert with check (app.is_active_user() and host_id=auth.uid() and app.current_role() in ('host','admin') and status='pending');
drop policy if exists spots_host_update on public.spots;
create policy spots_host_update on public.spots for update using ((app.is_active_user() and host_id=auth.uid()) or app.is_admin()) with check ((app.is_active_user() and host_id=auth.uid()) or app.is_admin());
drop policy if exists bookings_read on public.bookings;
create policy bookings_read on public.bookings for select using (city='Bengaluru' and ((app.is_active_user() and (driver_id=auth.uid() or host_id=auth.uid())) or app.is_admin()));
drop policy if exists payments_read on public.payments;
create policy payments_read on public.payments for select using ((app.is_active_user() and user_id=auth.uid()) or app.is_admin());
drop policy if exists wallet_tx_read on public.wallet_transactions;
create policy wallet_tx_read on public.wallet_transactions for select using ((app.is_active_user() and user_id=auth.uid()) or app.is_admin());
drop policy if exists payouts_read on public.payouts;
create policy payouts_read on public.payouts for select using ((app.is_active_user() and host_id=auth.uid()) or app.is_admin());
drop policy if exists messages_read on public.messages;
create policy messages_read on public.messages for select using (app.is_participant(booking_id) or app.is_admin());
drop policy if exists messages_insert on public.messages;
create policy messages_insert on public.messages for insert with check (app.is_active_user() and sender_id=auth.uid() and app.is_participant(booking_id));
drop policy if exists favorites_own on public.favorites;
create policy favorites_own on public.favorites for all using (app.is_active_user() and user_id=auth.uid()) with check (app.is_active_user() and user_id=auth.uid());
drop policy if exists saved_searches_own on public.saved_searches;
create policy saved_searches_own on public.saved_searches for all using (app.is_active_user() and user_id=auth.uid()) with check (app.is_active_user() and user_id=auth.uid());
drop policy if exists notifications_own on public.notifications;
create policy notifications_own on public.notifications for select using ((app.is_active_user() and user_id=auth.uid()) or app.is_admin());
drop policy if exists notifications_update_own on public.notifications;
create policy notifications_update_own on public.notifications for update using (app.is_active_user() and user_id=auth.uid()) with check (app.is_active_user() and user_id=auth.uid());

-- Saved-search delivery is idempotent and only runs when a verified listing becomes public.
create table if not exists public.saved_search_matches (
  saved_search_id uuid not null references public.saved_searches(id) on delete cascade,
  spot_id uuid not null references public.spots(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key(saved_search_id,spot_id)
);
alter table public.saved_search_matches enable row level security;
revoke all on public.saved_search_matches from anon, authenticated;

create or replace function public.queue_saved_search_matches()
returns trigger language plpgsql security definer set search_path=public as $$
declare s public.saved_searches; v_query text; v_max_price bigint;
begin
  if new.status <> 'approved' or not new.is_listed then return new; end if;
  if tg_op='UPDATE' and old.status='approved' and old.is_listed then return new; end if;
  for s in select * from public.saved_searches where enabled=true loop
    if nullif(s.filters->>'city','') is not null and lower(s.filters->>'city') <> lower(new.city) then continue; end if;
    v_query := nullif(s.filters->>'q','');
    if v_query is not null and position(lower(v_query) in lower(concat_ws(' ',new.title,new.area,new.building_name))) = 0 then continue; end if;
    if nullif(s.filters->>'maxPrice','') is not null then
      v_max_price := round((s.filters->>'maxPrice')::numeric*100)::bigint;
      if new.price_per_hour_paise > v_max_price then continue; end if;
    end if;
    if nullif(s.filters->>'vehicleType','') is not null and not (new.vehicle_types @> array[s.filters->>'vehicleType']) then continue; end if;
    insert into public.saved_search_matches(saved_search_id,spot_id) values(s.id,new.id) on conflict do nothing;
    if found then
      insert into public.notification_queue(user_id,payload) values(s.user_id,jsonb_build_object('type','saved_search','title','New parking match','body',new.title||' in '||new.area||' is now listed.','data',jsonb_build_object('spotId',new.id,'savedSearchId',s.id)));
    end if;
  end loop;
  return new;
end $$;
create trigger saved_search_match_after_listing after insert or update of status,is_listed on public.spots for each row execute function public.queue_saved_search_matches();

create or replace view public.public_spot_reviews as
  select r.id,b.spot_id,r.from_user,p.name as reviewer_name,r.rating,r.comment,r.created_at
  from public.reviews r join public.bookings b on b.id=r.booking_id join public.public_profiles p on p.id=r.from_user
  where b.status='checked_out';
grant select on public.public_spot_reviews to anon,authenticated;

revoke execute on function public.confirm_booking_mock(uuid) from public, anon, authenticated;
grant execute on function public.confirm_booking_mock(uuid) to service_role;

-- Public photo signing is handled by the photos Edge Function; no storage object reads are granted directly.

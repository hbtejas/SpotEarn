-- Bengaluru-only service area, host listing geo validation, and challenge metrics
create or replace function app.is_bengaluru(p_lat double precision,p_lng double precision)
returns boolean language sql immutable as $$
  select p_lat between 12.70 and 13.25 and p_lng between 77.35 and 77.90
$$;

alter table public.spots alter column city set default 'Bengaluru';
create index if not exists spots_city_listed_idx on public.spots(city,is_listed,status);

drop policy if exists spots_host_insert on public.spots;
create policy spots_host_insert on public.spots for insert with check (
  app.is_active_user() and host_id=auth.uid() and app.current_role() in ('host','admin') and status='pending'
  and city='Bengaluru' and app.is_bengaluru(lat,lng)
);
drop policy if exists spots_host_update on public.spots;
create policy spots_host_update on public.spots for update using (
  (app.is_active_user() and host_id=auth.uid()) or app.is_admin()
) with check (
  ((app.is_active_user() and host_id=auth.uid()) or app.is_admin()) and city='Bengaluru' and app.is_bengaluru(lat,lng)
);

create or replace function public.set_spot_listed(p_spot_id uuid,p_is_listed boolean)
returns public.spots language plpgsql security definer set search_path=public as $$
declare v_spot public.spots;
begin
  if not app.is_active_user() then raise exception 'ACCOUNT_BLOCKED'; end if;
  select * into v_spot from public.spots where id=p_spot_id for update;
  if not found or not (v_spot.host_id=auth.uid() or app.is_admin()) then raise exception 'FORBIDDEN'; end if;
  if v_spot.city <> 'Bengaluru' or not app.is_bengaluru(v_spot.lat,v_spot.lng) then raise exception 'CITY_UNSUPPORTED'; end if;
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
  if p_status='approved' and (v_spot.city<>'Bengaluru' or not app.is_bengaluru(v_spot.lat,v_spot.lng)) then raise exception 'CITY_UNSUPPORTED'; end if;
  v_before:=to_jsonb(v_spot);
  update public.spots set status=p_status,is_listed=(p_status='approved'),rejection_reason=case when p_status='rejected' then p_reason else null end where id=p_spot_id returning * into v_spot;
  insert into public.admin_logs(actor_id,action,resource_type,resource_id,before,after) values(auth.uid(),'spot_'||p_status,'spot',v_spot.id::text,v_before,to_jsonb(v_spot));
  return v_spot;
end $$;
grant execute on function public.admin_review_spot(uuid,public.spot_status,text) to authenticated;

create or replace function public.pilot_metrics()
returns jsonb language plpgsql stable security definer set search_path=public as $$
declare v_hours numeric; v_completed integer; v_spots integer; v_live integer; v_earnings bigint; v_assumptions jsonb; v_saved numeric; v_baseline numeric;
begin
  select count(*) into v_spots from public.spots where city='Bengaluru' and status='approved';
  select count(*) into v_live from public.bookings b join public.spots s on s.id=b.spot_id where s.city='Bengaluru' and b.status in ('confirmed','checked_in') and b.start_time::date=current_date;
  select count(*),coalesce(sum(extract(epoch from (coalesce(b.checked_out_at,b.end_time)-coalesce(b.checked_in_at,b.start_time)))/3600),0),coalesce(sum(b.host_earning_paise),0)
    into v_completed,v_hours,v_earnings from public.bookings b join public.spots s on s.id=b.spot_id where s.city='Bengaluru' and b.status='checked_out';
  select value into v_assumptions from public.pilot_config where key='assumptions';
  v_saved:=v_completed*coalesce((v_assumptions->>'search_minutes_saved')::numeric,20)/60;
  v_baseline:=coalesce((v_assumptions->>'pilot_baseline_congestion_hours')::numeric,50000);
  return jsonb_build_object(
    'city','Bengaluru','total_spots',v_spots,'live_bookings',v_live,'completed_bookings',v_completed,
    'hours_parked',round(v_hours,1),'hours_saved',round(v_saved,1),'avg_search_minutes_saved',coalesce((v_assumptions->>'search_minutes_saved')::numeric,20),
    'fuel_saved_litres',round(v_saved*coalesce((v_assumptions->>'fuel_litres_per_hour')::numeric,0.7),1),
    'co2_saved_kg',round(v_saved*coalesce((v_assumptions->>'co2_kg_per_hour')::numeric,0.8),1),
    'traffic_reduction_pct',round(100*v_saved/(v_saved+v_baseline),2),'earnings_paid_paise',v_earnings,
    'bookings_by_day',(select coalesce(jsonb_agg(row_to_json(x)),'[]'::jsonb) from (select date_trunc('day',b.created_at)::date as day,count(*) as bookings from public.bookings b join public.spots s on s.id=b.spot_id where s.city='Bengaluru' and b.created_at>now()-interval '30 days' group by 1 order by 1) x),
    'occupancy_by_hour',(select coalesce(jsonb_agg(row_to_json(x)),'[]'::jsonb) from (select extract(hour from b.start_time)::int as hour,count(*) as bookings from public.bookings b join public.spots s on s.id=b.spot_id where s.city='Bengaluru' and b.status in ('confirmed','checked_in','checked_out') group by 1 order by 1) x),
    'top_hotspots',(select coalesce(jsonb_agg(row_to_json(x)),'[]'::jsonb) from (select s.area,count(b.id) as bookings from public.spots s left join public.bookings b on b.spot_id=s.id and b.status in ('confirmed','checked_in','checked_out') where s.city='Bengaluru' and s.status='approved' group by s.area order by bookings desc limit 5) x),
    'area_table',(select coalesce(jsonb_agg(row_to_json(x)),'[]'::jsonb) from (select s.area,count(distinct s.id) as spots,count(b.id) as bookings from public.spots s left join public.bookings b on b.spot_id=s.id where s.city='Bengaluru' and s.status='approved' group by s.area order by bookings desc) x),
    'generated_at',now()
  );
end $$;
grant execute on function public.pilot_metrics() to anon,authenticated;

create or replace function public.gov_metrics()
returns jsonb language plpgsql stable security definer set search_path=public as $$
begin
  if not app.is_gov() then raise exception 'FORBIDDEN'; end if;
  return public.pilot_metrics();
end $$;
grant execute on function public.gov_metrics() to authenticated;

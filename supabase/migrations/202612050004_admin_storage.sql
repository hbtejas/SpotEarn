-- Additional fields, admin/guard functions, public pilot metrics, and private storage
alter table public.profiles add column if not exists blocked boolean not null default false;
alter table public.spots add column if not exists gate_instructions text;
alter table public.spots add column if not exists rules text;
alter table public.spots add column if not exists society_permission boolean not null default false;
alter table public.bookings add column if not exists entry_photo_path text;
alter table public.bookings add column if not exists exit_photo_path text;

create or replace function public.checkin_booking(p_booking_id uuid,p_otp text,p_photo text default null,p_guard_name text default null)
returns public.bookings language plpgsql security definer set search_path=public as $$
declare v_booking public.bookings;
begin
  if not app.is_active_user() then raise exception 'ACCOUNT_BLOCKED'; end if;
  select * into v_booking from public.bookings where id=p_booking_id for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  if not (v_booking.driver_id=auth.uid() or app.guard_can_access(v_booking.id) or app.is_admin()) then raise exception 'FORBIDDEN'; end if;
  if v_booking.status <> 'confirmed' then raise exception 'BAD_STATE'; end if;
  if v_booking.gate_otp <> p_otp then raise exception 'BAD_OTP'; end if;
  update public.bookings set status='checked_in',checked_in_at=now(),entry_photo_path=p_photo where id=v_booking.id returning * into v_booking;
  insert into public.notification_queue(user_id,payload) values (v_booking.host_id,jsonb_build_object('type','checked_in','bookingId',v_booking.id,'title','Driver checked in'));
  return v_booking;
end $$;
grant execute on function public.checkin_booking(uuid,text,text,text) to authenticated;

drop function if exists public.verify_exit(uuid,text,text);
create or replace function public.verify_exit(p_booking_id uuid,p_otp text,p_guard_name text default null,p_photo text default null)
returns public.bookings language plpgsql security definer set search_path=public as $$
declare v_booking public.bookings;
begin
  if not app.is_active_user() then raise exception 'ACCOUNT_BLOCKED'; end if;
  select * into v_booking from public.bookings where id=p_booking_id for update;
  if not found or not (v_booking.driver_id=auth.uid() or app.guard_can_access(v_booking.id) or app.is_admin()) then raise exception 'FORBIDDEN'; end if;
  if v_booking.gate_otp <> p_otp then raise exception 'BAD_OTP'; end if;
  update public.bookings set exit_verified_at=coalesce(exit_verified_at,now()),exit_verified_by=coalesce(p_guard_name,exit_verified_by),exit_photo_path=coalesce(p_photo,exit_photo_path) where id=v_booking.id returning * into v_booking;
  return v_booking;
end $$;
grant execute on function public.verify_exit(uuid,text,text,text) to authenticated;

create or replace function public.admin_block_user(p_user_id uuid,p_blocked boolean)
returns public.profiles language plpgsql security definer set search_path=public as $$
declare v_profile public.profiles;
begin
  if not app.is_admin() then raise exception 'FORBIDDEN'; end if;
  update public.profiles set blocked=p_blocked where id=p_user_id returning * into v_profile;
  insert into public.admin_logs(actor_id,action,resource_type,resource_id,after)
    values (auth.uid(),case when p_blocked then 'user_block' else 'user_unblock' end,'profile',p_user_id::text,jsonb_build_object('blocked',p_blocked));
  return v_profile;
end $$;
grant execute on function public.admin_block_user(uuid,boolean) to authenticated;

create or replace function public.resolve_dispute(p_dispute_id uuid,p_status public.dispute_status,p_refund_paise bigint default 0,p_note text default null)
returns public.disputes language plpgsql security definer set search_path=public as $$
declare v_dispute public.disputes; v_booking public.bookings;
begin
  if not app.is_admin() then raise exception 'FORBIDDEN'; end if;
  select * into v_dispute from public.disputes where id=p_dispute_id for update;
  if not found or v_dispute.status <> 'open' then raise exception 'BAD_STATE'; end if;
  select * into v_booking from public.bookings where id=v_dispute.booking_id;
  if p_refund_paise > 0 then
    update public.profiles set wallet_balance_paise=wallet_balance_paise+p_refund_paise where id=v_booking.driver_id;
    insert into public.wallet_transactions(user_id,booking_id,type,debit_paise,credit_paise,balance_after_paise,reason)
      values (v_booking.driver_id,v_booking.id,'dispute_refund',0,p_refund_paise,(select wallet_balance_paise from public.profiles where id=v_booking.driver_id),'Dispute refund');
  end if;
  update public.disputes set status=p_status,refund_amount_paise=p_refund_paise,admin_note=p_note,resolved_at=now() where id=v_dispute.id returning * into v_dispute;
  update public.bookings set refund_amount_paise=refund_amount_paise+p_refund_paise where id=v_booking.id;
  insert into public.admin_logs(actor_id,action,resource_type,resource_id,after)
    values (auth.uid(),'dispute_resolve','dispute',v_dispute.id::text,to_jsonb(v_dispute));
  return v_dispute;
end $$;
grant execute on function public.resolve_dispute(uuid,public.dispute_status,bigint,text) to authenticated;

create or replace function public.pilot_metrics()
returns jsonb language plpgsql stable security definer set search_path=public as $$
declare v_hours numeric; v_completed integer; v_spots integer; v_live integer; v_earnings bigint; v_assumptions jsonb; v_saved numeric; v_baseline numeric;
begin
  select count(*) into v_spots from public.spots where status='approved';
  select count(*) into v_live from public.bookings where status in ('confirmed','checked_in') and start_time::date=current_date;
  select count(*),coalesce(sum(extract(epoch from (coalesce(checked_out_at,end_time)-coalesce(checked_in_at,start_time)))/3600),0),coalesce(sum(host_earning_paise),0)
    into v_completed,v_hours,v_earnings from public.bookings where status='checked_out';
  select value into v_assumptions from public.pilot_config where key='assumptions';
  v_saved:=v_completed*coalesce((v_assumptions->>'search_minutes_saved')::numeric,20)/60;
  v_baseline:=coalesce((v_assumptions->>'pilot_baseline_congestion_hours')::numeric,50000);
  return jsonb_build_object('total_spots',v_spots,'live_bookings',v_live,'completed_bookings',v_completed,'hours_parked',round(v_hours,1),'hours_saved',round(v_saved,1),'fuel_saved_litres',round(v_saved*0.7,1),'co2_saved_kg',round(v_saved*0.8,1),'traffic_reduction_pct',round(100*v_saved/(v_saved+v_baseline),2),'earnings_paid_paise',v_earnings,'generated_at',now());
end $$;
grant execute on function public.pilot_metrics() to anon, authenticated;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('spot-photos','spot-photos',false,2097152,array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public=false,file_size_limit=2097152,allowed_mime_types=array['image/jpeg','image/png','image/webp'];

create policy "spot_photos_insert_own" on storage.objects for insert to authenticated with check (bucket_id='spot-photos' and (storage.foldername(name))[1]=auth.uid()::text);
create policy "spot_photos_delete_own" on storage.objects for delete to authenticated using (bucket_id='spot-photos' and (storage.foldername(name))[1]=auth.uid()::text);

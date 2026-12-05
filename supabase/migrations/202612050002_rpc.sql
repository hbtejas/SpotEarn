-- Booking, wallet, payout, private-detail, and government metrics RPCs
create or replace function public.create_booking_hold(
  p_spot_id uuid,
  p_start timestamptz,
  p_end timestamptz,
  p_type public.booking_type default 'hourly',
  p_vehicle text default null,
  p_idempotency text default null
) returns public.bookings language plpgsql security definer set search_path=public as $$
declare
  v_spot public.spots;
  v_booking public.bookings;
  v_base bigint;
  v_hours numeric;
  v_count integer;
  v_day integer;
  v_start_local time;
  v_end_local time;
  v_win_start time;
  v_win_end time;
begin
  if auth.uid() is null then raise exception 'AUTH_REQUIRED'; end if;
  if not app.is_active_user() then raise exception 'ACCOUNT_BLOCKED'; end if;
  if not public.consume_rate_limit('booking:'||auth.uid()::text,10,3600) then raise exception 'BOOKING_RATE_LIMIT'; end if;
  if p_type='full_day' then
    p_start:=(((p_start at time zone 'Asia/Kolkata')::date+time '10:00') at time zone 'Asia/Kolkata');
    p_end:=(((p_start at time zone 'Asia/Kolkata')::date+time '18:00') at time zone 'Asia/Kolkata');
  elsif p_type='monthly' then
    p_start:=(((p_start at time zone 'Asia/Kolkata')::date+time '10:00') at time zone 'Asia/Kolkata');
    p_end:=p_start+interval '30 days';
  end if;
  if p_start < now() - interval '2 minutes' then raise exception 'PAST_TIME'; end if;
  if p_end <= p_start then raise exception 'BAD_TIME'; end if;
  if p_end - p_start > interval '31 days' then raise exception 'TOO_LONG'; end if;
  if p_type = 'hourly' and p_end - p_start < interval '1 hour' then raise exception 'TOO_SHORT'; end if;

  if p_idempotency is not null then
    select * into v_booking from public.bookings where driver_id = auth.uid() and idempotency_key = p_idempotency;
    if found then return v_booking; end if;
  end if;

  perform pg_advisory_xact_lock(hashtext(p_spot_id::text));
  select * into v_spot from public.spots where id = p_spot_id and status = 'approved' and is_listed for update;
  if not found then raise exception 'SPOT_UNAVAILABLE'; end if;
  if v_spot.city <> 'Bengaluru' or not app.is_bengaluru(v_spot.lat,v_spot.lng) then raise exception 'CITY_UNSUPPORTED'; end if;
  if p_vehicle is not null and not (v_spot.vehicle_types @> array[p_vehicle]) then raise exception 'VEHICLE_UNSUPPORTED'; end if;

  if v_spot.auto_schedule is not null then
    v_start_local := (p_start at time zone 'Asia/Kolkata')::time;
    v_end_local := (p_end at time zone 'Asia/Kolkata')::time;
    v_win_start := (v_spot.auto_schedule->>'start')::time;
    v_win_end := (v_spot.auto_schedule->>'end')::time;
    v_day := extract(dow from (p_start at time zone 'Asia/Kolkata'))::int;
    if v_win_start > v_win_end and v_start_local < v_win_end then v_day := (v_day+6)%7; end if;
    if (v_spot.auto_schedule ? 'days') and not ((v_spot.auto_schedule->'days') @> to_jsonb(v_day)) then raise exception 'OUT_OF_SCHEDULE'; end if;
    if v_win_start <= v_win_end then
      if not (v_start_local >= v_win_start and v_end_local <= v_win_end and v_end_local>v_start_local) then raise exception 'OUT_OF_SCHEDULE'; end if;
    else
      if v_start_local >= v_win_start then
        if not (v_end_local>v_start_local or v_end_local<=v_win_end) then raise exception 'OUT_OF_SCHEDULE'; end if;
      elsif v_start_local < v_win_end then
        if not (v_end_local<=v_win_end and v_end_local>v_start_local) then raise exception 'OUT_OF_SCHEDULE'; end if;
      else
        raise exception 'OUT_OF_SCHEDULE';
      end if;
    end if;
  end if;

  if p_type = 'monthly' then
    v_base := coalesce(v_spot.price_per_month_paise, 0);
  elsif p_type = 'full_day' then
    v_base := coalesce(v_spot.price_per_day_paise, 0);
  else
    v_hours := ceil(extract(epoch from (p_end - p_start)) / 3600.0);
    v_base := greatest(v_spot.price_per_hour_paise, round(v_hours * v_spot.price_per_hour_paise)::bigint);
  end if;
  if v_base <= 0 then raise exception 'PRICE_UNAVAILABLE'; end if;

  select count(*) into v_count
  from public.bookings
  where spot_id = p_spot_id
    and status in ('hold','confirmed','checked_in')
    and (status <> 'hold' or hold_expires_at > now())
    and start_time < p_end and end_time > p_start;
  if v_count >= v_spot.capacity then raise exception 'JUST_BOOKED'; end if;

  insert into public.bookings(
    spot_id, driver_id, host_id, city, type, start_time, end_time, status,
    base_amount_paise, commission_paise, gst_paise, total_amount_paise, host_earning_paise,
    hold_expires_at, idempotency_key
  ) values (
    v_spot.id, auth.uid(), v_spot.host_id, 'Bengaluru', p_type, p_start, p_end, 'hold',
    v_base, round(v_base * 0.12)::bigint,
    round(round(v_base * 0.12) * 0.18)::bigint,
    v_base + round(v_base * 0.12)::bigint + round(round(v_base * 0.12) * 0.18)::bigint,
    v_base, now() + interval '5 minutes', p_idempotency
  ) returning * into v_booking;

  insert into public.notification_queue(user_id,payload)
  values (v_spot.host_id, jsonb_build_object('type','hold_created','bookingId',v_booking.id,'title','A driver is booking your spot'));
  return v_booking;
end $$;
grant execute on function public.create_booking_hold(uuid,timestamptz,timestamptz,public.booking_type,text,text) to authenticated;

create or replace function public.confirm_booking_wallet(p_booking_id uuid)
returns public.bookings language plpgsql security definer set search_path=public as $$
declare v_booking public.bookings; v_profile public.profiles; v_otp text; v_payment_id uuid;
begin
  if not app.is_active_user() then raise exception 'ACCOUNT_BLOCKED'; end if;
  select * into v_booking from public.bookings where id = p_booking_id for update;
  if not found or v_booking.driver_id <> auth.uid() then raise exception 'FORBIDDEN'; end if;
  if v_booking.status <> 'hold' or v_booking.hold_expires_at < now() then raise exception 'HOLD_EXPIRED'; end if;
  select * into v_profile from public.profiles where id = auth.uid() for update;
  if v_profile.wallet_balance_paise < v_booking.total_amount_paise then raise exception 'INSUFFICIENT_FUNDS'; end if;
  update public.profiles set wallet_balance_paise = wallet_balance_paise - v_booking.total_amount_paise where id = auth.uid();
  insert into public.payments(booking_id,user_id,purpose,provider,amount_paise,expected_amount_paise,status,signature_verified)
    values (v_booking.id,auth.uid(),'booking','wallet',v_booking.total_amount_paise,v_booking.total_amount_paise,'escrow',true)
    returning id into v_payment_id;
  insert into public.wallet_transactions(user_id,booking_id,payment_id,type,debit_paise,credit_paise,balance_after_paise,reason)
    values (auth.uid(),v_booking.id,v_payment_id,'booking_escrow',v_booking.total_amount_paise,0,v_profile.wallet_balance_paise - v_booking.total_amount_paise,'Wallet booking payment');
  perform public.post_ledger('booking-confirm:'||v_booking.id::text,jsonb_build_array(
    jsonb_build_object('account','user_wallet','debit_paise',v_booking.total_amount_paise,'credit_paise',0,'booking_id',v_booking.id,'payment_id',v_payment_id),
    jsonb_build_object('account','host_payable','debit_paise',0,'credit_paise',v_booking.host_earning_paise,'booking_id',v_booking.id,'payment_id',v_payment_id),
    jsonb_build_object('account','platform_revenue','debit_paise',0,'credit_paise',v_booking.commission_paise,'booking_id',v_booking.id,'payment_id',v_payment_id),
    jsonb_build_object('account','gst_payable','debit_paise',0,'credit_paise',v_booking.gst_paise,'booking_id',v_booking.id,'payment_id',v_payment_id)
  ),jsonb_build_object('event','booking_confirmed','method','wallet'));
  v_otp := lpad((floor(random() * 9000) + 1000)::int::text, 4, '0');
  update public.bookings set status='confirmed', qr_token=gen_random_uuid()::text, gate_otp=v_otp
    where id=v_booking.id returning * into v_booking;
  insert into public.notification_queue(user_id,payload)
    values (v_booking.host_id,jsonb_build_object('type','booking_confirmed','bookingId',v_booking.id,'title','Your spot was booked','body','A driver paid for parking.'));
  return v_booking;
end $$;
grant execute on function public.confirm_booking_wallet(uuid) to authenticated;

create or replace function public.confirm_booking_mock(p_booking_id uuid)
returns public.bookings language plpgsql security definer set search_path=public as $$
declare v_booking public.bookings; v_otp text; v_payment_id uuid;
begin
  select * into v_booking from public.bookings where id=p_booking_id for update;
  if not found or v_booking.driver_id <> auth.uid() then raise exception 'FORBIDDEN'; end if;
  if v_booking.status <> 'hold' or v_booking.hold_expires_at < now() then raise exception 'HOLD_EXPIRED'; end if;
  insert into public.payments(booking_id,user_id,purpose,provider,amount_paise,expected_amount_paise,status,signature_verified,metadata)
    values (v_booking.id,auth.uid(),'booking','mock_upi',v_booking.total_amount_paise,v_booking.total_amount_paise,'escrow',true,'{"demo":true}'::jsonb)
    returning id into v_payment_id;
  perform public.post_ledger('booking-confirm:'||v_booking.id::text,jsonb_build_array(
    jsonb_build_object('account','payment_clearing','debit_paise',v_booking.total_amount_paise,'credit_paise',0,'booking_id',v_booking.id,'payment_id',v_payment_id),
    jsonb_build_object('account','host_payable','debit_paise',0,'credit_paise',v_booking.host_earning_paise,'booking_id',v_booking.id,'payment_id',v_payment_id),
    jsonb_build_object('account','platform_revenue','debit_paise',0,'credit_paise',v_booking.commission_paise,'booking_id',v_booking.id,'payment_id',v_payment_id),
    jsonb_build_object('account','gst_payable','debit_paise',0,'credit_paise',v_booking.gst_paise,'booking_id',v_booking.id,'payment_id',v_payment_id)
  ),jsonb_build_object('event','booking_confirmed','method','mock_upi'));
  v_otp := lpad((floor(random() * 9000) + 1000)::int::text, 4, '0');
  update public.bookings set status='confirmed',qr_token=gen_random_uuid()::text,gate_otp=v_otp
    where id=v_booking.id returning * into v_booking;
  insert into public.notification_queue(user_id,payload) values (v_booking.host_id,jsonb_build_object('type','booking_confirmed','bookingId',v_booking.id,'title','Your spot was booked'));
  return v_booking;
end $$;
grant execute on function public.confirm_booking_mock(uuid) to authenticated;

create or replace function public.confirm_booking_paid(p_booking_id uuid,p_payment_id uuid)
returns public.bookings language plpgsql security definer set search_path=public as $$
declare v_booking public.bookings; v_payment public.payments; v_otp text;
begin
  select * into v_booking from public.bookings where id=p_booking_id for update;
  select * into v_payment from public.payments where id=p_payment_id and booking_id=p_booking_id for update;
  if not found or not v_payment.signature_verified or v_payment.expected_amount_paise <> v_booking.total_amount_paise then raise exception 'AMOUNT_MISMATCH'; end if;
  if v_booking.status <> 'hold' then return v_booking; end if;
  v_otp := lpad((floor(random() * 9000) + 1000)::int::text,4,'0');
  perform public.post_ledger('booking-confirm:'||v_booking.id::text,jsonb_build_array(
    jsonb_build_object('account','payment_clearing','debit_paise',v_booking.total_amount_paise,'credit_paise',0,'booking_id',v_booking.id,'payment_id',v_payment.id),
    jsonb_build_object('account','host_payable','debit_paise',0,'credit_paise',v_booking.host_earning_paise,'booking_id',v_booking.id,'payment_id',v_payment.id),
    jsonb_build_object('account','platform_revenue','debit_paise',0,'credit_paise',v_booking.commission_paise,'booking_id',v_booking.id,'payment_id',v_payment.id),
    jsonb_build_object('account','gst_payable','debit_paise',0,'credit_paise',v_booking.gst_paise,'booking_id',v_booking.id,'payment_id',v_payment.id)
  ),jsonb_build_object('event','booking_confirmed','method','razorpay'));
  update public.payments set status='escrow',signature_verified=true where id=v_payment.id;
  update public.bookings set status='confirmed',qr_token=gen_random_uuid()::text,gate_otp=v_otp where id=v_booking.id returning * into v_booking;
  insert into public.notification_queue(user_id,payload) values (v_booking.host_id,jsonb_build_object('type','booking_confirmed','bookingId',v_booking.id,'title','Your spot was booked'));
  return v_booking;
end $$;
revoke all on function public.confirm_booking_paid(uuid,uuid) from public;
grant execute on function public.confirm_booking_paid(uuid,uuid) to service_role;

create or replace function public.checkin_booking(p_booking_id uuid,p_otp text,p_photo text default null,p_guard_name text default null)
returns public.bookings language plpgsql security definer set search_path=public as $$
declare v_booking public.bookings;
begin
  select * into v_booking from public.bookings where id=p_booking_id for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  if not (v_booking.driver_id=auth.uid() or app.guard_can_access(v_booking.id) or app.is_admin()) then raise exception 'FORBIDDEN'; end if;
  if v_booking.status <> 'confirmed' then raise exception 'BAD_STATE'; end if;
  if v_booking.gate_otp <> p_otp then raise exception 'BAD_OTP'; end if;
  update public.bookings set status='checked_in',checked_in_at=now(),exit_verified_by=coalesce(p_guard_name,exit_verified_by) where id=v_booking.id returning * into v_booking;
  insert into public.notification_queue(user_id,payload) values (v_booking.host_id,jsonb_build_object('type','checked_in','bookingId',v_booking.id,'title','Driver checked in'));
  return v_booking;
end $$;
grant execute on function public.checkin_booking(uuid,text,text,text) to authenticated;

create or replace function public.checkout_booking(p_booking_id uuid)
returns public.bookings language plpgsql security definer set search_path=public as $$
declare v_booking public.bookings; v_fee bigint; v_charge bigint; v_balance bigint;
begin
  if not app.is_active_user() then raise exception 'ACCOUNT_BLOCKED'; end if;
  select * into v_booking from public.bookings where id=p_booking_id for update;
  if not found or not (v_booking.driver_id=auth.uid() or v_booking.host_id=auth.uid() or app.is_admin()) then raise exception 'FORBIDDEN'; end if;
  if v_booking.status not in ('confirmed','checked_in') then raise exception 'BAD_STATE'; end if;
  v_fee := greatest(0, ceil(extract(epoch from (now()-v_booking.end_time))/1800.0))::bigint * 5000;
  select wallet_balance_paise into v_balance from public.profiles where id=v_booking.driver_id for update;
  v_charge := least(v_balance,v_fee);
  if v_charge > 0 then
    update public.profiles set wallet_balance_paise=wallet_balance_paise-v_charge where id=v_booking.driver_id;
    insert into public.wallet_transactions(user_id,booking_id,type,debit_paise,credit_paise,balance_after_paise,reason)
      values (v_booking.driver_id,v_booking.id,'overstay',v_charge,0,(select wallet_balance_paise from public.profiles where id=v_booking.driver_id),'Overstay charge');
  end if;
  update public.profiles set wallet_balance_paise=wallet_balance_paise+v_booking.host_earning_paise where id=v_booking.host_id;
  insert into public.wallet_transactions(user_id,booking_id,type,debit_paise,credit_paise,balance_after_paise,reason)
    values (v_booking.host_id,v_booking.id,'host_release',0,v_booking.host_earning_paise,(select wallet_balance_paise from public.profiles where id=v_booking.host_id),'Parking earning released');
  update public.payments set status='released' where booking_id=v_booking.id and status='escrow';
  update public.bookings set status='checked_out',checked_out_at=coalesce(checked_out_at,now()),overstay_amount_paise=v_fee where id=v_booking.id returning * into v_booking;
  insert into public.notification_queue(user_id,payload) values (v_booking.host_id,jsonb_build_object('type','earning','bookingId',v_booking.id,'title','You earned','body','Parking earning has been released to your wallet.'));
  return v_booking;
end $$;
grant execute on function public.checkout_booking(uuid) to authenticated;

create or replace function public.cancel_booking(p_booking_id uuid,p_reason text default 'cancelled')
returns public.bookings language plpgsql security definer set search_path=public as $$
declare v_booking public.bookings; v_refund bigint; v_host_cancel boolean; v_payment public.payments;
begin
  if not app.is_active_user() then raise exception 'ACCOUNT_BLOCKED'; end if;
  select * into v_booking from public.bookings where id=p_booking_id for update;
  if not found or not (v_booking.driver_id=auth.uid() or v_booking.host_id=auth.uid() or app.is_admin()) then raise exception 'FORBIDDEN'; end if;
  if v_booking.status not in ('hold','confirmed') then raise exception 'BAD_STATE'; end if;
  v_host_cancel := v_booking.host_id=auth.uid() or app.is_admin();
  select * into v_payment from public.payments where booking_id=v_booking.id and status='escrow' limit 1;
  if v_payment.id is null then v_refund := 0;
  elsif v_host_cancel or v_booking.start_time - now() > interval '2 hours' then v_refund := v_booking.total_amount_paise;
  else v_refund := round(v_booking.total_amount_paise * 0.8)::bigint; end if;
  if v_refund > 0 then
    update public.profiles set wallet_balance_paise=wallet_balance_paise+v_refund where id=v_booking.driver_id;
    insert into public.wallet_transactions(user_id,booking_id,payment_id,type,debit_paise,credit_paise,balance_after_paise,reason)
      values (v_booking.driver_id,v_booking.id,v_payment.id,'refund',0,v_refund,(select wallet_balance_paise from public.profiles where id=v_booking.driver_id),'Booking refund');
    update public.payments set status='refunded' where id=v_payment.id;
  end if;
  update public.bookings set status='cancelled',refund_amount_paise=v_refund,cancel_reason=p_reason,cancelled_by=case when v_host_cancel then 'host' else 'driver' end where id=v_booking.id returning * into v_booking;
  insert into public.notification_queue(user_id,payload) values (v_booking.driver_id,jsonb_build_object('type','cancelled','bookingId',v_booking.id,'title','Booking cancelled','body','Refund of Rs '||(v_refund/100)||' processed.'));
  return v_booking;
end $$;
grant execute on function public.cancel_booking(uuid,text) to authenticated;

create or replace function public.extend_booking(p_booking_id uuid,p_minutes integer)
returns public.bookings language plpgsql security definer set search_path=public as $$
declare v_booking public.bookings; v_spot public.spots; v_extra bigint; v_commission bigint; v_gst bigint; v_balance bigint;
begin
  if not app.is_active_user() then raise exception 'ACCOUNT_BLOCKED'; end if;
  if p_minutes not in (30,60) then raise exception 'BAD_MINUTES'; end if;
  select * into v_booking from public.bookings where id=p_booking_id for update;
  if not found or v_booking.driver_id <> auth.uid() then raise exception 'FORBIDDEN'; end if;
  if v_booking.status not in ('confirmed','checked_in') then raise exception 'BAD_STATE'; end if;
  select * into v_spot from public.spots where id=v_booking.spot_id;
  v_extra := round(v_spot.price_per_hour_paise * p_minutes / 60.0)::bigint;
  v_commission := round(v_extra * 0.12)::bigint;
  v_gst := round(v_commission * 0.18)::bigint;
  select wallet_balance_paise into v_balance from public.profiles where id=auth.uid() for update;
  if v_balance < v_extra+v_commission+v_gst then raise exception 'INSUFFICIENT_FUNDS'; end if;
  update public.profiles set wallet_balance_paise=wallet_balance_paise-(v_extra+v_commission+v_gst) where id=auth.uid();
  insert into public.wallet_transactions(user_id,booking_id,type,debit_paise,credit_paise,balance_after_paise,reason)
    values (auth.uid(),v_booking.id,'extension',v_extra+v_commission+v_gst,0,v_balance-(v_extra+v_commission+v_gst),'Booking extension');
  update public.bookings set end_time=end_time+(p_minutes||' minutes')::interval,
    base_amount_paise=base_amount_paise+v_extra,
    commission_paise=commission_paise+v_commission,
    gst_paise=gst_paise+v_gst,
    total_amount_paise=total_amount_paise+v_extra+v_commission+v_gst,
    host_earning_paise=host_earning_paise+v_extra
    where id=v_booking.id returning * into v_booking;
  return v_booking;
end $$;
grant execute on function public.extend_booking(uuid,integer) to authenticated;

create or replace function public.request_payout(p_amount_paise bigint,p_vpa text)
returns public.payouts language plpgsql security definer set search_path=public as $$
declare v_profile public.profiles; v_payout public.payouts;
begin
  if not app.is_active_user() then raise exception 'ACCOUNT_BLOCKED'; end if;
  if p_amount_paise < 10000 then raise exception 'MIN_PAYOUT'; end if;
  if p_vpa !~ '^[A-Za-z0-9._-]{2,256}@[A-Za-z]{2,64}$' then raise exception 'BAD_VPA'; end if;
  select * into v_profile from public.profiles where id=auth.uid() for update;
  if v_profile.wallet_balance_paise < p_amount_paise then raise exception 'INSUFFICIENT_FUNDS'; end if;
  if exists(select 1 from public.payouts where host_id=auth.uid() and status in ('requested','approved','processing')) then raise exception 'PAYOUT_OPEN'; end if;
  update public.profiles set wallet_balance_paise=wallet_balance_paise-p_amount_paise where id=auth.uid();
  insert into public.payouts(host_id,amount_paise,vpa) values (auth.uid(),p_amount_paise,p_vpa) returning * into v_payout;
  insert into public.wallet_transactions(user_id,payout_id,type,debit_paise,credit_paise,balance_after_paise,reason)
    values (auth.uid(),v_payout.id,'payout_request',p_amount_paise,0,v_profile.wallet_balance_paise-p_amount_paise,'Payout requested');
  return v_payout;
end $$;
grant execute on function public.request_payout(bigint,text) to authenticated;

create or replace function public.admin_transition_payout(p_payout_id uuid,p_action text,p_reference text default null)
returns public.payouts language plpgsql security definer set search_path=public as $$
declare v_payout public.payouts;
begin
  if not app.is_admin() then raise exception 'FORBIDDEN'; end if;
  select * into v_payout from public.payouts where id=p_payout_id for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  if p_action='approve' and v_payout.status='requested' then
    update public.payouts set status='approved',provider_ref=coalesce(p_reference,'manual'),processed_by=auth.uid(),processed_at=now() where id=v_payout.id returning * into v_payout;
  elsif p_action='paid' and v_payout.status in ('approved','processing') then
    update public.payouts set status='paid',utr=p_reference,processed_by=auth.uid(),processed_at=now() where id=v_payout.id returning * into v_payout;
  elsif p_action in ('reject','fail') and v_payout.status in ('requested','approved','processing') then
    update public.profiles set wallet_balance_paise=wallet_balance_paise+v_payout.amount_paise where id=v_payout.host_id;
    insert into public.wallet_transactions(user_id,payout_id,type,debit_paise,credit_paise,balance_after_paise,reason)
      values (v_payout.host_id,v_payout.id,'payout_reversal',0,v_payout.amount_paise,(select wallet_balance_paise from public.profiles where id=v_payout.host_id),'Payout reversed');
    update public.payouts set status=case when p_action='reject' then 'rejected'::public.payout_status else 'failed'::public.payout_status end,
      failure_reason=p_reference,processed_by=auth.uid(),processed_at=now() where id=v_payout.id returning * into v_payout;
  else raise exception 'BAD_STATE'; end if;
  insert into public.admin_logs(actor_id,action,resource_type,resource_id,after)
    values (auth.uid(),'payout_'||p_action,'payout',v_payout.id::text,to_jsonb(v_payout));
  return v_payout;
end $$;
grant execute on function public.admin_transition_payout(uuid,text,text) to authenticated;

create or replace function public.booking_private(p_booking_id uuid)
returns jsonb language plpgsql stable security definer set search_path=public as $$
declare v_booking public.bookings; v_spot public.spots; v_host public.profiles; v_driver public.profiles;
begin
  select * into v_booking from public.bookings where id=p_booking_id;
  if not found or not (v_booking.driver_id=auth.uid() or v_booking.host_id=auth.uid() or app.guard_can_access(v_booking.id) or app.is_admin()) then raise exception 'FORBIDDEN'; end if;
  select * into v_spot from public.spots where id=v_booking.spot_id;
  select * into v_host from public.profiles where id=v_booking.host_id;
  select * into v_driver from public.profiles where id=v_booking.driver_id;
  return jsonb_build_object(
    'id',v_booking.id,'status',v_booking.status,'start_time',v_booking.start_time,'end_time',v_booking.end_time,
    'qr_token',v_booking.qr_token,'gate_otp',v_booking.gate_otp,'total_amount_paise',v_booking.total_amount_paise,
    'refund_amount_paise',v_booking.refund_amount_paise,'overstay_amount_paise',v_booking.overstay_amount_paise,
    'address',v_spot.address,'slot_no',v_spot.slot_no,'building_name',v_spot.building_name,
    'host_name',v_host.name,'host_phone',v_host.phone,'driver_name',v_driver.name,'driver_phone',v_driver.phone,
    'spot_title',v_spot.title,'lat',v_spot.lat,'lng',v_spot.lng
  );
end $$;
grant execute on function public.booking_private(uuid) to authenticated;

create or replace function public.gov_metrics()
returns jsonb language plpgsql stable security definer set search_path=public as $$
declare v_hours numeric; v_completed integer; v_spots integer; v_live integer; v_earnings bigint; v_assumptions jsonb; v_saved numeric; v_baseline numeric;
begin
  if not app.is_gov() then raise exception 'FORBIDDEN'; end if;
  select count(*) into v_spots from public.spots where status='approved';
  select count(*) into v_live from public.bookings where status in ('confirmed','checked_in') and start_time::date = current_date;
  select count(*), coalesce(sum(extract(epoch from (coalesce(checked_out_at,end_time)-coalesce(checked_in_at,start_time)))/3600),0), coalesce(sum(host_earning_paise),0)
    into v_completed,v_hours,v_earnings from public.bookings where status='checked_out';
  select value into v_assumptions from public.pilot_config where key='assumptions';
  v_saved := v_completed * coalesce((v_assumptions->>'search_minutes_saved')::numeric,20) / 60;
  v_baseline := coalesce((v_assumptions->>'pilot_baseline_congestion_hours')::numeric,50000);
  return jsonb_build_object(
    'total_spots',v_spots,'live_bookings',v_live,'completed_bookings',v_completed,
    'hours_parked',round(v_hours,1),'hours_saved',round(v_saved,1),
    'fuel_saved_litres',round(v_saved*coalesce((v_assumptions->>'fuel_litres_per_hour')::numeric,0.7),1),
    'co2_saved_kg',round(v_saved*coalesce((v_assumptions->>'co2_kg_per_hour')::numeric,0.8),1),
    'traffic_reduction_pct',round(100*v_saved/(v_saved+v_baseline),2),
    'earnings_paid_paise',v_earnings,
    'by_area',(select coalesce(jsonb_agg(row_to_json(x)),'[]'::jsonb) from (
      select s.area, count(b.id) as bookings, count(distinct s.id) as spots
      from public.spots s left join public.bookings b on b.spot_id=s.id
      where s.status='approved' group by s.area order by bookings desc limit 10
    ) x),
    'generated_at',now()
  );
end $$;
grant execute on function public.gov_metrics() to authenticated;

create or replace function public.expire_holds() returns integer language plpgsql security definer set search_path=public as $$
declare n integer;
begin
  update public.bookings set status='cancelled',cancel_reason='hold_expired',cancelled_by='system' where status='hold' and hold_expires_at < now();
  get diagnostics n = row_count; return n;
end $$;
grant execute on function public.expire_holds() to service_role;

create or replace function public.process_no_shows() returns integer language plpgsql security definer set search_path=public as $$
declare b public.bookings; n integer := 0; v_refund bigint;
begin
  for b in select * from public.bookings where status='confirmed' and checked_in_at is null and start_time + interval '30 minutes' < now() for update skip locked loop
    v_refund := round(b.total_amount_paise*0.5)::bigint;
    update public.profiles set wallet_balance_paise=wallet_balance_paise+v_refund where id=b.driver_id;
    insert into public.wallet_transactions(user_id,booking_id,type,debit_paise,credit_paise,balance_after_paise,reason)
      values (b.driver_id,b.id,'no_show_refund',0,v_refund,(select wallet_balance_paise from public.profiles where id=b.driver_id),'No-show refund');
    update public.bookings set status='no_show',refund_amount_paise=v_refund,cancelled_by='system' where id=b.id;
    update public.payments set status='refunded' where booking_id=b.id and status='escrow';
    n:=n+1;
  end loop;
  return n;
end $$;
grant execute on function public.process_no_shows() to service_role;

create or replace function public.process_overstays() returns integer language plpgsql security definer set search_path=public as $$
declare b public.bookings; n integer:=0; v_fee bigint; v_charge bigint; v_balance bigint; v_prev bigint;
begin
  for b in select * from public.bookings where status='checked_in' and end_time < now() for update skip locked loop
    v_prev := coalesce(b.overstay_amount_paise,0);
    v_fee := greatest(0,ceil(extract(epoch from (now()-b.end_time))/1800.0))::bigint*5000;
    if v_fee <= v_prev then continue; end if;
    select wallet_balance_paise into v_balance from public.profiles where id=b.driver_id for update;
    v_charge := least(v_balance, v_fee-v_prev);
    if v_charge>0 then
      update public.profiles set wallet_balance_paise=wallet_balance_paise-v_charge where id=b.driver_id;
      insert into public.wallet_transactions(user_id,booking_id,type,debit_paise,credit_paise,balance_after_paise,reason)
        values (b.driver_id,b.id,'overstay',v_charge,0,v_balance-v_charge,'Overstay charge');
    end if;
    update public.bookings set overstay_amount_paise=v_fee where id=b.id;
    n:=n+1;
  end loop;
  return n;
end $$;
grant execute on function public.process_overstays() to service_role;

create or replace function public.drain_notifications() returns integer language plpgsql security definer set search_path=public as $$
declare q public.notification_queue; n integer:=0;
begin
  for q in select * from public.notification_queue where status='pending' and next_attempt_at<=now() order by id limit 50 for update skip locked loop
    insert into public.notifications(user_id,type,title,body,data)
      values (q.user_id,coalesce(q.payload->>'type','info'),coalesce(q.payload->>'title','SpotEarn'),coalesce(q.payload->>'body',''),q.payload)
      on conflict do nothing;
    update public.notification_queue set status='sent' where id=q.id;
    n:=n+1;
  end loop;
  return n;
end $$;
grant execute on function public.drain_notifications() to service_role;

select cron.schedule('spotearn-expire-holds','* * * * *','select public.expire_holds();');
select cron.schedule('spotearn-no-shows','* * * * *','select public.process_no_shows();');
select cron.schedule('spotearn-overstay','* * * * *','select public.process_overstays();');
select cron.schedule('spotearn-notifications','* * * * *','select public.drain_notifications();');

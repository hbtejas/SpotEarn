-- Rate limiting, wallet top-up fulfillment, and auth support
create or replace function public.consume_rate_limit(p_key text,p_limit integer,p_window_seconds integer)
returns boolean language plpgsql security definer set search_path=public as $$
declare v_window timestamptz; v_count integer;
begin
  v_window := to_timestamp(floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds);
  insert into public.rate_limits(key,window_start,count) values (p_key,v_window,1)
  on conflict (key,window_start) do update set count = public.rate_limits.count + 1
  returning count into v_count;
  return v_count <= p_limit;
end $$;
revoke all on function public.consume_rate_limit(text,integer,integer) from public;
grant execute on function public.consume_rate_limit(text,integer,integer) to service_role;

create or replace function public.credit_wallet_topup(p_payment_id uuid)
returns public.payments language plpgsql security definer set search_path=public as $$
declare v_payment public.payments; v_profile public.profiles;
begin
  select * into v_payment from public.payments where id=p_payment_id for update;
  if not found or v_payment.purpose <> 'wallet_topup' then raise exception 'NOT_FOUND'; end if;
  if v_payment.status = 'released' then return v_payment; end if;
  if v_payment.amount_paise <> v_payment.expected_amount_paise then raise exception 'AMOUNT_MISMATCH'; end if;
  select * into v_profile from public.profiles where id=v_payment.user_id for update;
  update public.profiles set wallet_balance_paise=wallet_balance_paise+v_payment.amount_paise where id=v_payment.user_id;
  insert into public.wallet_transactions(user_id,payment_id,type,debit_paise,credit_paise,balance_after_paise,reason)
    values (v_payment.user_id,v_payment.id,'wallet_topup',0,v_payment.amount_paise,v_profile.wallet_balance_paise+v_payment.amount_paise,'Wallet top-up');
  update public.payments set status='released' where id=v_payment.id returning * into v_payment;
  insert into public.notification_queue(user_id,payload)
    values (v_payment.user_id,jsonb_build_object('type','wallet_topup','title','Wallet topped up','body','Rs '||(v_payment.amount_paise/100)||' added to your wallet.'));
  return v_payment;
end $$;
revoke all on function public.credit_wallet_topup(uuid) from public;
grant execute on function public.credit_wallet_topup(uuid) to service_role;

create or replace function public.set_current_role(p_role public.app_role)
returns public.profiles language plpgsql security definer set search_path=public as $$
declare v_profile public.profiles;
begin
  if p_role not in ('driver','host') then raise exception 'FORBIDDEN'; end if;
  update public.profiles set role=p_role where id=auth.uid() returning * into v_profile;
  return v_profile;
end $$;
grant execute on function public.set_current_role(public.app_role) to authenticated;

create or replace function public.guard_booking_by_qr(p_qr text)
returns jsonb language plpgsql stable security definer set search_path=public as $$
declare v_booking public.bookings; v_spot public.spots;
begin
  select * into v_booking from public.bookings where qr_token=p_qr;
  if not found then raise exception 'NOT_FOUND'; end if;
  if not (v_booking.driver_id=auth.uid() or app.guard_can_access(v_booking.id) or app.is_admin()) then raise exception 'FORBIDDEN'; end if;
  select * into v_spot from public.spots where id=v_booking.spot_id;
  return jsonb_build_object('id',v_booking.id,'status',v_booking.status,'otp_required',true,'building_name',v_spot.building_name,'title',v_spot.title,'slot_no',v_spot.slot_no);
end $$;
grant execute on function public.guard_booking_by_qr(text) to authenticated;

-- Final atomic financial RPCs, early return, no-show and overstay ledger entries
alter table public.bookings add column if not exists overstay_unpaid_paise bigint not null default 0;
alter table public.payments add column if not exists refunded_amount_paise bigint not null default 0;

create or replace function public.request_early_return(p_booking_id uuid)
returns public.bookings language plpgsql security definer set search_path=public as $$
declare v_booking public.bookings;
begin
  if not app.is_active_user() then raise exception 'ACCOUNT_BLOCKED'; end if;
  select * into v_booking from public.bookings where id=p_booking_id for update;
  if not found or v_booking.host_id<>auth.uid() then raise exception 'FORBIDDEN'; end if;
  if v_booking.status not in ('confirmed','checked_in') then raise exception 'BAD_STATE'; end if;
  update public.bookings set early_return_at=coalesce(early_return_at,now()) where id=v_booking.id returning * into v_booking;
  insert into public.notification_queue(user_id,payload) values(v_booking.driver_id,jsonb_build_object('type','early_return','title','Host returning early','body','Please vacate within 30 minutes. A partial refund is calculated at checkout.','data',jsonb_build_object('bookingId',v_booking.id)));
  return v_booking;
end $$;
grant execute on function public.request_early_return(uuid) to authenticated;

create or replace function public.request_early_return(p_booking_id uuid)
returns public.bookings language plpgsql security definer set search_path=public as $$
declare v_booking public.bookings;
begin
  if not app.is_active_user() then raise exception 'ACCOUNT_BLOCKED'; end if;
  select * into v_booking from public.bookings where id=p_booking_id for update;
  if not found or v_booking.host_id<>auth.uid() then raise exception 'FORBIDDEN'; end if;
  if v_booking.status not in ('confirmed','checked_in') then raise exception 'BAD_STATE'; end if;
  update public.bookings set early_return_at=coalesce(early_return_at,now()) where id=v_booking.id returning * into v_booking;
  insert into public.notification_queue(user_id,payload) values(v_booking.driver_id,jsonb_build_object('type','early_return','title','Host returning early','body','Please vacate within 30 minutes. A partial refund is calculated at checkout.','data',jsonb_build_object('bookingId',v_booking.id)));
  return v_booking;
end $$;
grant execute on function public.request_early_return(uuid) to authenticated;

create or replace function public.checkout_booking(p_booking_id uuid)
returns public.bookings language plpgsql security definer set search_path=public as $$
declare
  v_booking public.bookings;
  v_payment public.payments;
  v_spot public.spots;
  v_now timestamptz:=now();
  v_fee_total bigint:=0;
  v_overstay_due bigint:=0;
  v_overstay_charge bigint:=0;
  v_overstay_unpaid bigint:=0;
  v_balance bigint:=0;
  v_host_payout bigint:=0;
  v_total_refund bigint:=0;
  v_unused_base bigint:=0;
  v_ratio numeric:=0;
  v_remaining bigint:=0;
  v_host_refund bigint:=0;
  v_commission_refund bigint:=0;
  v_gst_refund bigint:=0;
  v_platform_extra bigint:=0;
  v_payment_id uuid;
begin
  if not app.is_active_user() then raise exception 'ACCOUNT_BLOCKED'; end if;
  select * into v_booking from public.bookings where id=p_booking_id for update;
  if not found or not (v_booking.driver_id=auth.uid() or v_booking.host_id=auth.uid() or app.is_admin()) then raise exception 'FORBIDDEN'; end if;
  if v_booking.status not in ('confirmed','checked_in') then raise exception 'BAD_STATE'; end if;
  if v_booking.early_return_at is not null and v_booking.driver_id=auth.uid() and v_now < v_booking.early_return_at+interval '30 minutes' then raise exception 'EARLY_RETURN_WINDOW'; end if;

  select * into v_payment from public.payments where booking_id=v_booking.id and status='escrow' for update;
  if found then v_payment_id:=v_payment.id; v_host_payout:=v_booking.host_earning_paise; end if;

  v_fee_total:=greatest(0,ceil(extract(epoch from (v_now-v_booking.end_time))/1800.0))::bigint*5000;
  v_overstay_due:=greatest(0,v_fee_total-v_booking.overstay_amount_paise);
  if v_overstay_due>0 then
    select wallet_balance_paise into v_balance from public.profiles where id=v_booking.driver_id for update;
    v_overstay_charge:=least(v_balance,v_overstay_due);
    v_overstay_unpaid:=v_overstay_due-v_overstay_charge;
    if v_overstay_charge>0 then
      update public.profiles set wallet_balance_paise=wallet_balance_paise-v_overstay_charge where id=v_booking.driver_id;
      insert into public.wallet_transactions(user_id,booking_id,type,debit_paise,credit_paise,balance_after_paise,reason)
        values(v_booking.driver_id,v_booking.id,'overstay',v_overstay_charge,0,(select wallet_balance_paise from public.profiles where id=v_booking.driver_id),'Overstay charge');
      perform public.post_ledger('overstay:'||v_booking.id::text||':'||v_fee_total::text,jsonb_build_array(
        jsonb_build_object('account','user_wallet','debit_paise',v_overstay_charge,'credit_paise',0,'booking_id',v_booking.id),
        jsonb_build_object('account','platform_revenue','debit_paise',0,'credit_paise',v_overstay_charge,'booking_id',v_booking.id)
      ),jsonb_build_object('event','overstay_charge'));
    end if;
  end if;

  if v_payment_id is not null and v_booking.early_return_at is not null and v_now<v_booking.end_time then
    v_ratio:=greatest(0,least(1,extract(epoch from (v_booking.end_time-v_now))/greatest(1,extract(epoch from (v_booking.end_time-v_booking.start_time)))));
    v_unused_base:=round(v_booking.base_amount_paise*v_ratio)::bigint;
    v_total_refund:=round(v_booking.total_amount_paise*v_ratio)::bigint;
    v_host_refund:=least(v_unused_base,v_total_refund,v_booking.host_earning_paise);
    v_remaining:=greatest(0,v_total_refund-v_host_refund);
    v_commission_refund:=least(v_booking.commission_paise,v_remaining);
    v_remaining:=greatest(0,v_remaining-v_commission_refund);
    v_gst_refund:=least(v_booking.gst_paise,v_remaining);
    v_remaining:=greatest(0,v_remaining-v_gst_refund);
    v_platform_extra:=v_remaining;
    v_host_payout:=greatest(0,v_booking.host_earning_paise-v_host_refund);
    if v_total_refund>0 then
      update public.profiles set wallet_balance_paise=wallet_balance_paise+v_total_refund where id=v_booking.driver_id;
      insert into public.wallet_transactions(user_id,booking_id,payment_id,type,debit_paise,credit_paise,balance_after_paise,reason)
        values(v_booking.driver_id,v_booking.id,v_payment_id,'early_return_refund',0,v_total_refund,(select wallet_balance_paise from public.profiles where id=v_booking.driver_id),'Host early return refund');
      perform public.post_ledger('early-refund:'||v_booking.id::text,jsonb_build_array(
        jsonb_build_object('account','host_payable','debit_paise',v_host_refund,'credit_paise',0,'booking_id',v_booking.id,'payment_id',v_payment_id),
        jsonb_build_object('account','platform_revenue','debit_paise',v_commission_refund+v_platform_extra,'credit_paise',0,'booking_id',v_booking.id,'payment_id',v_payment_id),
        jsonb_build_object('account','gst_payable','debit_paise',v_gst_refund,'credit_paise',0,'booking_id',v_booking.id,'payment_id',v_payment_id),
        jsonb_build_object('account','user_wallet','debit_paise',0,'credit_paise',v_total_refund,'booking_id',v_booking.id,'payment_id',v_payment_id)
      ),jsonb_build_object('event','host_early_return'));
      update public.payments set refunded_amount_paise=refunded_amount_paise+v_total_refund where id=v_payment_id;
    end if;
  end if;

  if v_host_payout>0 then
    update public.profiles set wallet_balance_paise=wallet_balance_paise+v_host_payout where id=v_booking.host_id;
    insert into public.wallet_transactions(user_id,booking_id,payment_id,type,debit_paise,credit_paise,balance_after_paise,reason)
      values(v_booking.host_id,v_booking.id,v_payment_id,'host_release',0,v_host_payout,(select wallet_balance_paise from public.profiles where id=v_booking.host_id),'Parking earning released');
    perform public.post_ledger('booking-release:'||v_booking.id::text,jsonb_build_array(
      jsonb_build_object('account','host_payable','debit_paise',v_host_payout,'credit_paise',0,'booking_id',v_booking.id,'payment_id',v_payment_id),
      jsonb_build_object('account','host_wallet','debit_paise',0,'credit_paise',v_host_payout,'booking_id',v_booking.id,'payment_id',v_payment_id)
    ),jsonb_build_object('event','host_release'));
    update public.payments set status='released' where id=v_payment_id;
  end if;

  update public.bookings set status='checked_out',checked_out_at=coalesce(checked_out_at,v_now),overstay_amount_paise=v_fee_total,
    overstay_unpaid_paise=overstay_unpaid_paise+v_overstay_unpaid,refund_amount_paise=refund_amount_paise+v_total_refund,
    host_earning_paise=v_host_payout
    where id=v_booking.id returning * into v_booking;
  insert into public.notification_queue(user_id,payload) values(v_booking.host_id,jsonb_build_object('type','earning','bookingId',v_booking.id,'title','You earned','body','Parking earnings were released to your wallet.'));
  if v_total_refund>0 then insert into public.notification_queue(user_id,payload) values(v_booking.driver_id,jsonb_build_object('type','refund','bookingId',v_booking.id,'title','Partial refund','body','Host early return refund credited to your wallet.')); end if;
  return v_booking;
end $$;
grant execute on function public.checkout_booking(uuid) to authenticated;

create or replace function public.cancel_booking(p_booking_id uuid,p_reason text default 'cancelled')
returns public.bookings language plpgsql security definer set search_path=public as $$
declare
  v_booking public.bookings;
  v_payment public.payments;
  v_refund bigint:=0;
  v_host_cancel boolean;
  v_host_refund bigint:=0;
  v_commission_refund bigint:=0;
  v_gst_refund bigint:=0;
  v_remaining bigint:=0;
  v_penalty bigint:=0;
  v_penalty_paid bigint:=0;
  v_host_balance bigint:=0;
begin
  if not app.is_active_user() then raise exception 'ACCOUNT_BLOCKED'; end if;
  select * into v_booking from public.bookings where id=p_booking_id for update;
  if not found or not (v_booking.driver_id=auth.uid() or v_booking.host_id=auth.uid() or app.is_admin()) then raise exception 'FORBIDDEN'; end if;
  if v_booking.status not in ('hold','confirmed') then raise exception 'BAD_STATE'; end if;
  v_host_cancel:=v_booking.host_id=auth.uid() or app.is_admin();
  select * into v_payment from public.payments where booking_id=v_booking.id and status='escrow' limit 1 for update;
  if v_payment.id is not null then
    if v_host_cancel or v_booking.start_time-now()>interval '2 hours' then v_refund:=v_booking.total_amount_paise;
    else v_refund:=round(v_booking.total_amount_paise*0.8)::bigint; end if;
  end if;
  if v_refund>0 then
    v_host_refund:=least(v_booking.host_earning_paise,v_refund);
    v_remaining:=v_refund-v_host_refund;
    v_commission_refund:=least(v_booking.commission_paise,v_remaining);
    v_remaining:=v_remaining-v_commission_refund;
    v_gst_refund:=least(v_booking.gst_paise,v_remaining);
    update public.profiles set wallet_balance_paise=wallet_balance_paise+v_refund where id=v_booking.driver_id;
    insert into public.wallet_transactions(user_id,booking_id,payment_id,type,debit_paise,credit_paise,balance_after_paise,reason)
      values(v_booking.driver_id,v_booking.id,v_payment.id,'cancellation_refund',0,v_refund,(select wallet_balance_paise from public.profiles where id=v_booking.driver_id),'Booking cancellation refund');
    update public.payments set status='refunded',refunded_amount_paise=v_refund where id=v_payment.id;
    perform public.post_ledger('booking-refund:'||v_booking.id::text,jsonb_build_array(
      jsonb_build_object('account','host_payable','debit_paise',v_host_refund,'credit_paise',0,'booking_id',v_booking.id,'payment_id',v_payment.id),
      jsonb_build_object('account','platform_revenue','debit_paise',v_commission_refund+greatest(0,v_remaining-v_gst_refund),'credit_paise',0,'booking_id',v_booking.id,'payment_id',v_payment.id),
      jsonb_build_object('account','gst_payable','debit_paise',v_gst_refund,'credit_paise',0,'booking_id',v_booking.id,'payment_id',v_payment.id),
      jsonb_build_object('account','user_wallet','debit_paise',0,'credit_paise',v_refund,'booking_id',v_booking.id,'payment_id',v_payment.id)
    ),jsonb_build_object('event','cancellation_refund'));
  end if;
  if v_host_cancel then
    v_penalty:=round(v_booking.base_amount_paise*0.1)::bigint;
    select wallet_balance_paise into v_host_balance from public.profiles where id=v_booking.host_id for update;
    v_penalty_paid:=least(v_host_balance,v_penalty);
    if v_penalty_paid>0 then
      update public.profiles set wallet_balance_paise=wallet_balance_paise-v_penalty_paid where id=v_booking.host_id;
      insert into public.wallet_transactions(user_id,booking_id,type,debit_paise,credit_paise,balance_after_paise,reason)
        values(v_booking.host_id,v_booking.id,'host_cancel_penalty',v_penalty_paid,0,v_host_balance-v_penalty_paid,'Host cancellation penalty');
      perform public.post_ledger('host-cancel-penalty:'||v_booking.id::text,jsonb_build_array(
        jsonb_build_object('account','host_wallet','debit_paise',v_penalty_paid,'credit_paise',0,'booking_id',v_booking.id),
        jsonb_build_object('account','platform_revenue','debit_paise',0,'credit_paise',v_penalty_paid,'booking_id',v_booking.id)
      ),jsonb_build_object('event','host_cancel_penalty'));
    end if;
  end if;
  update public.bookings set status='cancelled',refund_amount_paise=v_refund,cancel_reason=p_reason,cancelled_by=case when v_host_cancel then 'host' else 'driver' end,
    host_cancel_penalty_paise=v_penalty,host_cancel_penalty_unpaid_paise=greatest(0,v_penalty-v_penalty_paid)
    where id=v_booking.id returning * into v_booking;
  if v_booking.status='cancelled' then update public.spots set is_listed=true where id=v_booking.spot_id and status='approved'; end if;
  insert into public.notification_queue(user_id,payload) values(v_booking.driver_id,jsonb_build_object('type','cancelled','bookingId',v_booking.id,'title','Booking cancelled','body','Cancellation processed.'));
  return v_booking;
end $$;
grant execute on function public.cancel_booking(uuid,text) to authenticated;

create or replace function public.extend_booking(p_booking_id uuid,p_minutes integer)
returns public.bookings language plpgsql security definer set search_path=public as $$
declare v_booking public.bookings; v_spot public.spots; v_extra bigint; v_commission bigint; v_gst bigint; v_balance bigint; v_total bigint;
begin
  if not app.is_active_user() then raise exception 'ACCOUNT_BLOCKED'; end if;
  if p_minutes not in (30,60) then raise exception 'BAD_MINUTES'; end if;
  select * into v_booking from public.bookings where id=p_booking_id for update;
  if not found or v_booking.driver_id<>auth.uid() then raise exception 'FORBIDDEN'; end if;
  if v_booking.status not in ('confirmed','checked_in') then raise exception 'BAD_STATE'; end if;
  select * into v_spot from public.spots where id=v_booking.spot_id;
  v_extra:=round(v_spot.price_per_hour_paise*p_minutes/60.0)::bigint;
  v_commission:=round(v_extra*0.12)::bigint;
  v_gst:=round(v_commission*0.18)::bigint;
  v_total:=v_extra+v_commission+v_gst;
  select wallet_balance_paise into v_balance from public.profiles where id=auth.uid() for update;
  if v_balance<v_total then raise exception 'INSUFFICIENT_FUNDS'; end if;
  update public.profiles set wallet_balance_paise=wallet_balance_paise-v_total where id=auth.uid();
  insert into public.wallet_transactions(user_id,booking_id,type,debit_paise,credit_paise,balance_after_paise,reason)
    values(auth.uid(),v_booking.id,'extension',v_total,0,v_balance-v_total,'Booking extension');
  perform public.post_ledger('booking-extension:'||v_booking.id::text||':'||extract(epoch from (v_booking.end_time+(p_minutes||' minutes')::interval))::bigint::text,jsonb_build_array(
    jsonb_build_object('account','user_wallet','debit_paise',v_total,'credit_paise',0,'booking_id',v_booking.id),
    jsonb_build_object('account','host_payable','debit_paise',0,'credit_paise',v_extra,'booking_id',v_booking.id),
    jsonb_build_object('account','platform_revenue','debit_paise',0,'credit_paise',v_commission,'booking_id',v_booking.id),
    jsonb_build_object('account','gst_payable','debit_paise',0,'credit_paise',v_gst,'booking_id',v_booking.id)
  ),jsonb_build_object('event','booking_extension'));
  update public.bookings set end_time=end_time+(p_minutes||' minutes')::interval,base_amount_paise=base_amount_paise+v_extra,
    commission_paise=commission_paise+v_commission,gst_paise=gst_paise+v_gst,total_amount_paise=total_amount_paise+v_total,host_earning_paise=host_earning_paise+v_extra
    where id=v_booking.id returning * into v_booking;
  return v_booking;
end $$;
grant execute on function public.extend_booking(uuid,integer) to authenticated;

create or replace function public.request_payout(p_amount_paise bigint,p_vpa text)
returns public.payouts language plpgsql security definer set search_path=public as $$
declare v_profile public.profiles; v_payout public.payouts;
begin
  if not app.is_active_user() then raise exception 'ACCOUNT_BLOCKED'; end if;
  if p_amount_paise<10000 then raise exception 'MIN_PAYOUT'; end if;
  if p_vpa !~ '^[A-Za-z0-9._-]{2,256}@[A-Za-z]{2,64}$' then raise exception 'BAD_VPA'; end if;
  select * into v_profile from public.profiles where id=auth.uid() for update;
  if v_profile.wallet_balance_paise<p_amount_paise then raise exception 'INSUFFICIENT_FUNDS'; end if;
  if exists(select 1 from public.payouts where host_id=auth.uid() and status in ('requested','approved','processing')) then raise exception 'PAYOUT_OPEN'; end if;
  update public.profiles set wallet_balance_paise=wallet_balance_paise-p_amount_paise where id=auth.uid();
  insert into public.payouts(host_id,amount_paise,vpa) values(auth.uid(),p_amount_paise,p_vpa) returning * into v_payout;
  insert into public.wallet_transactions(user_id,payout_id,type,debit_paise,credit_paise,balance_after_paise,reason)
    values(auth.uid(),v_payout.id,'payout_request',p_amount_paise,0,v_profile.wallet_balance_paise-p_amount_paise,'Payout requested');
  perform public.post_ledger('payout:'||v_payout.id::text,jsonb_build_array(
    jsonb_build_object('account','host_wallet','debit_paise',p_amount_paise,'credit_paise',0,'payout_id',v_payout.id),
    jsonb_build_object('account','payout_clearing','debit_paise',0,'credit_paise',p_amount_paise,'payout_id',v_payout.id)
  ),jsonb_build_object('event','payout_requested'));
  return v_payout;
end $$;
grant execute on function public.request_payout(bigint,text) to authenticated;

create or replace function public.admin_transition_payout(p_payout_id uuid,p_action text,p_reference text default null)
returns public.payouts language plpgsql security definer set search_path=public as $$
declare v_payout public.payouts; v_balance bigint;
begin
  if not app.is_admin() then raise exception 'FORBIDDEN'; end if;
  select * into v_payout from public.payouts where id=p_payout_id for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  if p_action='approve' and v_payout.status='requested' then
    update public.payouts set status='approved',provider_ref=coalesce(p_reference,'manual'),processed_by=auth.uid(),processed_at=now() where id=v_payout.id returning * into v_payout;
  elsif p_action='paid' and v_payout.status in ('approved','processing') then
    update public.payouts set status='paid',utr=p_reference,processed_by=auth.uid(),processed_at=now() where id=v_payout.id returning * into v_payout;
    perform public.post_ledger('payout-settlement:'||v_payout.id::text,jsonb_build_array(
      jsonb_build_object('account','payout_clearing','debit_paise',v_payout.amount_paise,'credit_paise',0,'payout_id',v_payout.id),
      jsonb_build_object('account','payout_bank','debit_paise',0,'credit_paise',v_payout.amount_paise,'payout_id',v_payout.id)
    ),jsonb_build_object('event','payout_paid'));
  elsif p_action in ('reject','fail') and v_payout.status in ('requested','approved','processing') then
    select wallet_balance_paise into v_balance from public.profiles where id=v_payout.host_id for update;
    update public.profiles set wallet_balance_paise=wallet_balance_paise+v_payout.amount_paise where id=v_payout.host_id;
    insert into public.wallet_transactions(user_id,payout_id,type,debit_paise,credit_paise,balance_after_paise,reason)
      values(v_payout.host_id,v_payout.id,'payout_reversal',0,v_payout.amount_paise,v_balance+v_payout.amount_paise,'Payout reversed');
    update public.payouts set status=case when p_action='reject' then 'rejected'::public.payout_status else 'failed'::public.payout_status end,failure_reason=p_reference,processed_by=auth.uid(),processed_at=now() where id=v_payout.id returning * into v_payout;
    perform public.post_ledger('payout-reversal:'||v_payout.id::text,jsonb_build_array(
      jsonb_build_object('account','payout_clearing','debit_paise',v_payout.amount_paise,'credit_paise',0,'payout_id',v_payout.id),
      jsonb_build_object('account','host_wallet','debit_paise',0,'credit_paise',v_payout.amount_paise,'payout_id',v_payout.id)
    ),jsonb_build_object('event','payout_reversed'));
  else raise exception 'BAD_STATE'; end if;
  insert into public.admin_logs(actor_id,action,resource_type,resource_id,after) values(auth.uid(),'payout_'||p_action,'payout',v_payout.id::text,to_jsonb(v_payout));
  return v_payout;
end $$;
grant execute on function public.admin_transition_payout(uuid,text,text) to authenticated;

create or replace function public.credit_wallet_topup(p_payment_id uuid)
returns public.payments language plpgsql security definer set search_path=public as $$
declare v_payment public.payments; v_profile public.profiles;
begin
  select * into v_payment from public.payments where id=p_payment_id for update;
  if not found or v_payment.purpose<>'wallet_topup' then raise exception 'NOT_FOUND'; end if;
  if v_payment.status='released' then return v_payment; end if;
  if v_payment.amount_paise<>v_payment.expected_amount_paise or not v_payment.signature_verified then raise exception 'AMOUNT_OR_SIGNATURE_INVALID'; end if;
  select * into v_profile from public.profiles where id=v_payment.user_id for update;
  update public.profiles set wallet_balance_paise=wallet_balance_paise+v_payment.amount_paise where id=v_payment.user_id;
  insert into public.wallet_transactions(user_id,payment_id,type,debit_paise,credit_paise,balance_after_paise,reason)
    values(v_payment.user_id,v_payment.id,'wallet_topup',0,v_payment.amount_paise,v_profile.wallet_balance_paise+v_payment.amount_paise,'Wallet top-up');
  perform public.post_ledger('wallet-topup:'||v_payment.id::text,jsonb_build_array(
    jsonb_build_object('account','payment_clearing','debit_paise',v_payment.amount_paise,'credit_paise',0,'payment_id',v_payment.id),
    jsonb_build_object('account','user_wallet','debit_paise',0,'credit_paise',v_payment.amount_paise,'payment_id',v_payment.id)
  ),jsonb_build_object('event','wallet_topup'));
  update public.payments set status='released' where id=v_payment.id returning * into v_payment;
  return v_payment;
end $$;
revoke all on function public.credit_wallet_topup(uuid) from public,anon,authenticated;
grant execute on function public.credit_wallet_topup(uuid) to service_role;

create or replace function public.process_no_shows() returns integer language plpgsql security definer set search_path=public as $$
declare b public.bookings; v_payment public.payments; v_refund bigint; v_host_refund bigint; v_remaining bigint; v_commission_refund bigint; v_gst_refund bigint; n integer:=0;
begin
  for b in select * from public.bookings where status='confirmed' and checked_in_at is null and start_time+interval '30 minutes'<now() for update skip locked loop
    select * into v_payment from public.payments where booking_id=b.id and status='escrow' limit 1 for update;
    v_refund:=case when v_payment.id is null then 0 else round(b.total_amount_paise*0.5)::bigint end;
    if v_refund>0 then
      v_host_refund:=least(b.host_earning_paise,v_refund);
      v_remaining:=v_refund-v_host_refund;
      v_commission_refund:=least(b.commission_paise,v_remaining);
      v_remaining:=v_remaining-v_commission_refund;
      v_gst_refund:=least(b.gst_paise,v_remaining);
      update public.profiles set wallet_balance_paise=wallet_balance_paise+v_refund where id=b.driver_id;
      insert into public.wallet_transactions(user_id,booking_id,payment_id,type,debit_paise,credit_paise,balance_after_paise,reason)
        values(b.driver_id,b.id,v_payment.id,'no_show_refund',0,v_refund,(select wallet_balance_paise from public.profiles where id=b.driver_id),'No-show refund');
      perform public.post_ledger('no-show-refund:'||b.id::text,jsonb_build_array(
        jsonb_build_object('account','host_payable','debit_paise',v_host_refund,'credit_paise',0,'booking_id',b.id,'payment_id',v_payment.id),
        jsonb_build_object('account','platform_revenue','debit_paise',v_commission_refund,'credit_paise',0,'booking_id',b.id,'payment_id',v_payment.id),
        jsonb_build_object('account','gst_payable','debit_paise',v_gst_refund,'credit_paise',0,'booking_id',b.id,'payment_id',v_payment.id),
        jsonb_build_object('account','user_wallet','debit_paise',0,'credit_paise',v_refund,'booking_id',b.id,'payment_id',v_payment.id)
      ),jsonb_build_object('event','no_show_refund'));
      update public.payments set status='refunded',refunded_amount_paise=v_refund where id=v_payment.id;
    end if;
    update public.bookings set status='no_show',refund_amount_paise=v_refund,cancelled_by='system' where id=b.id;
    update public.spots set is_listed=true where id=b.spot_id and status='approved';
    insert into public.notification_queue(user_id,payload) values(b.driver_id,jsonb_build_object('type','no_show','title','No-show booking','body','Your booking was cancelled and the eligible refund was credited.'));
    n:=n+1;
  end loop;
  return n;
end $$;
grant execute on function public.process_no_shows() to service_role;

create or replace function public.process_overstays() returns integer language plpgsql security definer set search_path=public as $$
declare b public.bookings; v_fee bigint; v_due bigint; v_balance bigint; v_charge bigint; v_unpaid bigint; n integer:=0;
begin
  for b in select * from public.bookings where status='checked_in' and end_time<now() for update skip locked loop
    v_fee:=greatest(0,ceil(extract(epoch from (now()-b.end_time))/1800.0))::bigint*5000;
    v_due:=greatest(0,v_fee-b.overstay_amount_paise);
    if v_due=0 then continue; end if;
    select wallet_balance_paise into v_balance from public.profiles where id=b.driver_id for update;
    v_charge:=least(v_balance,v_due);
    v_unpaid:=v_due-v_charge;
    if v_charge>0 then
      update public.profiles set wallet_balance_paise=wallet_balance_paise-v_charge where id=b.driver_id;
      insert into public.wallet_transactions(user_id,booking_id,type,debit_paise,credit_paise,balance_after_paise,reason)
        values(b.driver_id,b.id,'overstay',v_charge,0,v_balance-v_charge,'Overstay charge');
      perform public.post_ledger('overstay:'||b.id::text||':'||v_fee::text,jsonb_build_array(
        jsonb_build_object('account','user_wallet','debit_paise',v_charge,'credit_paise',0,'booking_id',b.id),
        jsonb_build_object('account','platform_revenue','debit_paise',0,'credit_paise',v_charge,'booking_id',b.id)
      ),jsonb_build_object('event','overstay'));
    end if;
    update public.bookings set overstay_amount_paise=v_fee,overstay_unpaid_paise=overstay_unpaid_paise+v_unpaid where id=b.id;
    n:=n+1;
  end loop;
  return n;
end $$;
grant execute on function public.process_overstays() to service_role;

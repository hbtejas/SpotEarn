-- Final privilege, demo, deletion, and execution boundary hardening
alter table public.profiles add column if not exists email text;
alter table public.profiles add column if not exists email_verified_at timestamptz;
alter table public.profiles add column if not exists deleted_at timestamptz;
alter table public.bookings add column if not exists early_return_at timestamptz;
alter table public.bookings add column if not exists entry_photo_path text;
alter table public.bookings add column if not exists exit_photo_path text;

create or replace function public.anonymize_my_account()
returns boolean language plpgsql security definer set search_path=public as $$
declare v_user uuid:=auth.uid();
begin
  if v_user is null then raise exception 'AUTH_REQUIRED'; end if;
  update public.profiles set
    name='Deleted user',
    phone='deleted-'||replace(v_user::text,'-',''),
    email=null,
    email_verified_at=null,
    role='driver',
    vehicle_number=null,
    vehicle_type=null,
    avatar_url=null,
    is_verified=false,
    blocked=true,
    deleted_at=coalesce(deleted_at,now())
  where id=v_user;
  delete from public.favorites where user_id=v_user;
  delete from public.saved_searches where user_id=v_user;
  delete from public.notifications where user_id=v_user;
  update public.messages set body='[message removed]' where sender_id=v_user;
  delete from public.reviews where from_user=v_user;
  insert into public.admin_logs(actor_id,action,resource_type,resource_id,after)
    values(v_user,'account_anonymize','profile',v_user::text,jsonb_build_object('deleted_at',now()));
  return true;
end $$;
grant execute on function public.anonymize_my_account() to authenticated;

-- Enforce that no public or authenticated caller can use internal settlement primitives directly.
revoke all on function public.post_ledger(text,jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.post_ledger(text,jsonb,jsonb) to service_role;
revoke all on function public.confirm_booking_paid(uuid,uuid) from public,anon,authenticated;
grant execute on function public.confirm_booking_paid(uuid,uuid) to service_role;
revoke all on function public.confirm_booking_mock(uuid) from public,anon,authenticated;
grant execute on function public.confirm_booking_mock(uuid) to service_role;
revoke all on function public.credit_wallet_topup(uuid) from public,anon,authenticated;
grant execute on function public.credit_wallet_topup(uuid) to service_role;
revoke all on function public.consume_rate_limit(text,integer,integer) from public,anon,authenticated;
grant execute on function public.consume_rate_limit(text,integer,integer) to service_role;

-- Privileged routines must have explicit grants, never PUBLIC execution.
revoke all on function public.create_booking_hold(uuid,timestamptz,timestamptz,public.booking_type,text,text) from public,anon;
revoke all on function public.confirm_booking_wallet(uuid) from public,anon;
revoke all on function public.checkin_booking(uuid,text,text,text) from public,anon;
revoke all on function public.checkout_booking(uuid) from public,anon;
revoke all on function public.cancel_booking(uuid,text) from public,anon;
revoke all on function public.extend_booking(uuid,integer) from public,anon;
revoke all on function public.request_payout(bigint,text) from public,anon;
revoke all on function public.request_early_return(uuid) from public,anon;
revoke all on function public.verify_exit(uuid,text,text,text) from public,anon;
revoke all on function public.set_spot_listed(uuid,boolean) from public,anon;
revoke all on function public.set_current_role(public.app_role) from public,anon;
revoke all on function public.admin_review_spot(uuid,public.spot_status,text) from public,anon;
revoke all on function public.admin_block_user(uuid,boolean) from public,anon;
revoke all on function public.resolve_dispute(uuid,public.dispute_status,bigint,text) from public,anon;
revoke all on function public.admin_transition_payout(uuid,text,text) from public,anon;
revoke all on function public.booking_private(uuid) from public,anon;
revoke all on function public.guard_booking_by_qr(text) from public,anon;
revoke all on function public.gov_metrics() from public,anon;
grant execute on function public.gov_metrics() to authenticated;
revoke all on function public.pilot_metrics() from public;
grant execute on function public.pilot_metrics() to anon,authenticated;

-- Ensure realtime row changes are published under the corresponding RLS policies.
DO $$
DECLARE table_name text;
BEGIN
  FOREACH table_name IN ARRAY ARRAY['spots','bookings','messages','notifications','wallet_transactions','payouts'] LOOP
    IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname='supabase_realtime' AND schemaname='public' AND tablename=table_name) THEN
      EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', table_name);
    END IF;
  END LOOP;
END $$;

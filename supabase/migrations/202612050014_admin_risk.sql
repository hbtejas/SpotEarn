create or replace function public.admin_risk_signals()
returns jsonb language plpgsql stable security definer set search_path=public as $$
declare since_time timestamptz:=now()-interval '30 days'; stale_time timestamptz:=now()-interval '24 hours';
begin
  if not app.is_admin() then raise exception 'FORBIDDEN'; end if;
  return jsonb_build_object(
    'duplicate_utrs',(select coalesce(jsonb_agg(row_to_json(x)),'[]'::jsonb) from (select utr,count(*) as count from public.payments where utr is not null and utr<>'' group by utr having count(*)>1 order by count(*) desc limit 20) x),
    'frequent_cancellations',(select coalesce(jsonb_agg(row_to_json(x)),'[]'::jsonb) from (select b.driver_id,p.name,p.phone,count(*) as count from public.bookings b join public.spots s on s.id=b.spot_id join public.profiles p on p.id=b.driver_id where s.city='Bengaluru' and b.status='cancelled' and b.cancelled_by='driver' and b.created_at>=since_time group by b.driver_id,p.name,p.phone having count(*)>=5 order by count(*) desc limit 20) x),
    'refund_heavy_users',(select coalesce(jsonb_agg(row_to_json(x)),'[]'::jsonb) from (select p.user_id,u.name,u.phone,count(*) as count,sum(p.refunded_amount_paise) as refund_paise from public.payments p join public.profiles u on u.id=p.user_id where p.status='refunded' and p.created_at>=since_time group by p.user_id,u.name,u.phone having count(*)>=3 or sum(p.refunded_amount_paise)>=50000 order by sum(p.refunded_amount_paise) desc limit 20) x),
    'locked_accounts',(select count(*) from public.profiles where blocked=true),
    'failed_logins',(select coalesce(jsonb_agg(row_to_json(x)),'[]'::jsonb) from (select phone,count(*) as attempts from public.login_attempts where success=false and created_at>=now()-interval '15 minutes' group by phone having count(*)>=3 order by attempts desc limit 20) x),
    'stale_disputes',(select coalesce(jsonb_agg(row_to_json(x)),'[]'::jsonb) from (select id,booking_id,reason,created_at from public.disputes where status='open' and created_at<stale_time order by created_at asc limit 50) x),
    'generated_at',now()
  );
end $$;
revoke all on function public.admin_risk_signals() from public,anon;
grant execute on function public.admin_risk_signals() to authenticated;

-- Public availability RPC and privacy-safe realtime invalidation signals
create table if not exists public.public_spot_signals (
  spot_id uuid primary key references public.spots(id) on delete cascade,
  version bigint not null default 1,
  updated_at timestamptz not null default now()
);
alter table public.public_spot_signals enable row level security;
create policy public_spot_signals_read on public.public_spot_signals for select using (true);
grant select on public.public_spot_signals to anon,authenticated;

create or replace function public.bump_spot_signal(p_spot_id uuid)
returns void language plpgsql security definer set search_path=public as $$
begin
  if p_spot_id is null then return; end if;
  insert into public.public_spot_signals(spot_id,version,updated_at) values(p_spot_id,1,now())
  on conflict (spot_id) do update set version=public.public_spot_signals.version+1,updated_at=now();
end $$;
revoke all on function public.bump_spot_signal(uuid) from public,anon,authenticated;
grant execute on function public.bump_spot_signal(uuid) to service_role;

create or replace function public.spot_signal_trigger()
returns trigger language plpgsql security definer set search_path=public as $$
begin
  if tg_table_name='spots' then
    perform public.bump_spot_signal(new.id);
  else
    perform public.bump_spot_signal(coalesce(new.spot_id,old.spot_id));
  end if;
  return null;
end $$;

create trigger spot_signal_after_spot_insert after insert on public.spots for each row execute function public.spot_signal_trigger();
create trigger spot_signal_after_spot_update after update of is_listed,status,capacity,price_per_hour_paise,price_per_day_paise,price_per_month_paise on public.spots for each row execute function public.spot_signal_trigger();
create trigger spot_signal_after_booking_insert after insert on public.bookings for each row execute function public.spot_signal_trigger();
create trigger spot_signal_after_booking_update after update of status,start_time,end_time,hold_expires_at on public.bookings for each row execute function public.spot_signal_trigger();
create trigger spot_signal_after_booking_delete after delete on public.bookings for each row execute function public.spot_signal_trigger();

create or replace function public.available_spots(p_start timestamptz,p_end timestamptz)
returns table(spot_id uuid,available_slots integer,is_available boolean)
language sql stable security definer set search_path=public as $$
  select s.id,
    greatest(0,s.capacity-count(b.id))::integer as available_slots,
    (greatest(0,s.capacity-count(b.id))>0) as is_available
  from public.spots s
  left join public.bookings b on b.spot_id=s.id
    and b.status in ('hold','confirmed','checked_in')
    and (b.status<>'hold' or b.hold_expires_at>now())
    and b.start_time<p_end and b.end_time>p_start
  where s.city='Bengaluru' and s.status='approved' and s.is_listed=true
  group by s.id,s.capacity
$$;
grant execute on function public.available_spots(timestamptz,timestamptz) to anon,authenticated;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname='supabase_realtime' AND schemaname='public' AND tablename='public_spot_signals') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.public_spot_signals;
  END IF;
END $$;

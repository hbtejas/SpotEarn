-- Immutable double-entry ledger for all money movements
create table if not exists public.ledger_entries (
  id bigserial primary key,
  transaction_id text not null,
  sequence integer not null,
  account text not null,
  debit_paise bigint not null default 0 check (debit_paise >= 0),
  credit_paise bigint not null default 0 check (credit_paise >= 0),
  booking_id uuid references public.bookings(id) on delete set null,
  payment_id uuid references public.payments(id) on delete set null,
  payout_id uuid references public.payouts(id) on delete set null,
  meta jsonb not null default '{}',
  created_at timestamptz not null default now(),
  unique(transaction_id,sequence),
  check (debit_paise=0 or credit_paise=0)
);
create index if not exists ledger_transaction_idx on public.ledger_entries(transaction_id);
create index if not exists ledger_account_idx on public.ledger_entries(account,created_at desc);
alter table public.ledger_entries enable row level security;
revoke all on public.ledger_entries from anon, authenticated;
grant select on public.ledger_entries to authenticated;
create policy ledger_admin_read on public.ledger_entries for select using (app.is_admin());

create or replace function public.post_ledger(p_transaction_id text,p_entries jsonb,p_meta jsonb default '{}')
returns void language plpgsql security definer set search_path=public as $$
declare item jsonb; v_sequence integer:=0; v_debits bigint:=0; v_credits bigint:=0; v_debit bigint; v_credit bigint;
begin
  if exists(select 1 from public.ledger_entries where transaction_id=p_transaction_id) then return; end if;
  if jsonb_typeof(p_entries) <> 'array' or jsonb_array_length(p_entries)=0 then raise exception 'LEDGER_EMPTY'; end if;
  for item in select * from jsonb_array_elements(p_entries) loop
    v_debit:=coalesce((item->>'debit_paise')::bigint,0);
    v_credit:=coalesce((item->>'credit_paise')::bigint,0);
    if v_debit<0 or v_credit<0 or (v_debit>0 and v_credit>0) then raise exception 'LEDGER_INVALID_ENTRY'; end if;
    v_debits:=v_debits+v_debit;
    v_credits:=v_credits+v_credit;
    insert into public.ledger_entries(transaction_id,sequence,account,debit_paise,credit_paise,booking_id,payment_id,payout_id,meta)
    values(
      p_transaction_id,v_sequence,item->>'account',v_debit,v_credit,
      nullif(item->>'booking_id','')::uuid,nullif(item->>'payment_id','')::uuid,nullif(item->>'payout_id','')::uuid,
      coalesce(item->'meta',p_meta)
    );
    v_sequence:=v_sequence+1;
  end loop;
  if v_debits<>v_credits then raise exception 'LEDGER_UNBALANCED: % <> %',v_debits,v_credits; end if;
end $$;
revoke all on function public.post_ledger(text,jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.post_ledger(text,jsonb,jsonb) to service_role;

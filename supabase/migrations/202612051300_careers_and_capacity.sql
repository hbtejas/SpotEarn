-- First public hiring role. Applicant PII is write-only from the browser.
create table if not exists public.career_applications (
  id uuid primary key default gen_random_uuid(),
  role text not null default 'sde-intern' check (role = 'sde-intern'),
  name text not null check (char_length(name) between 2 and 100),
  email text not null check (email ~* '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' and char_length(email) <= 254),
  resume_url text not null check (resume_url like 'https://%' and char_length(resume_url) <= 2048),
  portfolio_url text check (portfolio_url is null or (portfolio_url like 'https://%' and char_length(portfolio_url) <= 2048)),
  motivation text not null check (char_length(motivation) between 50 and 3000),
  consent_at timestamptz not null,
  submitted_at timestamptz not null default now(),
  unique(role, email)
);

alter table public.career_applications enable row level security;
revoke all on public.career_applications from anon, authenticated;
grant select, delete on public.career_applications to service_role;
create index career_applications_submitted_at_idx on public.career_applications(submitted_at desc);

create or replace function public.submit_career_application(
  p_name text, p_email text, p_resume_url text, p_portfolio_url text,
  p_motivation text, p_consent boolean, p_website text default ''
) returns boolean language plpgsql security definer set search_path=public as $$
declare
  v_ip text;
  v_email text := lower(btrim(p_email));
begin
  if coalesce(btrim(p_website), '') <> '' then raise exception 'INVALID_REQUEST'; end if;
  if p_consent is distinct from true then raise exception 'CONSENT_REQUIRED'; end if;
  if char_length(btrim(p_name)) not between 2 and 100
    or v_email !~* '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
    or char_length(v_email) > 254
    or p_resume_url is null or p_resume_url not like 'https://%' or char_length(p_resume_url) > 2048
    or (p_portfolio_url is not null and (p_portfolio_url not like 'https://%' or char_length(p_portfolio_url) > 2048))
    or char_length(btrim(p_motivation)) not between 50 and 3000 then
    raise exception 'INVALID_REQUEST';
  end if;

  v_ip := coalesce(
    nullif(btrim(current_setting('request.headers', true)::jsonb ->> 'x-real-ip'), ''),
    nullif(btrim(current_setting('request.headers', true)::jsonb ->> 'cf-connecting-ip'), ''),
    nullif(btrim(current_setting('request.headers', true)::jsonb ->> 'x-forwarded-for'), ''),
    'unknown:' || encode(digest(v_email, 'sha256'), 'hex')
  );
  v_ip := split_part(v_ip, ',', 1);
  if not public.consume_rate_limit('career:ip:' || encode(digest(v_ip, 'sha256'), 'hex'), 8, 3600)
    or not public.consume_rate_limit('career:email:' || encode(digest(v_email, 'sha256'), 'hex'), 3, 3600) then
    raise exception 'RATE_LIMITED';
  end if;

  insert into public.career_applications(role, name, email, resume_url, portfolio_url, motivation, consent_at)
  values ('sde-intern', btrim(p_name), v_email, btrim(p_resume_url), nullif(btrim(p_portfolio_url), ''), btrim(p_motivation), now())
  on conflict (role, email) do nothing;
  return true;
end $$;
revoke all on function public.submit_career_application(text,text,text,text,text,boolean,text) from public, anon, authenticated;
grant execute on function public.submit_career_application(text,text,text,text,text,boolean,text) to anon, authenticated;

-- Indexes used by availability and listing queries as the dataset grows.
create index if not exists spots_public_inventory_idx on public.spots(city, status, is_listed, rating desc) where status = 'approved' and is_listed;
create index if not exists bookings_spot_overlap_idx on public.bookings(spot_id, start_time, end_time) where status in ('hold', 'confirmed', 'checked_in');

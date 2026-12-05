create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
begin;
select plan(10);

insert into auth.users(id,instance_id,aud,role,email,encrypted_password,email_confirmed_at,phone,phone_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at)
values
 ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','00000000-0000-0000-0000-000000000000','authenticated','authenticated','driver-test@spotearn.invalid','',now(),'+919111111111',now(),'{}','{}',now(),now()),
 ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','00000000-0000-0000-0000-000000000000','authenticated','authenticated','host-test@spotearn.invalid','',now(),'+919222222222',now(),'{}','{}',now(),now())
on conflict (id) do nothing;

insert into public.profiles(id,name,phone,role,wallet_balance_paise,is_verified)
values
 ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','Test Driver','+919111111111','driver',100000,true),
 ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','Test Host','+919222222222','host',0,true)
on conflict (id) do update set name=excluded.name,phone=excluded.phone,role=excluded.role,wallet_balance_paise=excluded.wallet_balance_paise;

insert into public.spots(id,host_id,title,address,city,area,lat,lng,photos,vehicle_types,price_per_hour_paise,amenities,is_listed,status,capacity,society_permission)
values ('cccccccc-cccc-4ccc-8ccc-cccccccccccc','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','Test Bengaluru Spot','Private address','Bengaluru','Koramangala',12.9352,77.6245,'{}','{sedan}',5000,'{CCTV}',true,'approved',1,true)
on conflict (id) do nothing;

insert into public.bookings(id,spot_id,driver_id,host_id,type,start_time,end_time,status,base_amount_paise,commission_paise,gst_paise,total_amount_paise,host_earning_paise)
values ('dddddddd-dddd-4ddd-8ddd-dddddddddddd','cccccccc-cccc-4ccc-8ccc-cccccccccccc','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','hourly',now()+interval '1 day',now()+interval '2 days','hold',5000,600,108,5708,5000)
on conflict (id) do nothing;

insert into public.payments(id,user_id,purpose,provider,amount_paise,expected_amount_paise,status)
values ('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','wallet_topup','wallet',1000,1000,'released')
on conflict (id) do nothing;

set local role authenticated;
select set_config('request.jwt.claim.sub','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',true);
select set_config('request.jwt.claim.role','authenticated',true);

select is((select count(*)::int from public.profiles),1,'driver can read only own profile');
select is((select count(*)::int from public.profiles where id='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'),0,'driver cannot read host profile or phone');
select is((select count(*)::int from public.bookings),1,'driver can read own booking');
select is((select count(*)::int from public.payments),0,'driver cannot read host payment');
select is((select count(*)::int from public.spots),0,'driver cannot read private spot address table');
select is((select count(*)::int from public.public_spots),1,'public view exposes approved listed Bengaluru spot');
select ok(not has_column('public','public_spots','address'),'public spot view does not expose exact address');
select throws_ok($$insert into public.bookings(spot_id,driver_id,host_id,type,start_time,end_time,status,base_amount_paise,commission_paise,gst_paise,total_amount_paise,host_earning_paise) values ('cccccccc-cccc-4ccc-8ccc-cccccccccccc','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','hourly',now()+interval '1 day',now()+interval '2 days','confirmed',1,0,0,1,1)$$,'42501',null,'direct booking inserts are denied; use the transactional hold RPC');
select throws_ok($$update public.profiles set wallet_balance_paise=999999 where id=auth.uid()$$,'42501',null,'user cannot directly change wallet balance');
select lives_ok($$select public.create_booking_hold('cccccccc-cccc-4ccc-8ccc-cccccccccccc',now()+interval '5 days',now()+interval '6 days','hourly','sedan','rls-hold-1')$$,'authenticated driver can create a validated hold');
select throws_ok($$select public.create_booking_hold('cccccccc-cccc-4ccc-8ccc-cccccccccccc',now()+interval '5 days',now()+interval '6 days','hourly','sedan','rls-hold-2')$$,'P0001',null,'overlapping capacity-one hold is rejected');

select * from finish();
rollback;

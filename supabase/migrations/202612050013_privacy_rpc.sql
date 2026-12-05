-- Booking-private data is revealed only after confirmation and only to participants/assigned guards.
create or replace function public.booking_private(p_booking_id uuid)
returns jsonb language plpgsql stable security definer set search_path=public as $$
declare
  v_booking public.bookings;
  v_spot public.spots;
  v_host public.profiles;
  v_driver public.profiles;
  v_confirmed boolean;
  v_host_owner boolean;
  v_driver_owner boolean;
  v_guard boolean;
begin
  select * into v_booking from public.bookings where id=p_booking_id;
  if not found or not app.is_active_user() then raise exception 'FORBIDDEN'; end if;
  if v_booking.city <> 'Bengaluru' then raise exception 'CITY_UNSUPPORTED'; end if;
  v_host_owner := v_booking.host_id=auth.uid();
  v_driver_owner := v_booking.driver_id=auth.uid();
  v_guard := app.guard_can_access(v_booking.id);
  if not (v_host_owner or v_driver_owner or v_guard or app.is_admin()) then raise exception 'FORBIDDEN'; end if;
  v_confirmed := v_booking.status in ('confirmed','checked_in','checked_out');
  select * into v_spot from public.spots where id=v_booking.spot_id;
  select * into v_host from public.profiles where id=v_booking.host_id;
  select * into v_driver from public.profiles where id=v_booking.driver_id;
  return jsonb_build_object(
    'id',v_booking.id,'status',v_booking.status,'type',v_booking.type,'start_time',v_booking.start_time,'end_time',v_booking.end_time,
    'qr_token',case when v_booking.status in ('confirmed','checked_in') and (v_driver_owner or v_host_owner or app.is_admin()) then v_booking.qr_token else null end,
    'gate_otp',case when v_booking.status in ('confirmed','checked_in') and (v_driver_owner or v_host_owner or app.is_admin()) then v_booking.gate_otp else null end,
    'total_amount_paise',v_booking.total_amount_paise,'refund_amount_paise',v_booking.refund_amount_paise,'overstay_amount_paise',v_booking.overstay_amount_paise,
    'address',case when v_confirmed or v_host_owner or app.is_admin() or v_guard then v_spot.address else v_spot.area end,
    'area',v_spot.area,'slot_no',case when v_confirmed or v_host_owner or app.is_admin() or v_guard then v_spot.slot_no else null end,
    'building_name',v_spot.building_name,
    'gate_instructions',case when v_confirmed or v_host_owner or app.is_admin() or v_guard then v_spot.gate_instructions else null end,
    'rules',v_spot.rules,
    'host_name',v_host.name,'host_phone',case when v_confirmed and (v_driver_owner or app.is_admin()) then v_host.phone else null end,
    'driver_name',v_driver.name,'driver_phone',case when v_confirmed and (v_host_owner or app.is_admin()) then v_driver.phone else null end,
    'spot_title',v_spot.title,'lat',v_spot.lat,'lng',v_spot.lng,
    'entry_photo_path',case when v_host_owner or v_driver_owner or v_guard or app.is_admin() then v_booking.entry_photo_path else null end,
    'exit_photo_path',case when v_host_owner or v_driver_owner or v_guard or app.is_admin() then v_booking.exit_photo_path else null end,
    'exit_verified_at',v_booking.exit_verified_at
  );
end $$;
revoke all on function public.booking_private(uuid) from public,anon;
grant execute on function public.booking_private(uuid) to authenticated;

-- Keep public spot discovery restricted to Bengaluru even if test data is added elsewhere.
create or replace view public.public_spots as
  select s.id,s.host_id,s.title,s.city,s.area,s.lat,s.lng,s.photos,s.building_name,s.vehicle_types,
         s.price_per_hour_paise,s.price_per_day_paise,s.price_per_month_paise,s.amenities,s.is_listed,s.rating,s.review_count,s.capacity,p.name as host_name
  from public.spots s join public.public_profiles p on p.id=s.host_id
  where s.city='Bengaluru' and s.is_listed=true and s.status='approved';
grant select on public.public_spots to anon,authenticated;

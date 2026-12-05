import { createClient } from '@supabase/supabase-js';
import crypto from 'node:crypto';

const url = process.env.SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !serviceKey) {
  console.error('Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY (server-only).');
  process.exit(1);
}
const db = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });

const phone = (p) => p.startsWith('+') ? p : `+91${p}`;
const demo = [
  { phone: '9123456789', name: 'Rahul Driver', role: 'driver', wallet: 500000 },
  { phone: '9876543210', name: 'Ananya Host', role: 'host', wallet: 285000 },
  { phone: '9000000001', name: 'Platform Admin', role: 'admin', wallet: 0 },
  { phone: '9000000002', name: 'Gate Guard', role: 'guard', wallet: 0 },
  { phone: '9000000004', name: 'BBMP Observer', role: 'gov', wallet: 0 },
];

async function findAuthUser(phoneE164) {
  let page = 1;
  while (true) {
    const { data, error } = await db.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) throw error;
    const found = data.users.find((user) => user.phone === phoneE164);
    if (found) return found;
    if (data.users.length < 1000) return null;
    page += 1;
  }
}

async function ensureUser(entry) {
  const phoneE164 = phone(entry.phone);
  let authUser = await findAuthUser(phoneE164);
  if (!authUser) {
    const { data, error } = await db.auth.admin.createUser({ phone: phoneE164, phone_confirm: true, user_metadata: { name: entry.name } });
    if (error) throw error;
    authUser = data.user;
  }
  const { data: profile, error: profileError } = await db.from('profiles').upsert({
    id: authUser.id, name: entry.name, phone: phoneE164, role: entry.role, wallet_balance_paise: entry.wallet, is_verified: true,
  }, { onConflict: 'id' }).select('*').single();
  if (profileError) throw profileError;
  return profile;
}

const profiles = {};
for (const entry of demo) profiles[entry.role + entry.phone] = await ensureUser(entry);
const driver = profiles['driver9123456789'];
const host = profiles['host9876543210'];
const admin = profiles['admin9000000001'];
const guard = profiles['guard9000000002'];
const gov = profiles['gov9000000004'];

const photo = (id) => `https://images.unsplash.com/${id}?auto=format&fit=crop&w=1200&q=72`;
const spots = [];
const bengaluru = [
  ['Koramangala 5th Block', 12.9345, 77.6266, 'Forum Mall parking lane', 4500, 30000, 250000],
  ['Koramangala 5th Block', 12.9338, 77.6249, '80 Feet Road covered slot', 5000, 35000, 280000],
  ['Koramangala 6th Block', 12.9382, 77.6242, 'Sony World Junction', 4000, 28000, 220000],
  ['HSR Layout Sector 2', 12.9121, 77.6446, '27th Main Road', 4000, 28000, 220000],
  ['HSR Layout Sector 2', 12.9108, 77.6470, 'Sector 2 market lane', 3500, 25000, 199000],
  ['HSR Layout Sector 1', 12.9166, 77.6397, 'Agara Lake side', 3000, 22000, 180000],
  ['Indiranagar 100 Feet Road', 12.9719, 77.6412, 'Near Toit', 5000, 35000, 280000],
  ['Indiranagar 12th Main', 12.9737, 77.6393, '12th Main residential', 4000, 30000, 240000],
  ['Bellandur Outer Ring Road', 12.9255, 77.6762, 'Ecospace gate', 4500, 32000, 260000],
  ['Bellandur', 12.9304, 77.6784, 'Green Glen Layout', 3500, 25000, 200000],
  ['MG Road', 12.9756, 77.6068, 'Trinity Circle', 6000, 40000, 320000],
  ['MG Road', 12.9738, 77.6091, 'Church Street', 6500, 45000, 350000],
];
const all = bengaluru.map((spot) => [...spot, 'Bengaluru']);
all.forEach((s, index) => {
  const [area, lat, lng, address, hour, day, month, city] = s;
  const id = `10000000-0000-4000-8000-${String(index + 1).padStart(12, '0')}`;
  spots.push({
    id, host_id: host.id, title: `${area.split(' ')[0]} parking · ${address}`, address, city, area, lat, lng,
    photos: [photo('photo-1506521781263-d8422e82f27a'), photo('photo-1590674899484-d5640e854abe')],
    slot_no: `P-${String(index + 1).padStart(2, '0')}`, building_name: address,
    vehicle_types: ['bike', 'scooter', 'hatchback', 'sedan', 'suv'], price_per_hour_paise: hour,
    price_per_day_paise: day, price_per_month_paise: month, amenities: ['Covered', 'CCTV', 'Gate OTP'],
    is_listed: true, auto_schedule: { days: [1, 2, 3, 4, 5], start: '09:00', end: '19:00' },
    status: 'approved', capacity: 1, rating: 4.7, review_count: 18, gate_instructions: 'Show QR/OTP at the gate. Do not block the lift lobby.',
    rules: 'Valid insurance only. No washing or repairs. Follow society speed limits.', society_permission: true,
  });
});
spots.push({
  id: '20000000-0000-4000-8000-000000000001', host_id: host.id, title: 'TechPark Bellandur · Night parking',
  address: 'TechPark Bellandur, Outer Ring Road', city: 'Bengaluru', area: 'Bellandur', lat: 12.9251, lng: 77.6768,
  photos: [photo('photo-1486406146926-c627a92ad1ab'), photo('photo-1506521781263-d8422e82f27a')],
  slot_no: 'B2-001 to B2-120', building_name: 'TechPark Bellandur', vehicle_types: ['bike', 'scooter', 'hatchback', 'sedan', 'suv'],
  price_per_hour_paise: 5000, price_per_day_paise: 35000, price_per_month_paise: 99900,
  amenities: ['Covered', 'CCTV', 'EV charging', 'Night security'], is_listed: true,
  auto_schedule: { days: [0, 1, 2, 3, 4, 5, 6], start: '20:00', end: '08:00', night: true },
  status: 'approved', capacity: 120, rating: 4.8, review_count: 42,
  gate_instructions: 'Enter from Gate 2. Show the pass to security. Parking level B2.', rules: 'Office residents only after 8 PM. No overnight commercial vehicles.',
  society_permission: true,
});
spots.push({
  id: '20000000-0000-4000-8000-000000000002', host_id: host.id, title: 'HSR Layout resident parking',
  address: 'HSR Layout Sector 2, Bengaluru', city: 'Bengaluru', area: 'HSR Layout Sector 2', lat: 12.9115, lng: 77.6462,
  photos: [photo('photo-1590674899484-d5640e854abe')], slot_no: 'A-12', building_name: 'Lakeview Residency',
  vehicle_types: ['bike','scooter','hatchback','sedan'], price_per_hour_paise: 4000, price_per_day_paise: 28000, price_per_month_paise: 220000,
  amenities: ['Covered','CCTV'], is_listed: false, status: 'pending', capacity: 1, rating: 0, review_count: 0,
  gate_instructions: 'Gate details are shared after confirmation.', rules: 'Follow society visitor rules.', society_permission: true,
});
const { error: spotError } = await db.from('spots').upsert(spots, { onConflict: 'id' });
if (spotError) throw spotError;

const now = new Date();
for (let i = 0; i < 10; i += 1) {
  const start = new Date(now.getTime() - (i + 1) * 86400000);
  start.setHours(10, 0, 0, 0);
  const end = new Date(start.getTime() + 4 * 3600000);
  const bookingId = `30000000-0000-4000-8000-${String(i + 1).padStart(12, '0')}`;
  const paymentId = `40000000-0000-4000-8000-${String(i + 1).padStart(12, '0')}`;
  const { error } = await db.from('bookings').upsert({
    id: bookingId, spot_id: spots[i % 12].id, driver_id: driver.id, host_id: host.id, city: 'Bengaluru',
    type: 'hourly', start_time: start.toISOString(), end_time: end.toISOString(), status: 'checked_out',
    base_amount_paise: 28500, commission_paise: 3420, gst_paise: 616, total_amount_paise: 32536,
    host_earning_paise: 28500, qr_token: crypto.randomUUID(), gate_otp: '1234',
    checked_in_at: start.toISOString(), checked_out_at: end.toISOString(), created_at: start.toISOString(),
  }, { onConflict: 'id' });
  if (error) throw error;
  const { error: paymentError } = await db.from('payments').upsert({
    id: paymentId, booking_id: bookingId, user_id: driver.id, purpose: 'booking', provider: 'mock_upi',
    amount_paise: 32536, expected_amount_paise: 32536, status: 'released', signature_verified: true,
    metadata: { demo: true }, created_at: start.toISOString(),
  }, { onConflict: 'id' });
  if (paymentError && paymentError.code !== '23505') throw paymentError;
}
const liveStart = new Date(Date.now() + 60 * 60 * 1000);
const liveEnd = new Date(liveStart.getTime() + 2 * 60 * 60 * 1000);
const liveBookingId = '30000000-0000-4000-8000-000000000011';
await db.from('bookings').upsert({
  id: liveBookingId, spot_id: spots[0].id, driver_id: driver.id, host_id: host.id, city: 'Bengaluru',
  type: 'hourly', start_time: liveStart.toISOString(), end_time: liveEnd.toISOString(), status: 'confirmed',
  base_amount_paise: 10000, commission_paise: 1200, gst_paise: 216, total_amount_paise: 11416,
  host_earning_paise: 10000, qr_token: 'SPOTEARN-DEMO-LIVE-QR', gate_otp: '1234',
}, { onConflict: 'id' });
await db.from('payments').upsert({
  id: '40000000-0000-4000-8000-000000000011', booking_id: liveBookingId, user_id: driver.id, purpose: 'booking', provider: 'mock_upi',
  amount_paise: 11416, expected_amount_paise: 11416, status: 'escrow', signature_verified: true, metadata: { demo: true },
}, { onConflict: 'id' });

await db.from('wallet_transactions').delete().eq('user_id', host.id).eq('type', 'seed_earning');
await db.from('wallet_transactions').insert({
  user_id: host.id, type: 'seed_earning', debit_paise: 0, credit_paise: 285000, balance_after_paise: 285000, reason: 'Seed earnings history',
});
await db.from('reviews').upsert([
  { id: '60000000-0000-4000-8000-000000000001', booking_id: '30000000-0000-4000-8000-000000000001', from_user: driver.id, to_user: host.id, rating: 5, comment: 'Easy gate entry and clean parking.' },
  { id: '60000000-0000-4000-8000-000000000002', booking_id: '30000000-0000-4000-8000-000000000002', from_user: host.id, to_user: driver.id, rating: 5, comment: 'Respectful and on time.' },
], { onConflict: 'id' });

await db.from('guard_assignments').upsert({ guard_id: guard.id, building_name: 'TechPark Bellandur', active: true }, { onConflict: 'guard_id,building_name' });
await db.from('disputes').upsert({
  id: '50000000-0000-4000-8000-000000000001',
  booking_id: '30000000-0000-4000-8000-000000000001', raised_by: driver.id, reason: 'Gate denied',
  details: 'Security asked for a different gate. Resolve with host instructions.', status: 'open',
}, { onConflict: 'id' });
await db.from('notifications').delete().in('user_id', [host.id, driver.id]).eq('type', 'seed');
await db.from('notifications').insert([
  { user_id: host.id, type: 'seed', title: 'Welcome to SpotEarn', body: 'Your TechPark night parking is live.' },
  { user_id: driver.id, type: 'seed', title: 'Your pass is ready', body: 'Book a spot and show the QR at the gate.' },
]);

console.log(JSON.stringify({
  demo: { driver: '9123456789', host: '9876543210', admin: '9000000001', guard: '9000000002', gov: '9000000004', otp: '123456' },
  profiles: Object.keys(profiles).length,
  spots: spots.length,
  bookings: 11,
  note: 'Configure Supabase test phone numbers with OTP 123456 in the Auth dashboard.',
}, null, 2));

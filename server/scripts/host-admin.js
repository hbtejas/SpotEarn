const base = 'http://localhost:4000/api';
async function call(path, opts = {}) {
  const res = await fetch(base + path, { ...opts, headers: { 'Content-Type': 'application/json', ...(opts.headers || {}) } });
  const body = await res.json().catch(() => ({}));
  return { status: res.status, body };
}
async function login(phone) {
  await call('/auth/send-otp', { method: 'POST', body: JSON.stringify({ phone }) });
  return (await call('/auth/verify-otp', { method: 'POST', body: JSON.stringify({ phone, otp: '123456' }) })).body;
}
function nextWeekday() {
  const d = new Date();
  d.setDate(d.getDate() + 5);
  while (d.getDay() === 0 || d.getDay() === 6) d.setDate(d.getDate() + 1);
  return d;
}
(async () => {
  const host = await login('9876543210');
  const driver = await login('9123456789');
  const admin = await login('9000000000');
  const mine = await call('/spots/my', { headers: { Authorization: `Bearer ${host.token}` } });
  console.log('host spots', mine.body.length);

  const created = await call('/spots', { method: 'POST', headers: { Authorization: `Bearer ${host.token}` }, body: JSON.stringify({
    title: 'Smoke test covered slot', address: 'Smoke Layout, Bengaluru', city: 'Bengaluru', locality: 'Koramangala',
    lat: 12.933, lng: 77.626, photos: [], slotNo: 'S-1', buildingName: 'Smoke Heights',
    vehicleTypes: ['hatchback', 'sedan'], pricePerHour: 40, pricePerDay: 200, pricePerMonth: 3000,
    amenities: { covered: true, cctv: true, evCharging: false }, gateInstructions: 'Test gate',
    societyRules: ['Test rule'], autoSchedule: { start: '00:00', end: '23:59', days: [0, 1, 2, 3, 4, 5, 6] },
  }) });
  console.log('create spot', created.status, created.body.title || created.body.error);
  if (created.status !== 200) throw new Error('spot create failed');
  const toggled = await call(`/spots/${created.body._id}/toggle`, { method: 'PATCH', headers: { Authorization: `Bearer ${host.token}` }, body: JSON.stringify({ isListed: false }) });
  console.log('toggle off', toggled.status, toggled.body.isListed);
  await call(`/spots/${created.body._id}/toggle`, { method: 'PATCH', headers: { Authorization: `Bearer ${host.token}` }, body: JSON.stringify({ isListed: true }) });

  const day = nextWeekday();
  const date = `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`;
  const startTime = new Date(`${date}T10:00:00`).toISOString();
  const endTime = new Date(`${date}T12:00:00`).toISOString();
  const before = (await call('/auth/me', { headers: { Authorization: `Bearer ${driver.token}` } })).body.walletBalance;
  const hold = await call('/bookings/hold', { method: 'POST', headers: { Authorization: `Bearer ${driver.token}` }, body: JSON.stringify({ spotId: created.body._id, startTime, endTime, type: 'hourly' }) });
  const confirmed = await call('/bookings/confirm', { method: 'POST', headers: { Authorization: `Bearer ${driver.token}` }, body: JSON.stringify({ bookingId: hold.body.booking._id, method: 'wallet' }) });
  if (confirmed.status !== 200) throw new Error(`confirm failed: ${JSON.stringify(confirmed.body)}`);
  const afterPay = (await call('/auth/me', { headers: { Authorization: `Bearer ${driver.token}` } })).body.walletBalance;
  const cancelled = await call(`/bookings/${hold.body.booking._id}/cancel`, { method: 'POST', headers: { Authorization: `Bearer ${driver.token}` }, body: '{}' });
  const afterRefund = (await call('/auth/me', { headers: { Authorization: `Bearer ${driver.token}` } })).body.walletBalance;
  console.log('cancel paid', cancelled.status, 'refund', cancelled.body.booking.refundAmount, 'wallet', before, afterPay, afterRefund);
  if (cancelled.body.booking.refundAmount !== confirmed.body.booking.totalAmount) throw new Error('full refund tier failed');

  const pending = await call('/admin/spots?status=pending', { headers: { Authorization: `Bearer ${admin.token}` } });
  console.log('pending approvals', pending.body.spots.length);
  if (pending.body.spots.length) {
    const approved = await call(`/admin/spots/${pending.body.spots[0]._id}/approve`, { method: 'PATCH', headers: { Authorization: `Bearer ${admin.token}` }, body: JSON.stringify({ status: 'approved' }) });
    console.log('approve', approved.status, approved.body.spot.status);
  }
  const disputes = await call('/admin/disputes', { headers: { Authorization: `Bearer ${admin.token}` } });
  console.log('disputes', disputes.body.disputes.length);
  if (disputes.body.disputes.length) {
    const resolved = await call(`/admin/disputes/${disputes.body.disputes[0]._id}`, { method: 'PATCH', headers: { Authorization: `Bearer ${admin.token}` }, body: JSON.stringify({ status: 'resolved', refundAmount: 50, adminNote: 'Goodwill refund' }) });
    console.log('resolve dispute', resolved.status, resolved.body.dispute.status, resolved.body.dispute.refundAmount);
  }
  const notes = await call('/notifications', { headers: { Authorization: `Bearer ${driver.token}` } });
  console.log('notifications', notes.body.notifications.length, 'unread', notes.body.unread);
  console.log('HOST + ADMIN FLOW OK');
})().catch((e) => { console.error('TEST FAILED', e.message); process.exit(1); });

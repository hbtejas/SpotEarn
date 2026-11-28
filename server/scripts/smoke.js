const base = 'http://localhost:4000/api';

async function call(path, opts = {}) {
  const res = await fetch(base + path, {
    ...opts,
    headers: { 'Content-Type': 'application/json', ...(opts.headers || {}) },
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`${path} ${res.status} ${JSON.stringify(body)}`);
  return body;
}

function nextWeekday() {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  while (d.getDay() === 0 || d.getDay() === 6) d.setDate(d.getDate() + 1);
  return d;
}

(async () => {
  for (const phone of ['9123456789', '9876543210', '9000000000']) {
    await call('/auth/send-otp', { method: 'POST', body: JSON.stringify({ phone }) });
  }
  const driverAuth = await call('/auth/verify-otp', { method: 'POST', body: JSON.stringify({ phone: '9123456789', otp: '123456' }) });
  const hostAuth = await call('/auth/verify-otp', { method: 'POST', body: JSON.stringify({ phone: '9876543210', otp: '123456' }) });
  const adminAuth = await call('/auth/verify-otp', { method: 'POST', body: JSON.stringify({ phone: '9000000000', otp: '123456' }) });
  console.log('auth ok', !!driverAuth.token, driverAuth.user.role, hostAuth.user.role, adminAuth.user.role);

  const nearby = await call('/spots/nearby?lat=12.9352&lng=77.6245&radius=20');
  const spot = nearby.spots.find((s) => s.capacity === 1) || nearby.spots[0];
  console.log('nearby', nearby.spots.length, 'first', spot.title, spot.pricePerHour);

  const day = nextWeekday();
  const date = `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`;
  const startTime = new Date(`${date}T10:00:00`).toISOString();
  const endTime = new Date(`${date}T18:00:00`).toISOString();

  const hold = await call('/bookings/hold', { method: 'POST', headers: { Authorization: `Bearer ${driverAuth.token}` }, body: JSON.stringify({ spotId: spot._id, startTime, endTime, type: 'fullDay' }) });
  console.log('hold', hold.booking._id, hold.booking.totalAmount, hold.holdExpiresAt);

  const confirm = await call('/bookings/confirm', { method: 'POST', headers: { Authorization: `Bearer ${driverAuth.token}` }, body: JSON.stringify({ bookingId: hold.booking._id, method: 'wallet' }) });
  console.log('confirm', confirm.booking.status, confirm.booking.gateOtp, !!confirm.booking.qrToken);

  const guard = await call('/guard/verify', { method: 'POST', body: JSON.stringify({ qrToken: confirm.booking.qrToken, otp: confirm.booking.gateOtp, guardName: 'Test Guard' }) });
  console.log('guard', guard.verified, guard.booking.status);

  const checkout = await call(`/bookings/${hold.booking._id}/checkout`, { method: 'POST', headers: { Authorization: `Bearer ${driverAuth.token}` }, body: JSON.stringify({}) });
  console.log('checkout', checkout.booking.status, checkout.booking.hostEarning);

  const earnings = await call('/host/earnings', { headers: { Authorization: `Bearer ${hostAuth.token}` } });
  console.log('earnings', earnings.monthEarning, 'wallet', earnings.walletBalance, 'chart points', earnings.chart.length);

  const stats = await call('/admin/stats', { headers: { Authorization: `Bearer ${adminAuth.token}` } });
  console.log('admin', stats.totalUsers, stats.totalSpots, stats.todayRevenue, stats.pendingApprovals);

  const bookings = await call('/bookings/my', { headers: { Authorization: `Bearer ${driverAuth.token}` } });
  console.log('my bookings', bookings.bookings.length);
  console.log('FLOW OK');
})().catch((err) => { console.error('FLOW FAILED', err.message); process.exit(1); });

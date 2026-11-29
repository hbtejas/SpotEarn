const base = 'http://localhost:4000/api';
async function call(path, opts = {}) {
  const res = await fetch(base + path, { ...opts, headers: { 'Content-Type': 'application/json', ...(opts.headers || {}) } });
  const body = await res.json().catch(() => ({}));
  return { status: res.status, body };
}
(async () => {
  await call('/auth/send-otp', { method: 'POST', body: JSON.stringify({ phone: '9123456789' }) });
  const auth = (await call('/auth/verify-otp', { method: 'POST', body: JSON.stringify({ phone: '9123456789', otp: '123456' }) })).body;
  const nearby = await call('/spots/nearby?lat=12.9352&lng=77.6245&radius=25');
  const bulk = nearby.body.spots.find((s) => s.isBulk);
  if (!bulk) throw new Error('TechPark bulk listing missing');
  console.log('bulk listing', bulk.title, 'capacity', bulk.capacity, 'monthly', bulk.pricePerMonth);
  const start = new Date();
  start.setDate(start.getDate() + 1);
  start.setHours(20, 0, 0, 0);
  const end = new Date(start.getTime() + 30 * 86400000);
  const hold = await call('/bookings/hold', { method: 'POST', headers: { Authorization: `Bearer ${auth.token}` }, body: JSON.stringify({ spotId: bulk._id, startTime: start.toISOString(), endTime: end.toISOString(), type: 'monthly', autoRenew: true }) });
  if (hold.status !== 200) throw new Error(`monthly hold failed ${JSON.stringify(hold.body)}`);
  console.log('monthly hold', hold.body.booking.baseAmount, hold.body.booking.totalAmount, 'autoRenew', hold.body.booking.autoRenew);
  const topup = await call('/host/wallet/topup', { method: 'POST', headers: { Authorization: `Bearer ${auth.token}` }, body: JSON.stringify({ amount: 2000, method: 'upi' }) });
  if (topup.status !== 200) throw new Error(`monthly wallet topup failed ${JSON.stringify(topup.body)}`);
  const confirmed = await call('/bookings/confirm', { method: 'POST', headers: { Authorization: `Bearer ${auth.token}` }, body: JSON.stringify({ bookingId: hold.body.booking._id, method: 'wallet' }) });
  console.log('monthly confirm', confirmed.status, confirmed.body.booking?.status, confirmed.body.booking?.qrToken ? 'qr+otp' : '');
  if (confirmed.status !== 200) throw new Error('monthly confirm failed');
  const guard = await call('/guard/verify', { method: 'POST', body: JSON.stringify({ qrToken: confirmed.body.booking.qrToken, otp: confirmed.body.booking.gateOtp }) });
  console.log('guard monthly', guard.status, guard.body.booking?.status);
  const cancel = await call(`/bookings/${hold.body.booking._id}/cancel`, { method: 'POST', headers: { Authorization: `Bearer ${auth.token}` }, body: '{}' });
  console.log('monthly cancel refund', cancel.status, cancel.body.booking?.refundAmount);
  console.log('MONTHLY PASS OK');
})().catch((e) => { console.error('TEST FAILED', e.message); process.exit(1); });

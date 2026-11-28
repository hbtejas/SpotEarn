const base = 'http://localhost:4000/api';
async function call(path, opts = {}) {
  const res = await fetch(base + path, { ...opts, headers: { 'Content-Type': 'application/json', ...(opts.headers || {}) } });
  const body = await res.json().catch(() => ({}));
  return { status: res.status, body };
}
function nextWeekday(offsetDays) {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  while (d.getDay() === 0 || d.getDay() === 6) d.setDate(d.getDate() + 1);
  return d;
}
async function login(phone) {
  await call('/auth/send-otp', { method: 'POST', body: JSON.stringify({ phone }) });
  const { body } = await call('/auth/verify-otp', { method: 'POST', body: JSON.stringify({ phone, otp: '123456' }) });
  return body;
}
(async () => {
  const d1 = await login('9123456789');
  const d2 = await login('9234567890');
  const nearby = await call('/spots/nearby?lat=12.9352&lng=77.6245&radius=20');
  const spot = nearby.body.spots.find((s) => s.capacity === 1);
  const day = nextWeekday(2);
  const date = `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`;
  const startTime = new Date(`${date}T10:00:00`).toISOString();
  const endTime = new Date(`${date}T12:00:00`).toISOString();
  const payload = JSON.stringify({ spotId: spot._id, startTime, endTime, type: 'hourly' });
  const h1 = await call('/bookings/hold', { method: 'POST', headers: { Authorization: `Bearer ${d1.token}` }, body: payload });
  const h2 = await call('/bookings/hold', { method: 'POST', headers: { Authorization: `Bearer ${d2.token}` }, body: payload });
  console.log('first', h1.status, h1.body.booking?.status, 'second', h2.status, h2.body.error?.code);
  if (h1.status === 200 && h2.status === 409 && h2.body.error.code === 'JUST_BOOKED') console.log('DOUBLE BOOKING BLOCKED');
  else { console.log('DOUBLE BOOKING TEST FAILED'); process.exit(1); }
  const walletBefore = (await call('/auth/me', { headers: { Authorization: `Bearer ${d1.token}` } })).body.walletBalance;
  const cancel = await call(`/bookings/${h1.body.booking._id}/cancel`, { method: 'POST', headers: { Authorization: `Bearer ${d1.token}` }, body: '{}' });
  const walletAfter = (await call('/auth/me', { headers: { Authorization: `Bearer ${d1.token}` } })).body.walletBalance;
  console.log('cancel', cancel.status, 'refund', cancel.body.booking?.refundAmount, 'wallet', walletBefore, walletAfter);
  if (cancel.body.booking?.refundAmount === 0 && walletBefore === walletAfter) console.log('HOLD REFUND SAFETY OK');
  else { console.log('REFUND SAFETY FAILED'); process.exit(1); }
  console.log('CONFLICT TESTS OK');
})().catch((e) => { console.error('TEST ERROR', e); process.exit(1); });

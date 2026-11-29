const { io } = require('socket.io-client');
const base = 'http://localhost:4000/api';

async function call(path, opts = {}) {
  const res = await fetch(base + path, { ...opts, headers: { 'Content-Type': 'application/json', ...(opts.headers || {}) } });
  const body = await res.json().catch(() => ({}));
  return { status: res.status, body };
}
async function login(phone) {
  await call('/auth/send-otp', { method: 'POST', body: JSON.stringify({ phone }) });
  const { body } = await call('/auth/verify-otp', { method: 'POST', body: JSON.stringify({ phone, otp: '123456' }) });
  return body;
}
function nextWeekday() {
  const d = new Date();
  d.setDate(d.getDate() + 3);
  while (d.getDay() === 0 || d.getDay() === 6) d.setDate(d.getDate() + 1);
  return d;
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const driver = await login('9123456789');
  const observer = await login('9345678901');
  const host = await login('9876543210');
  const socket = io('http://localhost:4000', { path: '/socket.io', auth: { token: observer.token }, transports: ['websocket'] });
  await new Promise((resolve, reject) => { socket.on('connect', resolve); socket.on('connect_error', reject); });
  socket.emit('join-city', 'Bengaluru');
  const seen = { spot_booked: 0, spot_unlisted: 0, spot_listed: 0 };
  for (const ev of Object.keys(seen)) socket.on(ev, () => seen[ev]++);
  await wait(150);

  const nearby = await call('/spots/nearby?lat=12.9352&lng=77.6245&radius=20');
  const spot = nearby.body.spots.find((s) => s.capacity === 1 && String(s.hostId) === host.user._id);
  if (!spot) throw new Error('No host1 single-capacity spot found');
  const day = nextWeekday();
  const date = `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`;
  const startTime = new Date(`${date}T10:00:00`).toISOString();
  const endTime = new Date(`${date}T14:00:00`).toISOString();

  const walletBefore = (await call('/auth/me', { headers: { Authorization: `Bearer ${driver.token}` } })).body.walletBalance;
  const failedHold = await call('/bookings/hold', { method: 'POST', headers: { Authorization: `Bearer ${driver.token}` }, body: JSON.stringify({ spotId: spot._id, startTime, endTime, type: 'hourly' }) });
  const failed = await call('/bookings/confirm', { method: 'POST', headers: { Authorization: `Bearer ${driver.token}` }, body: JSON.stringify({ bookingId: failedHold.body.booking._id, method: 'wallet', simulate: 'failure' }) });
  const walletAfter = (await call('/auth/me', { headers: { Authorization: `Bearer ${driver.token}` } })).body.walletBalance;
  console.log('simulated failure', failed.status, failed.body.error?.code, 'wallet unchanged', walletBefore === walletAfter);
  if (failed.status !== 402 || walletBefore !== walletAfter) throw new Error('simulate failure broken');
  await call(`/bookings/${failedHold.body.booking._id}/cancel`, { method: 'POST', headers: { Authorization: `Bearer ${driver.token}` }, body: '{}' });

  const hold = await call('/bookings/hold', { method: 'POST', headers: { Authorization: `Bearer ${driver.token}` }, body: JSON.stringify({ spotId: spot._id, startTime, endTime, type: 'hourly' }) });
  const confirmed = await call('/bookings/confirm', { method: 'POST', headers: { Authorization: `Bearer ${driver.token}` }, body: JSON.stringify({ bookingId: hold.body.booking._id, method: 'wallet' }) });
  console.log('confirmed', confirmed.body.booking.status);
  await wait(400);
  console.log('socket observer events', JSON.stringify(seen));
  if (seen.spot_booked < 1 || seen.spot_unlisted < 1) throw new Error('Realtime spot events not received');

  const early = await call(`/bookings/${hold.body.booking._id}/host-early-return`, { method: 'POST', headers: { Authorization: `Bearer ${host.token}` }, body: '{}' });
  console.log('host early return', early.status);
  const checkout = await call(`/bookings/${hold.body.booking._id}/checkout`, { method: 'POST', headers: { Authorization: `Bearer ${driver.token}` }, body: '{}' });
  console.log('early checkout refund', checkout.body.booking.refundAmount, 'host earning', checkout.body.booking.hostEarning);
  await wait(400);
  console.log('socket after checkout', JSON.stringify(seen));
  if (!(checkout.body.booking.refundAmount > 0)) throw new Error('Early return refund missing');
  if (seen.spot_listed < 1) throw new Error('Relist event not received');
  socket.close();
  console.log('REALTIME + FAILURE + EARLY RETURN OK');
  process.exit(0);
})().catch((err) => { console.error('TEST FAILED', err.message); process.exit(1); });

const test = require('node:test');
const assert = require('node:assert/strict');
const { moneyBreakdown, calcRefund, overstayFee } = require('../src/utils');

test('money breakdown uses host-keeps-base model', () => {
  const b = moneyBreakdown(150);
  assert.equal(b.baseAmount, 150);
  assert.equal(b.commission, 18);
  assert.equal(b.gst, 3.24);
  assert.equal(b.totalAmount, 171.24);
  assert.equal(b.hostEarning, 150);
});

test('refund is 100% more than 2 hours before start', () => {
  const start = new Date(Date.now() + 3 * 3600000).toISOString();
  const booking = { totalAmount: 200, status: 'confirmed', type: 'hourly', startTime: start, endTime: start };
  assert.equal(calcRefund(booking), 200);
});

test('refund is 80% less than 2 hours before start', () => {
  const start = new Date(Date.now() + 60 * 60000).toISOString();
  const booking = { totalAmount: 200, status: 'confirmed', type: 'hourly', startTime: start, endTime: start };
  assert.equal(calcRefund(booking), 160);
});

test('no-show refund is 50%', () => {
  const start = new Date(Date.now() - 3600000).toISOString();
  const booking = { totalAmount: 200, status: 'noShow', type: 'hourly', startTime: start, endTime: start };
  assert.equal(calcRefund(booking), 100);
});

test('overstay fee is per 30 minute unit', () => {
  const end = new Date(Date.now() - 45 * 60000).toISOString();
  assert.equal(overstayFee(end), 100);
});

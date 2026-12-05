const test = require('node:test');
const assert = require('node:assert/strict');
const {
  assertSafePaise,
  calcRefundPaise,
  fromPaise,
  moneyBreakdownPaise,
  overstayFeePaise,
  splitRefundPaise,
  toPaise,
} = require('../src/money');

test('paise conversions preserve exact rupee boundaries', () => {
  assert.equal(toPaise(150), 15000);
  assert.equal(toPaise(0.01), 1);
  assert.equal(toPaise(3.24), 324);
  assert.equal(fromPaise(17124), 171.24);
  assert.throws(() => toPaise('not-money'), /finite rupee amount/);
  assert.throws(() => assertSafePaise(1.5), /integer number of paise/);
});

test('paise breakdown uses integer commission and GST', () => {
  assert.deepEqual(moneyBreakdownPaise(15000), {
    baseAmountPaise: 15000,
    commissionPaise: 1800,
    gstPaise: 324,
    totalAmountPaise: 17124,
    hostEarningPaise: 15000,
    baseAmount: 150,
    commission: 18,
    gst: 3.24,
    totalAmount: 171.24,
    hostEarning: 150,
  });
  assert.equal(moneyBreakdownPaise(1).totalAmountPaise, 1);
  assert.equal(moneyBreakdownPaise(12345).commissionPaise, 1481);
  assert.equal(moneyBreakdownPaise(12345).gstPaise, 267);
  assert.equal(moneyBreakdownPaise(12345).totalAmountPaise, 14093);
});

test('refunds are calculated directly in paise', () => {
  const now = Date.now();
  const hourly = (hoursAhead, totalAmountPaise = 20000, status = 'confirmed') => ({
    type: 'hourly',
    status,
    totalAmountPaise,
    startTime: new Date(now + hoursAhead * 3600000).toISOString(),
    endTime: new Date(now + (hoursAhead + 1) * 3600000).toISOString(),
  });
  assert.equal(calcRefundPaise(hourly(3), now), 20000);
  assert.equal(calcRefundPaise(hourly(1), now), 16000);
  assert.equal(calcRefundPaise(hourly(-1, 20000, 'noShow'), now), 10000);
  const monthly = {
    type: 'monthly',
    status: 'confirmed',
    totalAmountPaise: 300000,
    startTime: new Date(now - 10 * 86400000).toISOString(),
    endTime: new Date(now + 20 * 86400000).toISOString(),
  };
  assert.equal(calcRefundPaise(monthly, now), 200000);
});

test('refund allocation is exact and overstay is unit-based', () => {
  assert.deepEqual(splitRefundPaise(2000, 1000, 500, 100), {
    hostPayable: 1000,
    platformRevenue: 900,
    gstPayable: 100,
  });
  const end = new Date(Date.now() - 45 * 60000).toISOString();
  assert.equal(overstayFeePaise(end), 10000);
  assert.equal(overstayFeePaise(new Date(Date.now() + 60000).toISOString()), 0);
});

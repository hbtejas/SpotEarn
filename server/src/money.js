const config = require('./config');

const MAX_SAFE_PAISE = Number.MAX_SAFE_INTEGER;

function assertSafePaise(value, field = 'paise', { allowNegative = false } = {}) {
  if (!Number.isSafeInteger(value)) throw new TypeError(`${field} must be a safe integer number of paise`);
  if (!allowNegative && value < 0) throw new RangeError(`${field} cannot be negative`);
  if (Math.abs(value) > MAX_SAFE_PAISE) throw new RangeError(`${field} exceeds the safe paise range`);
  return value;
}

function toPaise(rupees, field = 'amount') {
  const value = Number(rupees);
  if (!Number.isFinite(value)) throw new TypeError(`${field} must be a finite rupee amount`);
  return assertSafePaise(Math.round(value * 100), field);
}

function fromPaise(paise) {
  return assertSafePaise(paise) / 100;
}

function valuePaise(document, field) {
  const paiseField = `${field}Paise`;
  const paise = document?.[paiseField];
  if (paise !== undefined && paise !== null) return assertSafePaise(paise, paiseField);
  return toPaise(document?.[field] || 0, field);
}

function moneyBreakdownPaise(basePaise) {
  const base = assertSafePaise(basePaise, 'basePaise');
  const commission = Math.round((base * config.platformCommissionBps) / 10000);
  const gst = Math.round((commission * config.gstBps) / 10000);
  const total = base + commission + gst;
  assertSafePaise(commission, 'commissionPaise');
  assertSafePaise(gst, 'gstPaise');
  assertSafePaise(total, 'totalAmountPaise');
  return {
    baseAmountPaise: base,
    commissionPaise: commission,
    gstPaise: gst,
    totalAmountPaise: total,
    hostEarningPaise: base,
    baseAmount: fromPaise(base),
    commission: fromPaise(commission),
    gst: fromPaise(gst),
    totalAmount: fromPaise(total),
    hostEarning: fromPaise(base),
  };
}

function moneyBreakdown(baseRupees) {
  const paise = moneyBreakdownPaise(toPaise(baseRupees, 'baseAmount'));
  return {
    baseAmount: fromPaise(paise.baseAmountPaise),
    commission: fromPaise(paise.commissionPaise),
    gst: fromPaise(paise.gstPaise),
    totalAmount: fromPaise(paise.totalAmountPaise),
    hostEarning: fromPaise(paise.hostEarningPaise),
    ...paise,
  };
}

function calcRefundPaise(booking, now = Date.now()) {
  const total = valuePaise(booking, 'totalAmount');
  if (booking.type === 'monthly') {
    const start = new Date(booking.startTime).getTime();
    const end = new Date(booking.endTime).getTime();
    const totalDays = Math.max(1, Math.round((end - start) / 86400000));
    const usedDays = Math.max(0, Math.floor((now - start) / 86400000));
    return Math.round((total * Math.max(0, totalDays - usedDays)) / totalDays);
  }
  let parts;
  if (booking.status === 'noShow') parts = 5000;
  else {
    const start = new Date(booking.startTime).getTime();
    const minsToStart = (start - now) / 60000;
    parts = minsToStart > config.cancelFullRefundMinutes ? 10000 : 8000;
  }
  return Math.round((total * parts) / 10000);
}

function calcRefund(booking, now = Date.now()) {
  return fromPaise(calcRefundPaise(booking, now));
}

function overstayFeePaise(endTime, now = Date.now()) {
  const extra = Math.max(0, now - new Date(endTime).getTime());
  const units = Math.ceil(extra / (config.overstayUnitMinutes * 60 * 1000));
  const fee = units * config.overstayUnitPaise;
  return assertSafePaise(fee, 'overstayFeePaise');
}

function overstayFee(endTime, now = Date.now()) {
  return fromPaise(overstayFeePaise(endTime, now));
}

function splitRefundPaise(refundPaise, hostEarningPaise, commissionPaise, gstPaise) {
  let remaining = assertSafePaise(refundPaise, 'refundPaise');
  const host = Math.min(assertSafePaise(hostEarningPaise, 'hostEarningPaise'), remaining);
  remaining -= host;
  const commission = Math.min(assertSafePaise(commissionPaise, 'commissionPaise'), remaining);
  remaining -= commission;
  const gst = Math.min(assertSafePaise(gstPaise, 'gstPaise'), remaining);
  remaining -= gst;
  return { hostPayable: host, platformRevenue: commission + remaining, gstPayable: gst };
}

function syncPaisePair(document, paiseField, rupeeField) {
  const paise = document?.[paiseField];
  const rupees = document?.[rupeeField];
  const hasPaise = paise !== undefined && paise !== null;
  const hasRupees = rupees !== undefined && rupees !== null;
  if (hasPaise) {
    assertSafePaise(paise, paiseField);
    document[rupeeField] = fromPaise(paise);
  } else if (hasRupees) {
    document[paiseField] = toPaise(rupees, rupeeField);
  }
}

function syncMoneyDocument(document, pairs) {
  for (const [paiseField, rupeeField] of pairs) syncPaisePair(document, paiseField, rupeeField);
}

module.exports = {
  MAX_SAFE_PAISE,
  assertSafePaise,
  toPaise,
  fromPaise,
  valuePaise,
  moneyBreakdownPaise,
  moneyBreakdown,
  calcRefundPaise,
  calcRefund,
  overstayFeePaise,
  overstayFee,
  splitRefundPaise,
  syncPaisePair,
  syncMoneyDocument,
};

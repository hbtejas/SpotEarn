const config = require('./config');
const crypto = require('crypto');

const RUPEE = (n) => Math.round((Number(n) || 0) * 100) / 100;

function moneyBreakdown(base) {
  const b = RUPEE(base);
  const commission = RUPEE(Math.round(b * config.platformCommissionRate * 100) / 100);
  const gst = RUPEE(Math.round(commission * config.gstRate * 100) / 100);
  const total = RUPEE(b + commission + gst);
  return { baseAmount: b, commission, gst, totalAmount: total, hostEarning: b };
}

function calcRefund(booking, now = Date.now()) {
  const start = new Date(booking.startTime).getTime();
  const minsToStart = (start - now) / 60000;
  let percent = 0;
  if (booking.status === 'noShow') percent = 0.5;
  else if (minsToStart > config.cancelFullRefundMinutes) percent = 1;
  else percent = 0.8;
  if (booking.type === 'monthly') {
    const totalDays = Math.max(1, Math.round((new Date(booking.endTime) - new Date(booking.startTime)) / 86400000));
    const usedDays = Math.max(0, Math.floor((now - new Date(booking.startTime).getTime()) / 86400000));
    percent = Math.max(0, (totalDays - usedDays) / totalDays);
  }
  return RUPEE(booking.totalAmount * percent);
}

function overstayFee(endTime, now = Date.now()) {
  const extra = Math.max(0, now - new Date(endTime).getTime());
  const units = Math.ceil(extra / (config.overstayUnitMinutes * 60 * 1000));
  return units * config.overstayUnitRupees;
}

function maskPhone(phone) {
  const s = String(phone || '');
  return s.length >= 10 ? `+91 ${s.slice(-10, -5)}****${s.slice(-5)}` : 'verified host';
}

function randomDigits(len) {
  let s = '';
  for (let i = 0; i < len; i++) s += Math.floor(Math.random() * 10);
  return s;
}

function tokenFor() {
  return crypto.randomBytes(24).toString('hex');
}

function haversine(lat1, lon1, lat2, lon2) {
  const R = 6371;
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function timeStr(date) {
  return new Date(date).toISOString().slice(11, 16);
}

function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

module.exports = {
  config, RUPEE, moneyBreakdown, calcRefund, overstayFee, maskPhone,
  randomDigits, tokenFor, haversine, timeStr, escapeRegex,
};

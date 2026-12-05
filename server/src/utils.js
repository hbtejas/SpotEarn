const config = require('./config');
const crypto = require('crypto');
const money = require('./money');

const RUPEE = (n) => money.fromPaise(money.toPaise(Number(n) || 0));

function moneyBreakdown(base) {
  return money.moneyBreakdown(base);
}

function calcRefund(booking, now = Date.now()) {
  return money.calcRefund(booking, now);
}

function overstayFee(endTime, now = Date.now()) {
  return money.overstayFee(endTime, now);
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

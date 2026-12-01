const fs = require('fs');
const path = require('path');
const { connect, close } = require('../db');
const { User, Spot, Booking, Payment, Payout, Dispute, LedgerEntry } = require('../models');
const { fromPaise, toPaise, valuePaise } = require('../money');

const MODEL_CONFIGS = [
  ['User', User, [['walletBalancePaise', 'walletBalance']]],
  ['Spot', Spot, [
    ['pricePerHourPaise', 'pricePerHour'],
    ['pricePerDayPaise', 'pricePerDay'],
    ['pricePerMonthPaise', 'pricePerMonth'],
  ]],
  ['Booking', Booking, [
    ['baseAmountPaise', 'baseAmount'],
    ['commissionPaise', 'commission'],
    ['gstPaise', 'gst'],
    ['totalAmountPaise', 'totalAmount'],
    ['hostEarningPaise', 'hostEarning'],
    ['overstayAmountPaise', 'overstayAmount'],
    ['overstayUnpaidPaise', 'overstayUnpaid'],
    ['refundAmountPaise', 'refundAmount'],
  ]],
  ['Payment', Payment, [
    ['amountPaise', 'amount'],
    ['refundedAmountPaise', 'refundedAmount'],
  ]],
  ['Payout', Payout, [['amountPaise', 'amount']]],
  ['Dispute', Dispute, [['refundAmountPaise', 'refundAmount']]],
  ['LedgerEntry', LedgerEntry, [
    ['debitPaise', 'debit'],
    ['creditPaise', 'credit'],
  ]],
];

function hasValue(value) {
  return value !== undefined && value !== null;
}

function pairState(document, paiseField, rupeeField) {
  const hasPaise = hasValue(document[paiseField]);
  const hasRupees = hasValue(document[rupeeField]);
  if (!hasPaise && !hasRupees) return { skip: true, patch: {} };
  if (hasPaise) {
    const paise = document[paiseField];
    if (!Number.isSafeInteger(paise) || paise < 0) {
      return { mismatch: `${paiseField}=${paise} is not a safe non-negative integer`, patch: {} };
    }
    if (hasRupees && toPaise(document[rupeeField], rupeeField) !== paise) {
      return { mismatch: `${rupeeField}=${document[rupeeField]} does not equal ${paiseField}=${paise}`, patch: {} };
    }
    return { skip: false, patch: hasRupees ? {} : { [rupeeField]: fromPaise(paise) } };
  }
  return { skip: false, patch: { [paiseField]: toPaise(document[rupeeField], rupeeField) } };
}

function docPatch(document, pairs, withExpected = false) {
  const patch = {};
  const mismatches = [];
  for (const [paiseField, rupeeField] of pairs) {
    const state = pairState(document, paiseField, rupeeField);
    if (state.skip) continue;
    if (state.mismatch) mismatches.push(state.mismatch);
    else Object.assign(patch, state.patch);
  }
  if (withExpected) {
    const effectiveAmountPaise = patch.amountPaise ?? document.amountPaise;
    if (document.expectedAmountPaise == null && effectiveAmountPaise != null) {
      patch.expectedAmountPaise = effectiveAmountPaise;
    }
  }
  return { patch, mismatches };
}

async function scanModel(name, model, pairs) {
  const stats = { scanned: 0, patched: 0, alreadyValid: 0 };
  const mismatches = [];
  for await (const document of model.find({}).lean().cursor()) {
    stats.scanned += 1;
    const { patch, mismatches: found } = docPatch(document, pairs, name === 'Payment');
    if (found.length) mismatches.push(...found.map((message) => `${name}:${document._id}: ${message}`));
    if (Object.keys(patch).length) stats.patched += 1;
    else if (!found.length) stats.alreadyValid += 1;
  }
  return { stats, mismatches };
}

async function applyModel(name, model, pairs, batchSize) {
  let updated = 0;
  let batch = [];
  for await (const document of model.find({}).lean().cursor()) {
    const { patch } = docPatch(document, pairs, name === 'Payment');
    if (Object.keys(patch).length) {
      batch.push({ updateOne: { filter: { _id: document._id }, update: { $set: patch } } });
      if (batch.length >= batchSize) {
        const result = await model.bulkWrite(batch, { ordered: false });
        updated += result.modifiedCount || 0;
        batch = [];
      }
    }
  }
  if (batch.length) {
    const result = await model.bulkWrite(batch, { ordered: false });
    updated += result.modifiedCount || 0;
  }
  return updated;
}

async function duplicateEscrows() {
  return Payment.aggregate([
    { $match: { status: 'escrow', bookingId: { $ne: null } } },
    { $group: { _id: '$bookingId', count: { $sum: 1 } } },
    { $match: { count: { $gt: 1 } } },
    { $limit: 50 },
  ]);
}

async function verify() {
  const bookingMismatches = [];
  for await (const booking of Booking.find({}).lean().cursor()) {
    const base = valuePaise(booking, 'baseAmount');
    const commission = valuePaise(booking, 'commission');
    const gst = valuePaise(booking, 'gst');
    const total = valuePaise(booking, 'totalAmount');
    if (base + commission + gst !== total) {
      bookingMismatches.push({ bookingId: String(booking._id), base, commission, gst, total });
    }
  }

  const ledgerTotals = new Map();
  for await (const entry of LedgerEntry.find({}).lean().cursor()) {
    const current = ledgerTotals.get(entry.transactionId) || { debit: 0, credit: 0 };
    current.debit += valuePaise(entry, 'debit');
    current.credit += valuePaise(entry, 'credit');
    ledgerTotals.set(entry.transactionId, current);
  }
  const ledgerMismatches = [...ledgerTotals.entries()]
    .filter(([, totals]) => totals.debit !== totals.credit)
    .slice(0, 50)
    .map(([transactionId, totals]) => ({ transactionId, ...totals }));

  return {
    bookingMismatches: bookingMismatches.slice(0, 50),
    bookingMismatchCount: bookingMismatches.length,
    ledgerMismatches,
    ledgerMismatchCount: ledgerTotals.size - [...ledgerTotals.values()].filter((totals) => totals.debit === totals.credit).length,
  };
}

async function migrateMoney({ apply = false, batchSize = 500, logger = console } = {}) {
  const models = {};
  const mismatches = [];
  for (const [name, model, pairs] of MODEL_CONFIGS) {
    const result = await scanModel(name, model, pairs);
    models[name] = result.stats;
    mismatches.push(...result.mismatches);
  }
  const duplicates = await duplicateEscrows();
  const verification = await verify();

  const report = {
    applied: false,
    applyRequested: apply,
    models,
    mismatches,
    duplicateEscrows: duplicates,
    verification,
  };

  if (mismatches.length) {
    logger.error(`[money-migration] ${mismatches.length} mismatches found; no data changed`);
    return report;
  }
  if (apply && duplicates.length) {
    throw new Error(`[money-migration] ${duplicates.length} bookings have duplicate escrow payments`);
  }
  if (!apply) {
    logger.log(`[money-migration] dry run: ${JSON.stringify(models)}`);
    return report;
  }

  for (const [name, model, pairs] of MODEL_CONFIGS) {
    const updated = await applyModel(name, model, pairs, batchSize);
    models[name].updated = updated;
    logger.log(`[money-migration] ${name}: scanned=${models[name].scanned} updated=${updated}`);
  }
  report.applied = true;
  report.verification = await verify();
  return report;
}

async function main() {
  const apply = process.argv.includes('--apply');
  const confirm = process.argv.includes('--confirm');
  const reportArg = process.argv.find((arg) => arg.startsWith('--report='));
  if (apply && !confirm) {
    console.error('[money-migration] refusing to apply without --confirm');
    process.exitCode = 1;
    return;
  }
  await connect();
  try {
    const report = await migrateMoney({ apply });
    report.generatedAt = new Date().toISOString();
    report.nodeEnv = process.env.NODE_ENV || 'development';
    if (reportArg) {
      const reportPath = path.resolve(reportArg.slice('--report='.length));
      fs.mkdirSync(path.dirname(reportPath), { recursive: true });
      fs.writeFileSync(reportPath, JSON.stringify(report, null, 2));
      console.log(`[money-migration] report written to ${reportPath}`);
    }
    if (report.mismatches.length || report.verification.bookingMismatchCount || report.verification.ledgerMismatchCount || report.duplicateEscrows.length) {
      console.error(JSON.stringify(report, null, 2));
      process.exitCode = 1;
    } else {
      console.log(JSON.stringify(report, null, 2));
    }
  } finally {
    await close();
  }
}

if (require.main === module) {
  main().catch((error) => {
    console.error('[money-migration] failed', error);
    process.exit(1);
  });
}

module.exports = { migrateMoney, MODEL_CONFIGS };

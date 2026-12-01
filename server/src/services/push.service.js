const config = require('../config');
const PushSubscription = require('../models/push');
const { log } = require('../logging');

let webPush = null;
try {
  webPush = require('web-push');
  if (config.webPush.publicKey && config.webPush.privateKey && config.webPush.subject) {
    webPush.setVapidDetails(config.webPush.subject, config.webPush.publicKey, config.webPush.privateKey);
  }
} catch {
  webPush = null;
}

function enabled() {
  return Boolean(webPush && config.webPush.publicKey && config.webPush.privateKey);
}

function capabilities() {
  return { enabled: enabled(), publicKey: config.webPush.publicKey || null };
}

async function subscribe(userId, { endpoint, keys, device }) {
  if (!enabled()) throw Object.assign(new Error('Web push is not configured'), { status: 503, code: 'PUSH_UNAVAILABLE' });
  return PushSubscription.findOneAndUpdate(
    { endpoint },
    { $set: { userId, keys, device: device || 'web', lastUsedAt: new Date() } },
    { upsert: true, new: true }
  );
}

async function unsubscribe(userId, endpoint) {
  await PushSubscription.deleteOne({ userId, endpoint });
  return { unsubscribed: true };
}

async function sendToUser(userId, notification) {
  if (!enabled()) return { sent: 0, enabled: false };
  const subscriptions = await PushSubscription.find({ userId });
  if (!subscriptions.length) return { sent: 0, enabled: true };
  const payload = JSON.stringify({
    title: notification.title || 'SpotEarn',
    body: notification.body || '',
    url: notification.url || '/app',
    type: notification.type || 'info',
  });
  let sent = 0;
  for (const subscription of subscriptions) {
    try {
      await webPush.sendNotification({
        endpoint: subscription.endpoint,
        keys: { p256dh: subscription.keys.p256dh, auth: subscription.keys.auth },
      }, payload);
      await PushSubscription.updateOne({ _id: subscription._id }, { $set: { lastUsedAt: new Date() } });
      sent += 1;
    } catch (error) {
      if (error.statusCode === 404 || error.statusCode === 410) {
        await PushSubscription.deleteOne({ _id: subscription._id });
      } else {
        log('warn', 'push.sendFailed', { userId: String(userId), message: error.message });
      }
    }
  }
  return { sent, enabled: true };
}

module.exports = { enabled, capabilities, subscribe, unsubscribe, sendToUser };

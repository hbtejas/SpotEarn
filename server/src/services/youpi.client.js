const crypto = require('crypto');
const config = require('../config');

class YoupiError extends Error {
  constructor(message, status = 502, code = 'YOUPI_ERROR', details = null) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

function mockPayment(orderId, amount) {
  return {
    paymentId: `mock-${orderId}`,
    orderId,
    amount: Number(amount).toFixed(2),
    amountPaise: String(Math.round(Number(amount) * 100)),
    currency: 'INR',
    status: 'ACTIVE',
    queuePosition: 0,
    checkoutUrl: `${config.youpi.checkoutUrl}/checkout/mock-${orderId}`,
  };
}

async function request(path, options = {}) {
  if (!config.youpi.enabled && !config.youpi.mock) throw new YoupiError('YouPI payments are disabled', 503, 'YOUPI_DISABLED');
  if (config.youpi.mock) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), config.youpi.timeoutMs);
  try {
    const response = await fetch(`${config.youpi.apiUrl}${path}`, {
      ...options,
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        ...(config.youpi.merchantId ? { 'X-Merchant-Id': config.youpi.merchantId } : {}),
        ...(options.headers || {}),
      },
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw new YoupiError(body.error || body.message || 'YouPI request failed', response.status, body.code || 'YOUPI_REQUEST_FAILED', body);
    return body;
  } catch (error) {
    if (error instanceof YoupiError) throw error;
    throw new YoupiError(error.name === 'AbortError' ? 'YouPI request timed out' : 'YouPI is unavailable', 502, 'YOUPI_UNAVAILABLE');
  } finally {
    clearTimeout(timer);
  }
}

async function createPayment(payload) {
  if (config.youpi.mock) return mockPayment(payload.orderId, payload.amount);
  return request('/api/v1/payments', {
    method: 'POST',
    headers: { 'Idempotency-Key': `spotearn-${payload.orderId}` },
    body: JSON.stringify(payload),
  });
}

async function getPayment(paymentId) {
  if (config.youpi.mock) {
    const orderId = paymentId.replace(/^mock-/, '');
    return {
      paymentId,
      orderId,
      amount: '0.00',
      amountPaise: '0',
      currency: 'INR',
      status: 'SUCCESS',
      method: 'UPI',
      verificationLevel: 2,
      completedAt: new Date().toISOString(),
    };
  }
  return request(`/api/v1/payments/${encodeURIComponent(paymentId)}`);
}

async function cancelPayment(paymentId) {
  if (config.youpi.mock) return { success: true, status: 'CANCELLED', paymentId };
  return request(`/api/v1/checkout/${encodeURIComponent(paymentId)}/cancel`, { method: 'POST', body: '{}' });
}

function sign(secret, value) {
  return `sha256=${crypto.createHmac('sha256', secret).update(value).digest('hex')}`;
}

function safeEqual(a, b) {
  const left = Buffer.from(String(a || ''));
  const right = Buffer.from(String(b || ''));
  return left.length === right.length && crypto.timingSafeEqual(left, right);
}

module.exports = { YoupiError, createPayment, getPayment, cancelPayment, sign, safeEqual };

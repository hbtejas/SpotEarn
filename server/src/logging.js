const config = require('./config');

let sentry = null;
const counters = new Map();

function safeString(value) {
  try { return String(value); } catch { return '[unprintable]'; }
}

function increment(name, value = 1) {
  counters.set(name, (counters.get(name) || 0) + value);
}

function log(level, event, fields = {}) {
  const entry = {
    ts: new Date().toISOString(),
    level,
    event,
    env: config.nodeEnv,
    requestId: fields.requestId,
    ...fields,
  };
  delete entry.requestId;
  if (fields.requestId) entry.requestId = fields.requestId;
  const line = JSON.stringify(entry, (key, value) => (typeof value === 'bigint' ? safeString(value) : value));
  if (level === 'error') console.error(line);
  else console.log(line);
}

function requestLogger(req, res, next) {
  const started = Date.now();
  res.on('finish', () => {
    const durationMs = Date.now() - started;
    increment('http.requests');
    if (res.statusCode >= 500) increment('http.serverErrors');
    log(res.statusCode >= 500 ? 'error' : 'info', 'http.request', {
      requestId: req.id,
      method: req.method,
      path: req.path,
      status: res.statusCode,
      durationMs,
    });
  });
  next();
}

function captureError(error, req = null) {
  increment('errors');
  log('error', 'server.error', {
    requestId: req?.id,
    name: error?.name,
    code: error?.code,
    message: safeString(error?.message || error),
    path: req?.path,
  });
  if (sentry?.captureException) sentry.captureException(error, { extra: { requestId: req?.id, path: req?.path } });
}

function initObservability() {
  if (config.sentryDsn) {
    try {
      const mod = require('@sentry/node');
      mod.init({ dsn: config.sentryDsn, environment: config.nodeEnv, tracesSampleRate: 0.1 });
      sentry = mod;
      log('info', 'observability.sentry', { enabled: true });
    } catch {
      log('warn', 'observability.sentry', { enabled: false, reason: '@sentry/node is not installed' });
    }
  }
  if (config.otelEndpoint) log('info', 'observability.otel', { enabled: true, endpointConfigured: true });
  return { sentry: Boolean(sentry), otel: Boolean(config.otelEndpoint) };
}

function snapshot() {
  return Object.fromEntries(counters);
}

module.exports = { log, requestLogger, captureError, initObservability, snapshot, increment };

function sanitize(value) {
  if (Array.isArray(value)) return value.map(sanitize);
  if (!value || typeof value !== 'object') return value;
  const clean = {};
  for (const [key, child] of Object.entries(value)) {
    if (key.startsWith('$') || key.includes('.')) continue;
    clean[key] = sanitize(child);
  }
  return clean;
}

function sanitizeRequest(req, res, next) {
  if (req.body && typeof req.body === 'object') req.body = sanitize(req.body);
  if (req.params && typeof req.params === 'object') req.params = sanitize(req.params);
  next();
}

module.exports = { sanitize, sanitizeRequest };

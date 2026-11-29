const { AuditEvent } = require('../models');

async function recordAudit(req, action, resourceType, resourceId, before = null, after = null, meta = null) {
  return AuditEvent.create({
    actorId: req.user?.userId,
    action,
    resourceType,
    resourceId: resourceId ? String(resourceId) : undefined,
    before,
    after,
    ip: req.ip,
    userAgent: String(req.headers['user-agent'] || '').slice(0, 300),
    meta,
  });
}

module.exports = { recordAudit };

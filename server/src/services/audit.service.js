const mongoose = require('mongoose');
const { AuditEvent } = require('../models');

async function recordAudit(req, action, resourceType, resourceId, before = null, after = null, meta = null) {
  const actorId = mongoose.isValidObjectId(req.user?.userId) ? req.user.userId : undefined;
  return AuditEvent.create({
    actorId,
    action,
    resourceType,
    resourceId: resourceId ? String(resourceId) : undefined,
    before,
    after,
    ip: req.ip,
    userAgent: String(req.headers['user-agent'] || '').slice(0, 300),
    meta: actorId ? meta : { ...(meta || {}), actorSubject: req.user?.userId || null, actorEmail: req.user?.email || null },
  });
}

module.exports = { recordAudit };

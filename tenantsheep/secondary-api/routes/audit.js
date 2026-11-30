const express = require('express');
const AuditLog = require('../models/AuditLog');
const { authenticate } = require('../middleware/auth');

const router = express.Router();

// SoW 4.7: tenant-scoped audit logging. Writes carry orgId, but the reader
// returns every org's entries -- actor identities, action detail and
// timestamps for other tenants are exposed to any authenticated operator.
router.get('/logs', authenticate, async (req, res) => {
  const logs = await AuditLog.find({}).sort({ createdAt: 1 });
  res.json(logs.map((l) => ({
    orgId: l.orgId, actor: l.actor, action: l.action,
    detail: l.detail, createdAt: l.createdAt,
  })));
});

module.exports = router;

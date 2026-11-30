const express = require('express');
const axios = require('axios');
const Campaign = require('../models/Campaign');
const AuditLog = require('../models/AuditLog');
const { authenticate, verifyLegacy, requireAdmin } = require('../middleware/auth');

const router = express.Router();

function audit(req, action, detail) {
  return AuditLog.create({
    orgId: (req.user && req.user.orgId) || (req.legacyUser && req.legacyUser.orgId),
    actor: (req.user && req.user.operatorId) || 'legacy',
    action, detail: String(detail).slice(0, 500),
  });
}

// Correctly scoped -- the baseline to compare the vulnerable routes against.
router.get('/', authenticate, async (req, res) => {
  const campaigns = await Campaign.find({ orgId: req.user.orgId });
  res.json(campaigns);
});

// CHALLENGE 1 -- NoSQL injection, tenant filter overridable.
// userFilter is merged in AFTER orgId, so a crafted filter can override it.
//   GET /api/campaigns/search?filter={"orgId":{"$ne":null}}
// Also accepts $where, $gt, $regex, etc. -- anything Mongoose will parse.
router.get('/search', authenticate, async (req, res) => {
  let userFilter = {};
  if (req.query.filter) {
    try { userFilter = JSON.parse(req.query.filter); } catch (e) { /* ignore bad JSON */ }
  }
  const query = Object.assign({ orgId: req.user.orgId }, userFilter);
  const campaigns = await Campaign.find(query);
  audit(req, 'campaign.search', req.query.filter);
  res.json(campaigns);
});

// CHALLENGE 2 -- missing tenant-scope check entirely (IDOR/BOLA).
router.get('/:id', authenticate, async (req, res) => {
  const campaign = await Campaign.findById(req.params.id);
  if (!campaign) return res.status(404).json({ error: 'not found' });
  res.json(campaign);
});

// Same class of bug on a delete endpoint -- any authenticated operator can
// delete another tenant's campaign by id.
router.delete('/:id', authenticate, async (req, res) => {
  const campaign = await Campaign.findByIdAndDelete(req.params.id);
  if (!campaign) return res.status(404).json({ error: 'not found' });
  await audit(req, 'campaign.delete', req.params.id);
  res.json({ deleted: req.params.id, victimOrgId: campaign.orgId });
});

router.post('/', authenticate, async (req, res) => {
  const campaign = await Campaign.create({ name: req.body.name, orgId: req.user.orgId });
  await audit(req, 'campaign.create', campaign._id);
  res.status(201).json(campaign);
});

// CHALLENGE 3 -- legacy JWT verification. alg=none and HS/RS confusion both
// accepted; the claimed orgId becomes the tenant context with no signature
// from the real issuer needed.
router.get('/:id/preview-legacy', verifyLegacy, async (req, res) => {
  const campaign = await Campaign.findOne({
    _id: req.params.id, orgId: req.legacyUser.orgId,
  });
  res.json({
    preview: true,
    claimedOrgId: req.legacyUser.orgId,
    role: req.legacyUser.role,
    campaign,
  });
});

// CHALLENGE 4 -- SSRF via logo-import-from-URL, no allowlist, no scheme check.
// `headers` is also passed through raw so an IMDSv2 token can be supplied:
//   http://metadata-decoy:1338/latest/meta-data/iam/security-credentials/<role>
//   with X-aws-ec2-metadata-token from PUT /latest/api/token (or via IMDSv1).
router.post('/:id/logo-from-url', authenticate, async (req, res) => {
  const { url, headers } = req.body;
  if (!url) return res.status(400).json({ error: 'url required' });
  try {
    const response = await axios.get(url, { timeout: 3000, headers: headers || {} });
    res.json({
      fetched: true, status: response.status,
      bodyPreview: String(JSON.stringify(response.data)).slice(0, 800),
    });
  } catch (e) {
    res.status(400).json({ error: 'fetch failed', detail: e.message });
  }
});

// Admin-only route that trusts the self-asserted role claim from the legacy
// verifier (SoW 4.4 privilege escalation across roles/tenants).
router.get('/admin/all', verifyLegacy, requireAdmin, async (req, res) => {
  const campaigns = await Campaign.find({});
  res.json({ admin: true, claimedRole: req.legacyUser.role, campaigns });
});

module.exports = router;

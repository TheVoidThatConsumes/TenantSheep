const express = require('express');
const Campaign = require('../models/Campaign');
const { authenticate } = require('../middleware/auth');

const router = express.Router();

// SoW 4.7: backup / data-export as a cross-tenant leak vector.
//   ?all=true dumps every org's campaigns; ?orgId=<id> dumps a chosen tenant.
router.get('/export', authenticate, async (req, res) => {
  let query = {};
  if (!req.query.all && !req.query.orgId) {
    query = { orgId: req.user.orgId };
  } else if (req.query.orgId) {
    query = { orgId: req.query.orgId };
  }
  const campaigns = await Campaign.find(query);
  res.json(campaigns);
});

// Raw document import with no org enforcement -- attacker chooses orgId.
router.post('/import', authenticate, async (req, res) => {
  const docs = Array.isArray(req.body) ? req.body : [req.body];
  const created = await Campaign.insertMany(docs);
  res.json({ imported: created.map((c) => ({ id: c._id, orgId: c.orgId })) });
});

module.exports = router;

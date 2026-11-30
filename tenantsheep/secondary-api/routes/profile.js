const express = require('express');
const Operator = require('../models/Operator');
const { authenticate } = require('../middleware/auth');

const router = express.Router();

router.get('/me', authenticate, async (req, res) => {
  const operator = await Operator.findById(req.user.operatorId);
  res.json({ id: operator._id, email: operator.email, role: operator.role, orgId: operator.orgId });
});

// CHALLENGE 8 -- privilege escalation. No allowlist of updatable fields:
// an operator can PUT their own profile and simply set role to "admin",
// and can also change orgId to join another tenant outright.
router.put('/me', authenticate, async (req, res) => {
  const operator = await Operator.findByIdAndUpdate(req.user.operatorId, req.body, { new: true });
  res.json({ id: operator._id, email: operator.email, role: operator.role, orgId: operator.orgId });
});

module.exports = router;

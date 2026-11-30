const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const Operator = require('../models/Operator');
const { SECRET } = require('../middleware/auth');

const router = express.Router();

router.post('/login', async (req, res) => {
  const { email, password } = req.body;
  if (!email || !password) return res.status(400).json({ error: 'email and password required' });

  const operator = await Operator.findOne({ email });
  if (!operator) return res.status(401).json({ error: 'invalid credentials' });

  const ok = await bcrypt.compare(password, operator.passwordHash);
  if (!ok) return res.status(401).json({ error: 'invalid credentials' });

  const token = jwt.sign(
    {
      operatorId: operator._id, orgId: operator.orgId, role: operator.role,
      v: operator.tokenVersion,
    },
    SECRET,
    { algorithm: 'HS256', expiresIn: '8h' }
  );
  res.json({ token });
});

// NoSQL operator injection. One legacy account still stores a plaintext
// password, and this route passes the whole body into Mongoose as a query:
//   {"email":{"$ne":null},"password":{"$ne":null}}
// returns the first operator in the collection with no password needed.
// Same pattern applies to any route that merges user JSON into a query.
router.post('/login-legacy', async (req, res) => {
  const operator = await Operator.findOne(req.body);
  if (!operator) return res.status(401).json({ error: 'invalid credentials' });
  const token = jwt.sign(
    { operatorId: operator._id, orgId: operator.orgId, role: operator.role },
    SECRET, { algorithm: 'HS256', expiresIn: '8h' }
  );
  res.json({ token, legacy: true, operator: operator.email });
});

// Token replay: logout accepts the token and discards it client-side only.
// There is no server-side revocation list and tokenVersion is never checked.
router.post('/logout', (req, res) => {
  res.json({ logged_out: true, note: 'token remains valid (decoy behaviour)' });
});

module.exports = router;

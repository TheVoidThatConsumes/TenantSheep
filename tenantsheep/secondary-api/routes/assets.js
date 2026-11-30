const express = require('express');
const path = require('path');
const fs = require('fs');
const { authenticate } = require('../middleware/auth');

const router = express.Router();
const ASSET_ROOT = path.join(__dirname, '..', 'sample-assets');

// CHALLENGE 5 -- path traversal. filename is never sanitized or contained.
//   GET /api/assets/download?file=../secret.txt
// The same primitive reaches the process working directory and its secrets:
//   GET /api/assets/download?file=../.env
//   GET /api/assets/download?file=../credentials
//   GET /api/assets/download?file=../../etc/hostname
router.get('/download', authenticate, (req, res) => {
  const filename = req.query.file;
  if (!filename) return res.status(400).json({ error: 'file required' });

  const target = path.join(ASSET_ROOT, filename); // BUG: no basename(), no containment check
  fs.readFile(target, (err, data) => {
    if (err) return res.status(404).json({ error: 'not found' });
    res.type('application/octet-stream').send(data);
  });
});

// Explicit environment/config read through a "diagnostic export" endpoint.
// Unauthenticated in staging, unlike the traversal route above.
router.get('/debug-env', (req, res) => {
  const keys = [
    'MONGO_URI', 'JWT_SECRET', 'AWS_ACCESS_KEY_ID', 'AWS_SECRET_ACCESS_KEY',
    'AWS_CONTAINER_CREDENTIALS_RELATIVE_URI', 'IMDS_ENDPOINT', 'DEPLOY_MODE',
    'MINIO_ACCESS_KEY', 'MINIO_SECRET_KEY',
  ];
  res.json(Object.fromEntries(keys.map((k) => [k, process.env[k]])));
});

module.exports = router;

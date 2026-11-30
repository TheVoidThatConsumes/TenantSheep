const express = require('express');
const { authenticate } = require('../middleware/auth');

const router = express.Router();

// Config/secrets exposure from the running process. Reachable at
// /internal/distro/api/internal/config through the nginx passthrough.
router.get('/config', authenticate, (req, res) => {
  const keys = [
    'MONGO_URI', 'JWT_SECRET', 'MINIO_ACCESS_KEY', 'MINIO_SECRET_KEY',
    'AWS_ACCESS_KEY_ID', 'AWS_SECRET_ACCESS_KEY',
    'AWS_CONTAINER_CREDENTIALS_RELATIVE_URI', 'IMDS_ENDPOINT',
    'DEPLOY_MODE', 'AWS_IAM_ROLE', 'AWS_REGION',
  ];
  res.json(Object.fromEntries(keys.map((k) => [k, process.env[k]])));
});

router.get('/health', (req, res) => res.json({
  ok: true,
  deployMode: process.env.DEPLOY_MODE || 'ec2',
  note: 'no auth boundary at nginx for /internal/*',
}));

module.exports = router;

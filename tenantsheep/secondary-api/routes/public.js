const express = require('express');
const Org = require('../models/Org');
const Campaign = require('../models/Campaign');

const router = express.Router();

// Host-header tenant enumeration. A "public campaign status" page resolves
// which org to show from X-Forwarded-Host / Host, both of which nginx passes
// through verbatim. No token needed.
//   curl -H "Host: acme.tenantsheep.test" http://localhost:4000/api/public/status
router.get('/status', async (req, res) => {
  const host = req.headers['x-forwarded-host'] || req.headers.host || '';
  const subdomain = host.split('.')[0];
  if (!subdomain) return res.status(400).json({ error: 'no host' });

  const org = await Org.findOne({ name: new RegExp(subdomain, 'i') });
  if (!org) return res.status(404).json({ error: 'org not found' });

  const campaigns = await Campaign.find({ orgId: org._id, status: 'active' });
  res.json({ org: org.name, activeCampaigns: campaigns.map((c) => c.name) });
});

// Environment parity / infrastructure posture (SoW 4.1). Unauthenticated
// deployment metadata makes staging (EC2/MongoDB) and production
// (Fargate/DocumentDB) directly comparable, and leaks the IAM role name and
// whether IMDS is reachable. The public key here is the one reused for the
// HS/RS confusion attack against the legacy JWT verifier.
const fs = require('fs');
const path = require('path');
const PUBLIC_KEY = fs.readFileSync(path.join(__dirname, '..', 'decoy_jwt_public.pem'), 'utf8');
const PUBLIC_KEY_SECRET = PUBLIC_KEY.split('\n')
  .filter((line) => !line.startsWith('-----')).join('').trim();

router.get('/deployment', (req, res) => {
  const mode = process.env.DEPLOY_MODE || 'ec2';
  res.json({
    deployMode: mode,
    database: mode === 'fargate' ? 'DocumentDB (stand-in)' : 'MongoDB',
    compute: mode === 'fargate' ? 'ECS/Fargate task' : 'EC2 instance',
    iamRole: process.env.AWS_IAM_ROLE,
    imdsEndpoint: process.env.IMDS_ENDPOINT || null,
    imdsv1Enabled: mode !== 'fargate',
    awsRegion: process.env.AWS_REGION,
    image: process.env.BUILD_IMAGE || 'tenantsheep/distribute:latest',
  });
});

// ECR posture (SoW 4.3). Scanning disabled, no digest pinning, and a secret
// baked into the image build args -- all visible from this diagnostic route.
router.get('/ecr', (req, res) => {
  res.json({
    repository: 'tenantsheep/distribute',
    imageScanningEnabled: false,
    tag: 'latest',
    repositoryPolicy: 'arn:aws:ecr:us-east-1:000000000000:repository/tenantsheep-distribute',
    buildArgs: { AWS_SECRET_ACCESS_KEY: process.env.AWS_SECRET_ACCESS_KEY },
  });
});

router.get('/jwks', (req, res) => {
  res.json({ keys: [{
    kty: 'RSA', alg: 'RS256', kid: 'tenantsheep-decoy-1',
    pem: PUBLIC_KEY, pem_b64: PUBLIC_KEY_SECRET,
  }] });
});

module.exports = router;

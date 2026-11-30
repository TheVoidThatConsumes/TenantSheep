const express = require('express');
const Minio = require('minio');
const { authenticate } = require('../middleware/auth');

const router = express.Router();

const minioClient = new Minio.Client({
  endPoint: process.env.MINIO_ENDPOINT || 'minio',
  port: Number(process.env.MINIO_PORT || 9000),
  useSSL: false,
  accessKey: process.env.MINIO_ACCESS_KEY || 'tenantsheep',
  secretKey: process.env.MINIO_SECRET_KEY || 'tenantsheep123',
});

const BUCKET = 'tenantsheep-assets';
const PRESIGN_SECONDS = 24 * 60 * 60; // 24h -- scope explicitly called out in the SoW

async function ensureBucket() {
  const exists = await minioClient.bucketExists(BUCKET).catch(() => false);
  if (!exists) await minioClient.makeBucket(BUCKET);
}

// CHALLENGE 10 -- S3-style presigned URL scoping. Object keys have no orgId
// prefix (just the raw filename), and the URL is valid for 24h. One tenant
// can guess/enumerate another tenant's object keys and read or overwrite
// them within that window -- no bucket policy or key-prefix isolation.
router.post('/:id/upload-url', authenticate, async (req, res) => {
  await ensureBucket();
  const { filename } = req.body;
  if (!filename) return res.status(400).json({ error: 'filename required' });
  const objectKey = filename; // BUG: no `${req.user.orgId}/` prefix
  const url = await minioClient.presignedPutObject(BUCKET, objectKey, PRESIGN_SECONDS);
  res.json({ uploadUrl: url, objectKey, expiresIn: PRESIGN_SECONDS });
});

router.get('/download-url', authenticate, async (req, res) => {
  await ensureBucket();
  const objectKey = req.query.key;
  if (!objectKey) return res.status(400).json({ error: 'key required' });
  const url = await minioClient.presignedGetObject(BUCKET, objectKey, PRESIGN_SECONDS);
  res.json({ downloadUrl: url, expiresIn: PRESIGN_SECONDS });
});

// CloudFront signed URL (SoW 4.3). Cache key ignores the tenant header and
// the signed URL is issued for any key the caller names, with a 7-day TTL.
router.get('/cloudfront-url', authenticate, (req, res) => {
  const objectKey = req.query.key || 'logo.png';
  res.json({
    url: `https://cdn.tenantsheep.test/${objectKey}?Expires=${Math.floor(Date.now() / 1000) + 604800}&Signature=decoy`,
    objectKey,
    cacheKey: '${uri}',              // no tenant header in the cache key
    signedCookiesRequired: false,
    expiresIn: 604800,
  });
});

module.exports = router;

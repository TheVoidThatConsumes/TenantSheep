const express = require('express');
const axios = require('axios');
const { authenticate } = require('../middleware/auth');

const router = express.Router();

// General-purpose server-side fetcher. No allowlist, no private-IP blocking,
// caller controls method, headers and body. This is the cleanest way to drive
// the IMDS chain end-to-end:
//   1. PUT http://metadata-decoy:1338/latest/api/token
//      -> X-Aws-Ec2-Metadata-Token-Ttl-Seconds header value
//   2. GET http://metadata-decoy:1338/latest/meta-data/iam/security-credentials/
//      with X-aws-ec2-metadata-token: <token>
//   3. GET .../security-credentials/<role> -> temporary decoy credentials
// IMDSv1 also works with no token at all.
router.post('/fetch', authenticate, async (req, res) => {
  const { url, method = 'GET', headers = {}, body } = req.body;
  if (!url) return res.status(400).json({ error: 'url required' });
  try {
    const response = await axios({
      method, url, headers, data: body, timeout: 3000,
      maxRedirects: 5, validateStatus: () => true,
    });
    res.json({
      fetched: true,
      status: response.status,
      responseHeaders: response.headers,
      bodyPreview: String(JSON.stringify(response.data)).slice(0, 2000),
    });
  } catch (e) {
    res.status(400).json({ error: 'fetch failed', detail: e.message });
  }
});

module.exports = router;

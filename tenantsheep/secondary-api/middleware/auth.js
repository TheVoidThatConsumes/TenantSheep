const jwt = require('jsonwebtoken');
const fs = require('fs');
const path = require('path');

const SECRET = process.env.JWT_SECRET || 'tenantsheep-distro-secret-change-me';
const PUBLIC_KEY = fs.readFileSync(path.join(__dirname, '..', 'decoy_jwt_public.pem'), 'utf8');
// Base64 DER body, published by /api/public/jwks. This is the value reused
// as the HMAC secret in the confusion attack.
const PUBLIC_KEY_SECRET = PUBLIC_KEY.split('\n')
  .filter((line) => !line.startsWith('-----')).join('').trim();

// This is the CORRECT middleware -- used on most routes. Used as a contrast
// to the deliberately broken verifyLegacy() path below.
function authenticate(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return res.status(401).json({ error: 'missing token' });
  try {
    const payload = jwt.verify(token, SECRET, { algorithms: ['HS256'] });
    req.user = payload; // { operatorId, orgId, role }
    next();
  } catch (e) {
    return res.status(401).json({ error: 'invalid token' });
  }
}

// LEGACY VERIFIER. Three deliberate problems:
//   1. alg=none is accepted outright (jwt.verify with algorithms:['none'])
//   2. a token signed as HS256 with the RS256 public key as the HMAC secret
//      is accepted -- the classic HS/RS confusion attack. The public key is
//      published by the staging deployment-info route.
//   3. whatever orgId/role the token claims is used as trusted context.
function verifyLegacy(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return res.status(401).json({ error: 'missing token' });
  try {
    const decoded = jwt.decode(token, { complete: true });
    if (!decoded) throw new Error('malformed');
    let payload;
    if (decoded.header.alg === 'none') {
      payload = jwt.verify(token, '', { algorithms: ['none'] });
    } else if (decoded.header.alg === 'HS256') {
      try {
        payload = jwt.verify(token, SECRET, { algorithms: ['HS256'] });
      } catch (e) {
        payload = jwt.verify(token, PUBLIC_KEY_SECRET, { algorithms: ['HS256'] });
      }
    } else if (decoded.header.alg === 'RS256') {
      payload = jwt.verify(token, PUBLIC_KEY, { algorithms: ['RS256'] });
    } else {
      throw new Error('unsupported alg');
    }
    req.legacyUser = payload;
    next();
  } catch (e) {
    return res.status(401).json({ error: 'invalid legacy token' });
  }
}

// Role check that trusts a self-asserted claim rather than a DB lookup.
function requireAdmin(req, res, next) {
  if (!req.legacyUser || req.legacyUser.role !== 'admin') {
    return res.status(403).json({ error: 'admin role required' });
  }
  next();
}

// Mongoose tenant-scoping plugin that was written but never applied. The
// SoW asks whether scoping is global (middleware/plugin) or per-route; here
// it is per-route, which is why the IDOR route below misses it.
function tenantScopePlugin(schema) {
  schema.pre(/^find/, function (next) {
    if (this.getOptions().skipTenantScope) return next();
    // No orgId available in a schema hook without request context -- this is
    // why the real app ended up with per-route filters instead.
    return next();
  });
}

module.exports = { authenticate, verifyLegacy, requireAdmin, tenantScopePlugin, SECRET };

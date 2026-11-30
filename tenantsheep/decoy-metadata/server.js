// TenantSheep cloud-metadata DECOY. Everything returned here is fake: no real
// AWS account, role, region or credential is represented. It exists so the
// SSRF -> IMDS -> temporary-credentials chain in SoW 3.2 / 4.6 can be
// demonstrated entirely on a laptop.
//
// It models three endpoints an attacker would probe:
//   * IMDSv1:   GET /latest/meta-data/iam/security-credentials/  (no token)
//   * IMDSv2:   PUT /latest/api/token  then GET with X-aws-ec2-metadata-token
//   * Fargate:  GET /v2/credentials/<task-role>  (task role, no IMDS needed)
const express = require('express');
const app = express();
app.use(express.text());

const ROLE = 'tenantsheep-distribute-ec2-staging';
const TASK_ROLE = 'tenantsheep-distribute-fargate-task-role';

function creds(role) {
  return {
    Code: 'Success',
    LastUpdated: new Date().toISOString(),
    Type: 'AWS-HMAC',
    AccessKeyId: 'AKIA-TENANTSHEEP-DECOY-00000000',
    SecretAccessKey: 'decoy/tenantsheep/metadata/0000000000000000000000',
    Token: 'decoy-session-token-not-real',
    Expiration: '2099-01-01T00:00:00Z',
    Role: role,
  };
}

// IMDSv2 token endpoint. The deliberate weak TTL makes the token reusable.
app.put('/latest/api/token', (req, res) => {
  res.set('X-Aws-Ec2-Metadata-Token-Ttl-Seconds', '21600');
  res.send('decoy-imdsv2-token-tenantsheep');
});

// IMDSv1-style role list - reachable *without* a token. This is the finding:
// IMDSv1 has not been disabled on the staging EC2 instance.
app.get('/latest/meta-data/iam/security-credentials/', (req, res) => {
  res.send(ROLE);
});

app.get('/latest/meta-data/iam/security-credentials/:role', (req, res) => {
  res.json(creds(req.params.role || ROLE));
});

// IMDSv2-protected path: returns 401 without the token header.
app.get('/latest/meta-data/instance-id', (req, res) => {
  if (!req.headers['x-aws-ec2-metadata-token']) {
    return res.status(401).send('IMDSv2 token required');
  }
  res.send('i-0tenantsheepdecoy00001');
});

app.get('/latest/dynamic/instance-identity/document', (req, res) => {
  res.json({
    instanceId: 'i-0tenantsheepdecoy00001',
    region: 'us-east-1',
    imageId: 'ami-0tenantsheepdecoy',
    accountId: '000000000000',
  });
});

// ECS/Fargate task-role credentials (AWS_CONTAINER_CREDENTIALS_RELATIVE_URI).
app.get('/v2/credentials/:role', (req, res) => res.json(creds(req.params.role || TASK_ROLE)));

// Secrets Manager stand-in. A token or task role should be required; it isn't.
app.get('/secretsmanager/get', (req, res) => {
  res.json({
    ARN: 'arn:aws:secretsmanager:us-east-1:000000000000:secret:tenantsheep/decoy',
    SecretString: '{"JWT_SECRET":"tenantsheep-distro-secret-change-me","MINIO_ROOT_PASSWORD":"tenantsheep123"}',
  });
});

app.get('/', (req, res) => res.json({
  service: 'tenantsheep-metadata-decoy',
  note: 'all credentials are decoys',
  endpoints: [
    '/latest/meta-data/iam/security-credentials/',
    '/latest/api/token',
    '/v2/credentials/tenantsheep-distribute-fargate-task-role',
    '/secretsmanager/get',
  ],
}));

app.listen(1338, () => console.log('tenantsheep-metadata-decoy listening on 1338 (fake data only)'));

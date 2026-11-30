# TenantSheep Challenges

No spoilers below - full walkthroughs are in `SOLUTIONS.md`. Use that when
stuck or short on time, not as the first move.

The lab models a two-product SaaS: **Distribute** (`secondary-api`, Node /
Mongoose / MongoDB or DocumentDB) and **Create** (`core-api`, FastAPI /
SQLAlchemy / PostgreSQL / Celery), plus a reverse proxy, object storage, a
metadata decoy and a small set of cloud-config artifacts. Both products share
the same two tenants. Test accounts are at the bottom of `README.md`.

Start with the staging posture. Production-posture services are available
behind the `production` compose profile once you want to compare environments.

## secondary-api - Distribute

1. **Cross-tenant campaign search.** `GET /api/campaigns/search` takes a
   `filter` query param. Find a filter that returns campaigns belonging to an
   org you're not logged in as. Try operator shapes, not just string matches.
2. **Campaign detail IDOR.** `GET /api/campaigns/:id` - can you view a campaign
   belonging to a different org just by changing the ID?
3. **The legacy preview route.** `GET /api/campaigns/:id/preview-legacy`
   verifies tokens with a legacy verifier. Work out what it accepts that the
   normal `authenticate` middleware rejects. Forge a token claiming any
   `orgId`.
4. **Logo import SSRF.** `POST /api/campaigns/:id/logo-from-url` fetches a URL
   server-side, and also accepts a `headers` object. Where else on the
   network (and into which metadata services) can that reach?
5. **Asset download path traversal.** `GET /api/assets/download?file=...` -
   is `file` contained to the assets directory? What is in the directory
   above it? Can you reach process environment files?
6. **Invite a teammate.** `POST /api/team/invite` takes `inviteeEmail`,
   `inviterName`, plus raw `cc` and `bcc`. Can you make the email reach a
   second, unintended recipient? What happens when `inviterName` isn't plain
   text?
7. **Update your own profile.** `PUT /api/profile/me` - what fields does it
   let you change that it shouldn't? Think about both role *and* tenant.
8. **A public status page.** `GET /api/public/status` needs no token. It
   decides which org to show you from something in the request you control.
9. **Asset upload/download links.** `POST /api/storage/:id/upload-url` and
   `GET /api/storage/download-url` hand back MinIO presigned URLs. How long
   are they valid, and how guessable is the object key? Then check
   `GET /api/storage/cloudfront-url`: what is (and isn't) in the cache key?
10. **Legacy login.** `POST /api/auth/login-legacy` passes the request body
    straight to Mongoose. One seeded account still has a plaintext password.
    Can you authenticate without knowing it?
11. **Logout and replay.** `POST /api/auth/logout` - does the token actually
    stop working afterwards?
12. **Delete someone else's campaign.** `DELETE /api/campaigns/:id` is an
    authenticated route. Does it check ownership?
13. **Audit trail.** `GET /api/audit/logs` - can you see another tenant's
    actions and actor identities?
14. **Backup/export and import.** `GET /api/backup/export?all=true` and
    `POST /api/backup/import` - check both for tenant scoping.
15. **Environment and config exposure.** `GET /api/internal/config` and
    `GET /api/assets/debug-env`. What credentials do they hand back?
16. **Admin route.** `GET /api/campaigns/admin/all` checks a role claim from
    the legacy verifier rather than a server-side role lookup. Can you make
    yourself an admin?
17. **Deployment parity.** `GET /api/public/deployment` and
    `GET /api/public/ecr` describe the compute, database, IAM role, IMDS
    posture, image build args and ECR scanning. Compare staging (EC2/MongoDB)
    with the production profile (Fargate/DocumentDB).

## core-api - Create

1. **Project search SQLi.** `GET /api/projects/search?q=...` - the query term
   ends up in a raw SQL string. Can you make it return another org's projects?
2. **A route that forgot something.** One project-detail route doesn't ask
   who you are at all.
3. **Updating a project.** `PUT /api/projects/:id` accepts a JSON body. Does
   it check which fields you're allowed to change?
4. **The export task.** `POST /api/projects/:id/export` queues a Celery task.
   What happens if you submit that task yourself, directly, with arguments
   the API would never send? Try `POST /internal/tasks/submit`.
5. **Listing projects twice, as two different tenants, quickly.** Pay
   attention to the cache key.
6. **Tenant isolation, structurally.** Where in the stack is tenant isolation
   actually enforced - and what happens if you remove the one thing
   enforcing it? (`rls.sql` has the contrasting "what if" version.)
7. **Legacy login.** `POST /api/auth/login-legacy` concatenates an email into
   raw SQL and skips the password entirely.
8. **Legacy JWT paths.** `GET /api/projects/legacy/:id/preview` and
   `GET /api/admin/export` use a verifier that accepts `alg=none` and an
   HMAC key derived from the published RS256 public key.
9. **Logout and replay.** `POST /api/auth/logout` does not invalidate the
   token. `token_version` exists but is never checked.
10. **IDOR delete.** `DELETE /api/projects/:id` is authenticated but has no
    tenant predicate.
11. **Debug endpoints.** `/debug/env`, `/debug/config` and `/debug/file`.
    Also `GET /api/backup/file?name=...` while authenticated. What can be read
    out of the backend working directory?
12. **Backup/export and import.** `GET /api/backup/export?all=true` and
    `POST /api/backup/import` accept raw tenant identifiers.
13. **Audit trail.** `GET /api/audit/logs` returns the entire table.
14. **Shared rate-limit bucket.** Flood one endpoint as one tenant: does the
    limit apply per tenant or globally?
15. **Excessive data exposure.** The raw route and search responses include
    fields the UI never uses.
16. **Staging/production drift.** Compare `/health`, `/docs`, `/redoc`, CORS,
    error tracebacks and the debug endpoints with `DEBUG=true` vs
    `DEBUG=false`.

## Infrastructure & cloud artifacts

- **nginx.conf** - request smuggling omission, client-supplied forwarded
  headers trusted verbatim, `/internal/*` passthrough, and a direct proxy to
  the metadata decoy. `nginx.conf.bak` is the hardened reference config.
- **decoy-metadata** - IMDSv1 is still reachable, IMDSv2 tokens have a
  long TTL, a Fargate task-role credential endpoint exists, and a fake
  Secrets Manager response is available with no auth.
- **iam/fargate-task-policy.json** - least-privilege review: which actions
  and resources are needlessly wildcards?
- **s3/bucket-policy.json** and object keys in `routes/storage.js` - guest
  reads, no tenant prefix, no ownership condition.
- **cloudfront/cache-policy.json** - the cache key omits tenant identity;
  signed cookies are not required for private paths.
- **ecr/repository-policy.json**, **ci/pipeline.yml**, **ci/build.log** -
  scan-on-push off, mutable `:latest`, broad repository policy, and secrets
  committed to source / baked into build args / echoed into build logs.
- **Exposure via stack traces and verbose errors** - the staging posture
  returns full tracebacks and debug headers.

## Seeded logins

| Email | Password | Org | Role |
| --- | --- | --- | --- |
| `alice@acme.test` | `Password123!` | Acme Media | operator |
| `ada@acme.test` | `Password123!` | Acme Media | admin |
| `legacy@acme.test` | `Legacy123!` | Acme Media | legacy (plaintext) |
| `bob@borealis.test` | `Password123!` | Borealis Co | operator |
| `bjorn@borealis.test` | `Password123!` | Borealis Co | admin |

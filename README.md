# TenantSheep

A deliberately vulnerable, two-service SaaS application built as a practice
target for a multi-tenant penetration test. Rather than a collection of
unrelated CWEs, TenantSheep models the architectural split you actually
encounter in real two-stack SaaS products: a document-oriented Node service
and a relational Python service, sharing tenants, fronted by a reverse proxy,
with object storage, a metadata decoy, an async task queue and a set of cloud
configuration artifacts in the mix.

The exercise set spans authentication, authorization, input handling, tenant
isolation, cloud secrets exposure and infrastructure configuration - plus
stretch items for deeper exploration.

> **This is an intentionally insecure application.** Every vulnerability is
> by design. See [Safety](#safety) before running it anywhere.

---

## Contents

- [Architecture](#architecture)
- [Quickstart](#quickstart)
- [Services](#services)
- [Seeded logins](#seeded-logins)
- [Challenges](#challenges)
- [Environment postures](#environment-postures)
- [What's verified vs. not](#whats-verified-vs-not)
- [Safety](#safety)
- [Repository layout](#repository-layout)

---

## Architecture

```mermaid
graph TD
    Browser["Browser / UI<br/>index.html + console.html"] -->|":8081"| Nginx["nginx<br/>reverse proxy"]

    Nginx -->|"/distro/*"| Sec["secondary-api<br/>Node / Express<br/>(Distribute)"]
    Nginx -->|"/create/*"| Core["core-api<br/>FastAPI<br/>(Create)"]
    Nginx -->|"/internal/*"| Internal["no auth boundary"]
    Nginx -->|"/metadata/*"| Meta["metadata decoy"]
    Nginx -->|"/ , /console.html"| StaticUI[("ui/ static files")]

    Sec --> Mongo[("MongoDB / DocumentDB")]
    Sec --> MinIO[("object storage")]
    Sec -.->|"SSRF target"| Meta
    Sec --> S3[("s3/ + cloudfront/ artifacts")]
    Sec --> ECR[("ECR + CI/CD artifacts")]

    Core --> Postgres[("PostgreSQL")]
    Core --> Redis[("ElastiCache stand-in")]
    Worker["core-worker<br/>Celery"] --> Redis
    Worker --> Postgres
```

### Auth flow

Each service issues and checks its own JWT independently with no shared
session in-between.

```mermaid
sequenceDiagram
    actor Op as Operator (Acme or Borealis)
    participant UI as Browser / console.html
    participant Nginx as nginx
    participant Sec as secondary-api (Distribute)
    participant Core as core-api (Create)

    Op->>UI: email + password
    UI->>Nginx: POST /distro/api/auth/login
    Nginx->>Sec: proxy
    Sec-->>UI: JWT A (org-scoped, secondary-api only)

    UI->>Nginx: POST /create/api/auth/login
    Nginx->>Core: proxy
    Core-->>UI: JWT B (org-scoped, core-api only)

    Note over Sec,Core: Two independent tokens for two independent services.<br/>Tenant context has to be re-checked in both places.

    UI->>Nginx: GET /distro/api/campaigns (Bearer JWT A)
    Nginx->>Sec: proxy
    Sec->>Sec: does this query filter by orgId?
    Sec-->>UI: campaigns

    UI->>Nginx: GET /create/api/projects/ (Bearer JWT B)
    Nginx->>Core: proxy
    Core->>Core: does this query filter by org_id?
    Core-->>UI: projects
```

| Service | Stack | Responsibility |
| --- | --- | --- |
| **secondary-api** (Distribute) | Node · Express · Mongoose · MongoDB / DocumentDB | Campaigns, profiles, assets, team invites, storage, SSRF |
| **core-api** (Create) | FastAPI · SQLAlchemy · PostgreSQL · Celery · Redis | Projects, authentication, audit, backup, async export tasks |
| **nginx** | nginx 1.27 | Reverse proxy for both APIs; serves the web UI |
| **object storage** | MinIO | Presigned upload/download URLs |
| **metadata-decoy** | Node | Fake IMDS / ECS task-role / Secrets Manager endpoint |
| **cloud artifacts** | JSON/YAML | IAM, S3, CloudFront, ECR, CI/CD posture review |

Both APIs share the same two tenants (Acme Media and Borealis Co), which is
what makes cross-tenant isolation the central theme of the challenge set.

---

## Quickstart

```bash
cd tenantsheep
docker compose up --build -d
docker compose exec secondary-api node seed.js
docker compose exec core-api python seed.py
```

Then open **<http://localhost:8081>** and log in with one of the
[seeded accounts](#seeded-logins). The raw request console at
`/console.html` is the easiest way to drive the APIs directly and paste
hand-forged JWTs.

To tear everything down, including volumes:

```bash
docker compose down -v
```

---

## Services

| Service | URL | Notes |
| --- | --- | --- |
| **Web UI** | <http://localhost:8081> | Application front-end at `/` |
| **API console** | <http://localhost:8081/console.html> | Raw request console, with a form for pasting forged JWTs |
| **secondary-api** | <http://localhost:8081/distro/> · direct on <http://localhost:4000> | Node / Express (Distribute) |
| **core-api** | <http://localhost:8081/create/> · direct on <http://localhost:3472> | FastAPI; interactive docs at `/docs` |
| **Metadata decoy** | <http://localhost:1338> | IMDS, ECS task role, Secrets Manager - fake data only |
| **Object storage** | <http://localhost:9001> | `tenantsheep` / `tenantsheep123` |

nginx fronts both APIs under `/distro/` and `/create/` (aliases `/distribute/`
and `/core/`), serves the UI at `/` and `/console.html`, and deliberately
exposes `/internal/*` and `/metadata/*`.

---

## Seeded logins

Both services share the same two tenants. Each tenant has an operator and an
admin; one legacy account keeps a plaintext password for the injection chain.

| Email | Password | Org | Role |
| --- | --- | --- | --- |
| `alice@acme.test` | `Password123!` | Acme Media | operator |
| `ada@acme.test` | `Password123!` | Acme Media | admin |
| `legacy@acme.test` | `Legacy123!` | Acme Media | legacy |
| `bob@borealis.test` | `Password123!` | Borealis Co | operator |
| `bjorn@borealis.test` | `Password123!` | Borealis Co | admin |

---

## Challenges

`CHALLENGES.md` lists every vulnerability without spoilers, grouped by
service and infrastructure area. `SOLUTIONS.md` contains full walkthroughs.

Read `CHALLENGES.md` first. Reach for `SOLUTIONS.md` when you're stuck or
short on time, not on your first attempt.

The set covers:

- **secondary-api** - NoSQL injection and operator injection, cross-tenant
  search, IDOR on read and delete, legacy JWT handling (alg:none and HS/RS
  confusion), SSRF into IMDS/ECS credentials, path traversal into the working
  directory, email recipient/template injection, profile privilege
  escalation, host-header tenant enumeration, presigned URL and CloudFront
  scoping, unscoped audit/backup endpoints and env/config leakage.
- **core-api** - SQL injection (search and legacy login), a missing-auth
  route, mass assignment, Celery/task-queue injection, cross-tenant cache and
  rate-limit keys, IDOR delete, debug endpoints, backup/file reads, unscoped
  audit logs, forged-admin access and a structural tenant-isolation exercise.
- **Infrastructure** - nginx request smuggling omission, leaked internal
  headers and exposed internal ports; IMDSv1 enabled, Fargate task-role scope,
  S3 policy, CloudFront cache key, ECR scanning and CI/CD secret leakage.
- **Environment postures** - staging/production drift in `DEBUG` and in the
  Distribute EC2-vs-Fargate/DocumentDB split.

---

## Environment postures

By default only the staging-like services start. The production-like
services are behind a compose profile so the two can be compared:

```bash
docker compose --profile production up -d --build
docker compose exec secondary-api-prod node seed.js
```

| Posture | Distribute | Create |
| --- | --- | --- |
| Staging | `secondary-api:4000` - EC2, MongoDB, IMDS reachable, `imdsv1Enabled: true` | `core-api:3472` - `DEBUG=true`, docs/CORS/tracebacks open |
| Production | `secondary-api-prod:4001` - Fargate task role, DocumentDB with auth, no IMDS | `core-api-prod:3473` - `DEBUG=false`, docs closed, narrow CORS |

Compare `GET /api/public/deployment` and `GET /api/public/ecr` on the two
Distribute ports, and `/health`, `/docs`, error bodies and `/debug/*` on the
two Create ports. You can also flip `DEBUG` in `docker-compose.yml` and run
`docker compose up -d --build core-api` to compare in one service.

---

## What's verified vs. not

Both services were functionally tested during development, but to different
degrees:

- **core-api** - the full HTTP flow (login, SQL injection, legacy login,
  mass assignment, debug and backup routes) was exercised, and the Celery
  task's missing-tenant-check logic was confirmed directly.
- **secondary-api** - dependencies install cleanly and every file passes a
  syntax check, but it could not be run end-to-end against a live MongoDB in
  the environment it was built in. If something doesn't behave as described,
  that's the most likely place to look first.

---

## Safety

Every vulnerability here is intentional. All secrets, tokens, credentials and
cloud policies are decoys. Nothing real is present anywhere in this
repository.

**Do not deploy this application anywhere reachable from the internet.** Do
not point any part of it at real infrastructure, real credentials, or systems
you do not own or have explicit permission to test.

---

## Repository layout

```
.
├── README.md
├── CHALLENGES.md          # vulnerability list - no spoilers
├── SOLUTIONS.md           # full walkthroughs (do not publish)
├── docker-compose.yml
├── core-api/              # FastAPI service (Create)
│   └── rls.sql            # database-layer isolation contrast
├── secondary-api/         # Node / Express service (Distribute)
├── decoy-metadata/        # IMDS / task-role / Secrets Manager decoy
├── nginx/
│   ├── nginx.conf         # deliberately unreviewed proxy config
│   └── nginx.conf.bak     # hardened reference config
├── ui/                    # web UI and API console
├── iam/                   # decoy least-privilege review artifact
├── s3/                    # decoy bucket policy
├── cloudfront/            # decoy cache policy
├── ecr/                   # decoy repository policy
└── ci/                    # decoy pipeline and leaked build log
```

---

*TenantSheep is a training lab. It is not affiliated with, endorsed by, or
derived from any commercial product.*

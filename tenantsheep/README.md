# TenantSheep

A deliberately vulnerable two-service SaaS, modeled on a real multi-tenant
pentest scope rather than built around unrelated CWEs. Two services, same
architectural split as the kind of two-stack SaaS this app is practice for:

- **secondary-api** (Distribute) - Node / Express / Mongoose / MongoDB, or
  DocumentDB in the production-posture profile
- **core-api** (Create) - FastAPI / SQLAlchemy / PostgreSQL / Celery / Redis

The exercise set spans tenant isolation, auth and JWT handling, injection,
SSRF into cloud metadata, path traversal into the working directory, queue
task injection, object storage and CDN scoping, cloud IAM/config review, and
staging/production drift. See `CHALLENGES.md` for the list without spoilers,
`SOLUTIONS.md` for full walkthroughs.

## Quickstart

```bash
docker compose up --build -d
docker compose exec secondary-api node seed.js
docker compose exec core-api python seed.py
```

Services:
- Web UI / API console: <http://localhost:8081> (`/`, `/console.html`)
- secondary-api: <http://localhost:8081/distro/> · direct on <http://localhost:4000>
- core-api: <http://localhost:8081/create/> · direct on <http://localhost:3472> (docs at `/docs`)
- metadata decoy: <http://localhost:1338> (IMDS, ECS task role, Secrets Manager - fake data only)
- object storage console: <http://localhost:9001> (`tenantsheep` / `tenantsheep123`)

Production-posture comparison:

```bash
docker compose --profile production up -d --build
docker compose exec secondary-api-prod node seed.js
```

- secondary-api-prod (Fargate/DocumentDB): <http://localhost:4001>
- core-api-prod (`DEBUG=false`): <http://localhost:3473>

To compare staging vs. "production" posture on Create without the profile,
flip `DEBUG` to `"false"` in `docker-compose.yml` and restart `core-api`.

## Seeded logins

Both services share the same tenants. Each has an operator and an admin.

| Email | Password | Org | Role |
| --- | --- | --- | --- |
| `alice@acme.test` | `Password123!` | Acme Media | operator |
| `ada@acme.test` | `Password123!` | Acme Media | admin |
| `legacy@acme.test` | `Legacy123!` | Acme Media | legacy (plaintext) |
| `bob@borealis.test` | `Password123!` | Borealis Co | operator |
| `bjorn@borealis.test` | `Password123!` | Borealis Co | admin |

## A note on what's verified vs not

Both services were functionally tested during the build: core-api's full
HTTP flow (login, SQL injection, legacy login, mass assignment, debug and
backup routes) was exercised, and the Celery task's missing-tenant-check
logic was confirmed directly. secondary-api's dependencies install cleanly
and every file passes a syntax check, but it couldn't be run end-to-end
against a live MongoDB in the environment this was built in - that one gets
its first real run when you bring up `docker compose` yourself.

## Safety

Every vulnerability here is intentional. Decoy secrets only, nowhere real.
Don't deploy this anywhere reachable from the internet, and don't point any
of it at real infrastructure, real credentials, or anyone else's systems.

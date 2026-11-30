-- What RLS enforcement at the DATABASE layer looks like, as a contrast to
-- this app's default (app-layer WHERE clause only -- see the SQL injection
-- and missing-auth challenges, both of which bypass that check entirely).
-- Not applied automatically. Run manually against the postgres container:
--   docker compose exec postgres psql -U tenantsheep -d tenantsheep_create -f /path/to/rls.sql

ALTER TABLE projects ENABLE ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation_policy ON projects
  USING (org_id = current_setting('app.current_org_id')::int);

-- Same idea for the audit trail and operator list: today both are readable
-- cross-tenant because the application never sets the session variable.
ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;
CREATE POLICY audit_tenant_isolation ON audit_logs
  USING (org_id = current_setting('app.current_org_id')::int);

ALTER TABLE operators ENABLE ROW LEVEL SECURITY;
CREATE POLICY operators_tenant_isolation ON operators
  USING (org_id = current_setting('app.current_org_id')::int);

-- The application would need to SET app.current_org_id per request before
-- querying, e.g.:
--   SET app.current_org_id = '1';
--
-- With these policies active, the raw SQL injection, the missing-auth route,
-- the IDOR delete and the unscoped audit listing all stop returning foreign
-- rows -- not because any application code got fixed, but because the
-- database itself refuses. That's the distinction the scope draws between
-- application-layer and database-layer tenant enforcement.

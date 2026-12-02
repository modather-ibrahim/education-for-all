-- 0003 · Identity schema (hand-written). Tables of the embedded identity provider (Better Auth) live in
-- core_iam, owned by migrator_role, used by auth_role only. They carry no tenant_id and are EXPLICITLY
-- exempt from FORCE RLS (registered below); tenant membership (tenant_id, role) lives in the RLS-protected
-- core_tenancy.memberships. app_role has no privilege on core_iam: identity is reachable only via the Auth port.
CREATE SCHEMA core_iam;
--> statement-breakpoint
GRANT USAGE ON SCHEMA core_iam TO auth_role;
--> statement-breakpoint
ALTER DEFAULT PRIVILEGES IN SCHEMA core_iam GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO auth_role;
--> statement-breakpoint
INSERT INTO app.rls_exemptions (table_schema, table_name, reason) VALUES
  ('core_iam', '*', 'embedded identity provider tables (no tenant_id); auth_role only, behind the Auth port');

-- 0002 · Row-level security, least-privilege grants, append-only guards (hand-written; MS-00 §1).
--
-- Roles (created cluster-wide by @pc/db/admin bootstrap, never by migrations):
--   migrator_role  owns every schema/table, runs migrations, installs pg-boss. NOBYPASSRLS.
--   app_role       owns nothing, NOBYPASSRLS. Writes business rows, then ONE outbox row as the last
--                  statement of its transaction. Has no privilege on pgboss.* at all, so it cannot
--                  publish a job directly (no double publication).
--   outbox_relay   reads outbox (policy relay_all, no BYPASSRLS), writes pgboss.* and outbox_deliveries.
--   jobs_worker    consumes pgboss.* only; tenant work runs through withTenant() on an app_role pool.
--   auth_role      identity tables in core_iam only (see 0003), behind the Auth port.
--
-- Policies are granted TO explicit roles, never TO PUBLIC: a role without a policy sees nothing
-- (default deny), and permissive policies of different roles are never OR-ed together.

-- ---------------------------------------------------------------------------------------------
-- Registry of tables that intentionally carry no tenant_id (checked by the CI RLS guard).
CREATE TABLE app.rls_exemptions (
  table_schema text NOT NULL,
  table_name   text NOT NULL,   -- '*' = whole schema
  reason       text NOT NULL,
  PRIMARY KEY (table_schema, table_name)
);
--> statement-breakpoint
INSERT INTO app.rls_exemptions (table_schema, table_name, reason) VALUES
  ('app', 'rls_exemptions', 'static registry of exemptions; no tenant data'),
  ('drizzle', '*', 'migration journal; no tenant data'),
  ('pgboss', '*', 'job queue internals; reachable only by outbox_relay and jobs_worker, never by app_role');
--> statement-breakpoint

-- ---------------------------------------------------------------------------------------------
-- Append-only guard. Statement-level, so it fires even when zero rows match, and it also applies to
-- the table owner (migrator_role).
CREATE OR REPLACE FUNCTION app.forbid_mutation() RETURNS trigger
  LANGUAGE plpgsql
  SET search_path = pg_catalog
AS $$
BEGIN
  RAISE EXCEPTION USING
    ERRCODE = 'PT409',
    MESSAGE = format('%I.%I is append-only (%s refused)', TG_TABLE_SCHEMA, TG_TABLE_NAME, TG_OP);
END
$$;
--> statement-breakpoint
CREATE TRIGGER outbox_append_only BEFORE UPDATE OR DELETE OR TRUNCATE ON platform_events.outbox
  FOR EACH STATEMENT EXECUTE FUNCTION app.forbid_mutation();
--> statement-breakpoint
CREATE TRIGGER audit_log_append_only BEFORE UPDATE OR DELETE OR TRUNCATE ON core_audit.audit_log
  FOR EACH STATEMENT EXECUTE FUNCTION app.forbid_mutation();
--> statement-breakpoint
CREATE TRIGGER operations_append_only BEFORE UPDATE OR DELETE OR TRUNCATE ON core_tenancy.operations
  FOR EACH STATEMENT EXECUTE FUNCTION app.forbid_mutation();
--> statement-breakpoint

-- ---------------------------------------------------------------------------------------------
-- Enable + FORCE row level security on every table that carries tenant_id, with the tenant policy
-- for the roles that work inside a tenant context.
DO $$
DECLARE
  t record;
BEGIN
  FOR t IN
    SELECT c.table_schema, c.table_name
    FROM information_schema.columns c
    JOIN information_schema.tables tb
      ON tb.table_schema = c.table_schema AND tb.table_name = c.table_name AND tb.table_type = 'BASE TABLE'
    WHERE c.column_name = 'tenant_id'
      AND c.table_schema IN ('core_tenancy', 'core_config', 'core_audit', 'platform_events')
  LOOP
    EXECUTE format('ALTER TABLE %I.%I ENABLE ROW LEVEL SECURITY', t.table_schema, t.table_name);
    EXECUTE format('ALTER TABLE %I.%I FORCE ROW LEVEL SECURITY', t.table_schema, t.table_name);
    EXECUTE format(
      'CREATE POLICY tenant_isolation ON %I.%I AS PERMISSIVE FOR ALL TO app_role, migrator_role '
      'USING (tenant_id = (select app.require_tenant())) '
      'WITH CHECK (tenant_id = (select app.require_tenant()))',
      t.table_schema, t.table_name);
  END LOOP;
END
$$;
--> statement-breakpoint
-- The relay reads every tenant's outbox WITHOUT BYPASSRLS: an explicit, role-scoped policy.
CREATE POLICY relay_all ON platform_events.outbox TO outbox_relay USING (true);
--> statement-breakpoint
CREATE POLICY relay_all ON platform_events.outbox_deliveries TO outbox_relay USING (true) WITH CHECK (true);
--> statement-breakpoint

-- ---------------------------------------------------------------------------------------------
-- Grants (least privilege). Functions are not executable by PUBLIC.
REVOKE ALL ON FUNCTION app.require_tenant() FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app.ar_normalize(text) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app.forbid_mutation() FROM PUBLIC;
--> statement-breakpoint
GRANT USAGE ON SCHEMA app TO app_role, outbox_relay;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.require_tenant(), app.ar_normalize(text) TO app_role;
--> statement-breakpoint
GRANT USAGE ON SCHEMA core_tenancy, core_config, core_audit, platform_events TO app_role;
--> statement-breakpoint
GRANT SELECT ON core_tenancy.tenants TO app_role;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON core_tenancy.schools, core_tenancy.memberships, core_config.settings TO app_role;
--> statement-breakpoint
GRANT SELECT, INSERT ON core_tenancy.operations, core_audit.audit_log TO app_role;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON core_tenancy.document_counters, platform_events.outbox_sequences TO app_role;
--> statement-breakpoint
-- INSERT only: the application can neither read back, update nor delete outbox rows.
GRANT INSERT ON platform_events.outbox TO app_role;
--> statement-breakpoint
GRANT USAGE ON SCHEMA platform_events TO outbox_relay;
--> statement-breakpoint
GRANT SELECT ON platform_events.outbox TO outbox_relay;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON platform_events.outbox_deliveries TO outbox_relay;
--> statement-breakpoint

-- ---------------------------------------------------------------------------------------------
-- Arabic search: trigram index on the normalised name (T110 §3.6).
CREATE INDEX schools_name_norm_trgm ON core_tenancy.schools USING gin (name_norm gin_trgm_ops);
--> statement-breakpoint
COMMENT ON FUNCTION app.require_tenant() IS 'Raises PT401 when app.tenant_id is unset or empty. Called by withTenant() and by every tenant policy.';

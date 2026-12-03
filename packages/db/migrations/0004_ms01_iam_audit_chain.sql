-- 0004 · MS-01 Slice 2: Core IAM MFA/Step-Up/Idle/Revocation, BFF Tenant Directory,
-- F1 Branch-Scoped Identity Documents, FS-TRU-06 Support Access Grants, and SHA-256 Audit Chain.

-- 1. Core IAM extension tables (strictly owned by migrator_role, accessible ONLY by auth_role).
CREATE TABLE core_iam.mfa_factors (
  user_id text NOT NULL PRIMARY KEY REFERENCES core_iam."user" ("id") ON DELETE CASCADE,
  secret_ciphertext text NOT NULL,
  pending_ciphertext text,
  pending_session_id text,
  enabled boolean NOT NULL DEFAULT false,
  last_used_counter bigint,
  verified_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP
);
--> statement-breakpoint
CREATE TABLE core_iam.session_security (
  session_id text NOT NULL PRIMARY KEY REFERENCES core_iam."session" ("id") ON DELETE CASCADE,
  user_id text NOT NULL REFERENCES core_iam."user" ("id") ON DELETE CASCADE,
  bound_tenant_id uuid,
  mfa_verified boolean NOT NULL DEFAULT false,
  step_up_verified_at timestamptz,
  last_activity_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  revoked_at timestamptz,
  revoke_reason text
);
--> statement-breakpoint
CREATE INDEX session_security_user_idx ON core_iam.session_security (user_id);
--> statement-breakpoint
CREATE TABLE core_iam.user_revocations (
  user_id text NOT NULL PRIMARY KEY REFERENCES core_iam."user" ("id") ON DELETE CASCADE,
  suspended boolean NOT NULL DEFAULT false,
  revoked_before timestamptz,
  reason text,
  updated_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP
);
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON core_iam.mfa_factors, core_iam.session_security, core_iam.user_revocations TO auth_role;
--> statement-breakpoint

-- 2. Tenant directory (zero PII) & membership status / Guardian Assurance Level (GAL-0..3).
ALTER TABLE core_tenancy.tenants ADD COLUMN subdomain text UNIQUE;
--> statement-breakpoint
CREATE TABLE core_tenancy.tenant_directory (
  tenant_id uuid NOT NULL PRIMARY KEY,
  subdomain text NOT NULL UNIQUE,
  country_profile text NOT NULL,
  region text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
ALTER TABLE core_tenancy.tenant_directory ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE core_tenancy.tenant_directory FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY directory_read ON core_tenancy.tenant_directory AS PERMISSIVE FOR SELECT TO app_role, migrator_role USING (true);
--> statement-breakpoint
CREATE POLICY directory_manage ON core_tenancy.tenant_directory AS PERMISSIVE FOR ALL TO migrator_role USING (true) WITH CHECK (true);
--> statement-breakpoint
GRANT SELECT ON core_tenancy.tenant_directory TO app_role;
--> statement-breakpoint
ALTER TABLE core_tenancy.memberships
  ADD COLUMN status text NOT NULL DEFAULT 'active',
  ADD COLUMN suspended_at timestamptz,
  ADD COLUMN suspended_reason text,
  ADD COLUMN assurance_level smallint NOT NULL DEFAULT 0 CHECK (assurance_level BETWEEN 0 AND 3);
--> statement-breakpoint

-- 3. F1 Branch-scoped Identity Documents (strict FORCE RLS).
CREATE TABLE core_tenancy.identity_documents (
  tenant_id uuid NOT NULL,
  id uuid NOT NULL,
  person_id uuid NOT NULL,
  owner_user_id text,
  school_id uuid,
  doc_type text NOT NULL CHECK (doc_type IN ('national_id', 'passport', 'residency_permit')),
  number_masked text NOT NULL,
  number_ciphertext text NOT NULL,
  number_blind_index text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  version integer NOT NULL DEFAULT 1,
  created_by text NOT NULL,
  PRIMARY KEY (tenant_id, id)
);
--> statement-breakpoint
CREATE INDEX identity_documents_school_idx ON core_tenancy.identity_documents (tenant_id, school_id);
--> statement-breakpoint
ALTER TABLE core_tenancy.identity_documents ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE core_tenancy.identity_documents FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON core_tenancy.identity_documents AS PERMISSIVE FOR ALL TO app_role, migrator_role
  USING (tenant_id = (select app.require_tenant()))
  WITH CHECK (tenant_id = (select app.require_tenant()));
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON core_tenancy.identity_documents TO app_role;
--> statement-breakpoint

-- 4. FS-TRU-06 Support Access Grants (strict FORCE RLS).
CREATE TABLE core_tenancy.support_access_grants (
  tenant_id uuid NOT NULL,
  id uuid NOT NULL,
  support_user_id text NOT NULL,
  requested_by text NOT NULL,
  approved_by text NOT NULL,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'revoked', 'expired')),
  modules text[] NOT NULL,
  reason text NOT NULL,
  valid_until timestamptz NOT NULL,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  version integer NOT NULL DEFAULT 1,
  created_by text NOT NULL,
  PRIMARY KEY (tenant_id, id)
);
--> statement-breakpoint
CREATE INDEX support_grants_user_idx ON core_tenancy.support_access_grants (tenant_id, support_user_id, status);
--> statement-breakpoint
ALTER TABLE core_tenancy.support_access_grants ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE core_tenancy.support_access_grants FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON core_tenancy.support_access_grants AS PERMISSIVE FOR ALL TO app_role, migrator_role
  USING (tenant_id = (select app.require_tenant()))
  WITH CHECK (tenant_id = (select app.require_tenant()));
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON core_tenancy.support_access_grants TO app_role;
--> statement-breakpoint

-- 5. Tamper-evident append-only audit hash chain (NFR-AUD-01..06 / T110 §3.7).
CREATE OR REPLACE FUNCTION app.audit_hash_field(val text) RETURNS text
  LANGUAGE sql IMMUTABLE
  SET search_path = pg_catalog
AS $$
  SELECT pg_catalog.octet_length(pg_catalog.convert_to(val, 'UTF8'))::text || ':' || val
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app.audit_hash_field(text) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.audit_hash_field(text) TO migrator_role;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.audit_hash_payload(
  p_prev_hash text,
  p_seq bigint,
  p_tenant_id uuid,
  p_id uuid,
  p_occurred_at timestamptz,
  p_actor text,
  p_action text,
  p_subject text,
  p_data jsonb
) RETURNS text
  LANGUAGE sql IMMUTABLE
  SET search_path = pg_catalog, app
AS $$
  SELECT app.audit_hash_field(p_prev_hash)
    || '|' || app.audit_hash_field(p_seq::text)
    || '|' || app.audit_hash_field(p_tenant_id::text)
    || '|' || app.audit_hash_field(p_id::text)
    || '|' || app.audit_hash_field(to_char(p_occurred_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'))
    || '|' || app.audit_hash_field(p_actor)
    || '|' || app.audit_hash_field(p_action)
    || '|' || app.audit_hash_field(p_subject)
    || '|' || app.audit_hash_field(p_data::text)
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app.audit_hash_payload(text, bigint, uuid, uuid, timestamptz, text, text, text, jsonb) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.audit_hash_payload(text, bigint, uuid, uuid, timestamptz, text, text, text, jsonb) TO migrator_role;
--> statement-breakpoint
CREATE TABLE core_audit.audit_chain_heads (
  tenant_id uuid NOT NULL PRIMARY KEY,
  last_seq bigint NOT NULL DEFAULT 0,
  head_hash text NOT NULL DEFAULT 'GENESIS',
  updated_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
ALTER TABLE core_audit.audit_chain_heads ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE core_audit.audit_chain_heads FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_read ON core_audit.audit_chain_heads AS PERMISSIVE FOR SELECT TO app_role
  USING (tenant_id = (select app.require_tenant()));
--> statement-breakpoint
CREATE POLICY tenant_isolation ON core_audit.audit_chain_heads AS PERMISSIVE FOR ALL TO migrator_role
  USING (tenant_id = (select app.require_tenant()))
  WITH CHECK (tenant_id = (select app.require_tenant()));
--> statement-breakpoint
GRANT SELECT ON core_audit.audit_chain_heads TO app_role;
--> statement-breakpoint
ALTER TABLE core_audit.audit_log
  ADD COLUMN seq bigint NOT NULL DEFAULT 0,
  ADD COLUMN prev_hash text NOT NULL DEFAULT 'GENESIS',
  ADD COLUMN row_hash text NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE core_audit.audit_log DISABLE TRIGGER audit_log_append_only;
--> statement-breakpoint
ALTER TABLE core_audit.audit_log NO FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE core_audit.audit_chain_heads NO FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
DO $$
DECLARE
  v_tenant uuid;
  v_row record;
  v_seq bigint;
  v_prev text;
  v_payload text;
  v_hash text;
BEGIN
  FOR v_tenant IN
    SELECT DISTINCT tenant_id FROM core_audit.audit_log ORDER BY tenant_id
  LOOP
    v_seq := 0;
    v_prev := 'GENESIS';
    FOR v_row IN
      SELECT id, occurred_at, actor, action, subject, data
      FROM core_audit.audit_log
      WHERE tenant_id = v_tenant
      ORDER BY occurred_at ASC, id ASC
    LOOP
      v_seq := v_seq + 1;
      v_payload := app.audit_hash_payload(
        v_prev,
        v_seq,
        v_tenant,
        v_row.id,
        v_row.occurred_at,
        v_row.actor,
        v_row.action,
        v_row.subject,
        v_row.data
      );
      v_hash := encode(pg_catalog.sha256(pg_catalog.convert_to(v_payload, 'UTF8')), 'hex');

      UPDATE core_audit.audit_log
      SET seq = v_seq,
          prev_hash = v_prev,
          row_hash = v_hash
      WHERE tenant_id = v_tenant AND id = v_row.id;

      v_prev := v_hash;
    END LOOP;

    INSERT INTO core_audit.audit_chain_heads (tenant_id, last_seq, head_hash, updated_at)
    VALUES (v_tenant, v_seq, v_prev, clock_timestamp())
    ON CONFLICT (tenant_id) DO UPDATE
      SET last_seq = excluded.last_seq,
          head_hash = excluded.head_hash,
          updated_at = excluded.updated_at;
  END LOOP;
END
$$;
--> statement-breakpoint
ALTER TABLE core_audit.audit_log FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE core_audit.audit_chain_heads FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE core_audit.audit_log ENABLE TRIGGER audit_log_append_only;
--> statement-breakpoint
CREATE UNIQUE INDEX audit_log_tenant_seq_uq ON core_audit.audit_log (tenant_id, seq);
--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.audit_log_chain_hash() RETURNS trigger
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path = pg_catalog, core_audit, app
AS $$
DECLARE
  v_last_seq bigint;
  v_head_hash text;
  v_payload text;
BEGIN
  IF NEW.occurred_at IS NULL THEN
    NEW.occurred_at := clock_timestamp();
  END IF;

  INSERT INTO core_audit.audit_chain_heads (tenant_id, last_seq, head_hash)
  VALUES (NEW.tenant_id, 0, 'GENESIS')
  ON CONFLICT (tenant_id) DO NOTHING;

  SELECT last_seq, head_hash INTO v_last_seq, v_head_hash
  FROM core_audit.audit_chain_heads
  WHERE tenant_id = NEW.tenant_id
  FOR UPDATE;

  NEW.seq := v_last_seq + 1;
  NEW.prev_hash := v_head_hash;

  v_payload := app.audit_hash_payload(
    NEW.prev_hash,
    NEW.seq,
    NEW.tenant_id,
    NEW.id,
    NEW.occurred_at,
    NEW.actor,
    NEW.action,
    NEW.subject,
    NEW.data
  );

  NEW.row_hash := encode(pg_catalog.sha256(pg_catalog.convert_to(v_payload, 'UTF8')), 'hex');

  UPDATE core_audit.audit_chain_heads
  SET last_seq = NEW.seq, head_hash = NEW.row_hash, updated_at = clock_timestamp()
  WHERE tenant_id = NEW.tenant_id;

  RETURN NEW;
END
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app.audit_log_chain_hash() FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.audit_log_chain_hash() TO app_role, migrator_role;
--> statement-breakpoint
CREATE TRIGGER audit_log_chain_hash BEFORE INSERT ON core_audit.audit_log
  FOR EACH ROW EXECUTE FUNCTION app.audit_log_chain_hash();

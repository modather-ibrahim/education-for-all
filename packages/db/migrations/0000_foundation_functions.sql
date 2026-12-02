-- 0000 · Foundation functions (hand-written; applied by migrator_role).
-- pg_trgm is a trusted extension: the database CREATE privilege granted to migrator_role is enough.
CREATE EXTENSION IF NOT EXISTS pg_trgm;
--> statement-breakpoint
CREATE SCHEMA IF NOT EXISTS app;
--> statement-breakpoint
-- Tenant context guard (MS-00 §1, I-1..I-4).
-- * Called explicitly by withTenant() right after set_config('app.tenant_id', $1, true), so a missing
--   or empty context fails loudly even when the target table is empty.
-- * Also called inside every RLS policy as `(select app.require_tenant())` (one InitPlan per statement).
--   NOTE: PostgreSQL never evaluates that InitPlan when the scan finds no rows, so the policy alone
--   would silently return zero rows on an empty table. That is why the explicit call above is mandatory.
-- After a SET LOCAL ends, a custom GUC reads back as '' (not NULL) on that pooled session: both are rejected.
CREATE OR REPLACE FUNCTION app.require_tenant() RETURNS uuid
  LANGUAGE plpgsql
  STABLE
  PARALLEL SAFE
  SET search_path = pg_catalog
AS $$
DECLARE
  v text := current_setting('app.tenant_id', true);
BEGIN
  IF v IS NULL OR v = '' THEN
    RAISE EXCEPTION USING
      ERRCODE = 'PT401',
      MESSAGE = 'tenant context is not set (app.tenant_id)',
      HINT = 'open the transaction through withTenant(tenantId, fn)';
  END IF;
  RETURN v::uuid;
END
$$;
--> statement-breakpoint
-- Unified Arabic/Latin normalisation (T110 §3.6, NFR-LOC-03). One definition shared by generated
-- columns and the search analyser: strips tashkeel and tatweel, unifies alef/hamza forms, alef maqsura,
-- ta marbuta, Arabic-Indic and Persian digits, lower-cases Latin, collapses whitespace.
CREATE OR REPLACE FUNCTION app.ar_normalize(input text) RETURNS text
  LANGUAGE sql
  IMMUTABLE
  STRICT
  PARALLEL SAFE
  SET search_path = pg_catalog
RETURN btrim(
  regexp_replace(
    lower(
      translate(
        regexp_replace(input, '[ً-ٰٟـ]', '', 'g'),
        'أإآٱىةؤئ٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹',
        'اااايهوي01234567890123456789'
      )
    ),
    '\s+', ' ', 'g'
  )
);

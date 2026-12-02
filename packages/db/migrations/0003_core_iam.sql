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
--> statement-breakpoint
-- DDL emitted by better-auth 1.7 getMigrations() for (user, session, account, verification), schema-qualified.
CREATE TABLE core_iam."user" ("id" text NOT NULL PRIMARY KEY, "name" text NOT NULL, "email" text NOT NULL UNIQUE, "emailVerified" boolean NOT NULL, "image" text, "createdAt" timestamptz DEFAULT CURRENT_TIMESTAMP NOT NULL, "updatedAt" timestamptz DEFAULT CURRENT_TIMESTAMP NOT NULL);
--> statement-breakpoint
CREATE TABLE core_iam."session" ("id" text NOT NULL PRIMARY KEY, "expiresAt" timestamptz NOT NULL, "token" text NOT NULL UNIQUE, "createdAt" timestamptz DEFAULT CURRENT_TIMESTAMP NOT NULL, "updatedAt" timestamptz NOT NULL, "ipAddress" text, "userAgent" text, "userId" text NOT NULL REFERENCES core_iam."user" ("id") ON DELETE CASCADE);
--> statement-breakpoint
CREATE TABLE core_iam."account" ("id" text NOT NULL PRIMARY KEY, "accountId" text NOT NULL, "providerId" text NOT NULL, "userId" text NOT NULL REFERENCES core_iam."user" ("id") ON DELETE CASCADE, "accessToken" text, "refreshToken" text, "idToken" text, "accessTokenExpiresAt" timestamptz, "refreshTokenExpiresAt" timestamptz, "scope" text, "password" text, "createdAt" timestamptz DEFAULT CURRENT_TIMESTAMP NOT NULL, "updatedAt" timestamptz NOT NULL);
--> statement-breakpoint
CREATE TABLE core_iam."verification" ("id" text NOT NULL PRIMARY KEY, "identifier" text NOT NULL, "value" text NOT NULL, "expiresAt" timestamptz NOT NULL, "createdAt" timestamptz DEFAULT CURRENT_TIMESTAMP NOT NULL, "updatedAt" timestamptz DEFAULT CURRENT_TIMESTAMP NOT NULL);
--> statement-breakpoint
CREATE INDEX "session_userId_idx" ON core_iam."session" ("userId");
--> statement-breakpoint
CREATE INDEX "account_userId_idx" ON core_iam."account" ("userId");
--> statement-breakpoint
CREATE INDEX "verification_identifier_idx" ON core_iam."verification" ("identifier");
--> statement-breakpoint
COMMENT ON SCHEMA core_iam IS 'Embedded identity provider (TADR-11). No tenant_id; exempt from FORCE RLS (app.rls_exemptions); auth_role only, behind the Auth port.';

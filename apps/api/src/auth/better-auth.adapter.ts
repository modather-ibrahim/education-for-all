// The ONLY module allowed to import `better-auth` or the identity pool (dependency-cruiser rule
// `identity-only-through-auth-adapter`). Everything else talks to identity through the AuthPort.
import { betterAuth } from 'better-auth';
import { verifyPassword } from 'better-auth/crypto';
import { createIdentityPool, type IdentityPool } from '@pc/db/iam';
import { newId, type AuthPort, type AuthSession, type UserId } from '@pc/ports';
import {
  buildOtpAuthUri,
  decryptSensitiveString,
  encryptSensitiveString,
  generateBase32Secret,
  verifyTotpCodeWithCounter,
} from './totp.js';

const STEP_UP_MAX_AGE_MS = 15 * 60_000;

export interface BetterAuthAdapterOptions {
  readonly authDbUrl: string;
  readonly secret: string;
  readonly publicUrl: string;
  readonly secureCookies: boolean;
}

/** Public self-service sign-up is closed: accounts are provisioned (MS-01) or seeded synthetically. */
const BLOCKED_PATHS = [/\/sign-up(\/|$)/];

function isBlockedSignUpPath(rawPathname: string): boolean {
  let decoded: string;
  try {
    decoded = decodeURIComponent(rawPathname);
  } catch {
    return true;
  }
  const normalized = decoded.replace(/\/+/g, '/').toLowerCase();
  return BLOCKED_PATHS.some((re) => re.test(normalized) || re.test(rawPathname.toLowerCase()));
}

export class BetterAuthAdapter implements AuthPort {
  readonly #pool: IdentityPool;
  readonly #secret: string;
  readonly #auth;

  constructor(options: BetterAuthAdapterOptions) {
    this.#pool = createIdentityPool(options.authDbUrl);
    this.#secret = options.secret;
    this.#auth = betterAuth({
      database: this.#pool,
      secret: options.secret,
      baseURL: options.publicUrl,
      basePath: '/api/auth',
      trustedOrigins: [new URL(options.publicUrl).origin],
      emailAndPassword: { enabled: true, minPasswordLength: 12 },
      session: { expiresIn: 60 * 60 * 8, updateAge: 60 * 60 },
      databaseHooks: {
        session: {
          create: {
            after: async (session) => {
              await this.#pool.query(
                `INSERT INTO core_iam.session_security (session_id, user_id, last_activity_at)
                 VALUES ($1, $2, CURRENT_TIMESTAMP)
                 ON CONFLICT (session_id) DO NOTHING`,
                [session.id, session.userId],
              );
            },
          },
        },
      },
      advanced: {
        useSecureCookies: options.secureCookies,
        database: { generateId: () => newId() },
      },
      telemetry: { enabled: false },
    });
  }

  async handle(request: Request): Promise<Response> {
    const path = new URL(request.url).pathname;
    if (isBlockedSignUpPath(path)) return new Response(null, { status: 404 });
    return this.#auth.handler(request);
  }

  async getSession(headers: Headers): Promise<AuthSession | null> {
    const result = await this.#auth.api.getSession({ headers });
    if (!result) return null;

    const userId = result.user.id as UserId;
    const sessionId = result.session.id;
    const sessionCreatedAt = new Date(result.session.createdAt);

    await this.#pool.query(
      `INSERT INTO core_iam.session_security (session_id, user_id, last_activity_at)
       VALUES ($1, $2, CURRENT_TIMESTAMP)
       ON CONFLICT (session_id) DO NOTHING`,
      [sessionId, userId],
    );

    const revRes = await this.#pool.query<{ suspended: boolean; revoked_before: Date | null }>(
      `SELECT suspended, revoked_before FROM core_iam.user_revocations WHERE user_id = $1`,
      [userId],
    );
    const revRow = revRes.rows[0];
    if (revRow?.suspended) return null;
    if (revRow?.revoked_before && sessionCreatedAt.getTime() < new Date(revRow.revoked_before).getTime()) {
      return null;
    }

    const secRes = await this.#pool.query<{
      bound_tenant_id: string | null;
      mfa_verified: boolean;
      step_up_verified_at: Date | null;
      last_activity_at: Date;
      revoked_at: Date | null;
    }>(
      `SELECT bound_tenant_id::text as bound_tenant_id, mfa_verified, step_up_verified_at, last_activity_at, revoked_at
       FROM core_iam.session_security WHERE session_id = $1`,
      [sessionId],
    );
    const secRow = secRes.rows[0];
    if (secRow?.revoked_at) return null;

    return {
      userId,
      sessionId,
      email: result.user.email,
      expiresAt: new Date(result.session.expiresAt),
      createdAt: sessionCreatedAt,
      lastActivityAt: secRow?.last_activity_at ? new Date(secRow.last_activity_at) : undefined,
      boundTenantId: secRow?.bound_tenant_id ?? undefined,
      mfaVerified: Boolean(secRow?.mfa_verified),
      stepUpVerifiedAt: secRow?.step_up_verified_at ? new Date(secRow.step_up_verified_at) : undefined,
    };
  }

  async createUserWithPassword(input: { email: string; password: string; name: string }): Promise<UserId> {
    const result = await this.#auth.api.signUpEmail({ body: input });
    return result.user.id as UserId;
  }

  async enrollTotp(
    userId: UserId,
    options?: { readonly sessionId?: string; readonly allowRotation?: boolean },
  ): Promise<{ secret: string; otpauthUri: string }> {
    const existingRes = await this.#pool.query<{ enabled: boolean }>(
      `SELECT enabled FROM core_iam.mfa_factors WHERE user_id = $1`,
      [userId],
    );
    const alreadyEnabled = Boolean(existingRes.rows[0]?.enabled);
    if (alreadyEnabled && (!options?.allowRotation || !options.sessionId)) {
      throw new Error('iam.mfa_re_enroll_requires_step_up');
    }

    const userRes = await this.#pool.query<{ email: string }>(`SELECT email FROM core_iam."user" WHERE id = $1`, [userId]);
    const email = userRes.rows[0]?.email ?? `${userId}@platform.local`;
    const secret = generateBase32Secret();
    const cipher = encryptSensitiveString(secret, this.#secret);
    const pendingSessionId = options?.sessionId ?? null;

    if (alreadyEnabled) {
      await this.#pool.query(
        `UPDATE core_iam.mfa_factors
         SET pending_ciphertext = $2, pending_session_id = $3, updated_at = CURRENT_TIMESTAMP
         WHERE user_id = $1 AND enabled = true`,
        [userId, cipher, pendingSessionId],
      );
    } else {
      await this.#pool.query(
        `INSERT INTO core_iam.mfa_factors (user_id, secret_ciphertext, pending_ciphertext, pending_session_id, enabled, updated_at)
         VALUES ($1, $2, $2, $3, false, CURRENT_TIMESTAMP)
         ON CONFLICT (user_id) DO UPDATE
           SET pending_ciphertext = excluded.pending_ciphertext,
               pending_session_id = excluded.pending_session_id,
               updated_at = CURRENT_TIMESTAMP
           WHERE core_iam.mfa_factors.enabled = false`,
        [userId, cipher, pendingSessionId],
      );
    }

    return { secret, otpauthUri: buildOtpAuthUri(email, secret) };
  }

  async confirmTotp(userId: UserId, sessionId: string, code: string): Promise<boolean> {
    return this.verifyMfa(userId, sessionId, code);
  }

  async verifyMfa(
    userId: UserId,
    sessionId: string,
    code: string,
    options?: { readonly sessionHasMfa?: boolean; readonly sessionStepUpAt?: Date },
  ): Promise<boolean> {
    const factorRes = await this.#pool.query<{
      secret_ciphertext: string;
      pending_ciphertext: string | null;
      pending_session_id: string | null;
      enabled: boolean;
      last_used_counter: string | null;
    }>(
      `SELECT secret_ciphertext, pending_ciphertext, pending_session_id, enabled, last_used_counter::text AS last_used_counter
       FROM core_iam.mfa_factors WHERE user_id = $1`,
      [userId],
    );
    const factor = factorRes.rows[0];
    if (!factor) return false;

    if (!factor.enabled) {
      const candidateCipher = factor.pending_ciphertext ?? factor.secret_ciphertext;
      const matchedCounter = verifyTotpCodeWithCounter(decryptSensitiveString(candidateCipher, this.#secret), code);
      if (matchedCounter === null) return false;

      const promoted = await this.#pool.query(
        `UPDATE core_iam.mfa_factors
         SET secret_ciphertext = $2,
             pending_ciphertext = NULL,
             pending_session_id = NULL,
             enabled = true,
             last_used_counter = $3,
             verified_at = CURRENT_TIMESTAMP,
             updated_at = CURRENT_TIMESTAMP
         WHERE user_id = $1 AND enabled = false`,
        [userId, candidateCipher, matchedCounter],
      );
      if (promoted.rowCount !== 1) return false;

      await this.#pool.query(
        `UPDATE core_iam.session_security SET mfa_verified = true, last_activity_at = CURRENT_TIMESTAMP WHERE session_id = $1 AND user_id = $2`,
        [sessionId, userId],
      );
      return true;
    }

    const activeCounter = verifyTotpCodeWithCounter(decryptSensitiveString(factor.secret_ciphertext, this.#secret), code);
    if (activeCounter !== null) {
      const claimed = await this.#pool.query(
        `UPDATE core_iam.mfa_factors
         SET last_used_counter = $2, updated_at = CURRENT_TIMESTAMP
         WHERE user_id = $1 AND enabled = true AND (last_used_counter IS NULL OR last_used_counter < $2)`,
        [userId, activeCounter],
      );
      if (claimed.rowCount !== 1) return false;

      await this.#pool.query(
        `UPDATE core_iam.session_security SET mfa_verified = true, last_activity_at = CURRENT_TIMESTAMP WHERE session_id = $1 AND user_id = $2`,
        [sessionId, userId],
      );
      return true;
    }

    if (factor.pending_ciphertext && factor.pending_session_id === sessionId) {
      const secRes = await this.#pool.query<{ mfa_verified: boolean; step_up_verified_at: Date | null }>(
        `SELECT mfa_verified, step_up_verified_at FROM core_iam.session_security WHERE session_id = $1 AND user_id = $2`,
        [sessionId, userId],
      );
      const sec = secRes.rows[0];
      const sessionHasMfa = Boolean(sec?.mfa_verified || options?.sessionHasMfa);
      const effectiveStepUpAt = sec?.step_up_verified_at ?? options?.sessionStepUpAt;
      const recentStepUp =
        effectiveStepUpAt !== undefined &&
        effectiveStepUpAt !== null &&
        Date.now() - new Date(effectiveStepUpAt).getTime() <= STEP_UP_MAX_AGE_MS;

      if (sessionHasMfa && recentStepUp) {
        const pendingCounter = verifyTotpCodeWithCounter(decryptSensitiveString(factor.pending_ciphertext, this.#secret), code);
        if (pendingCounter !== null) {
          const rotated = await this.#pool.query(
            `UPDATE core_iam.mfa_factors
             SET secret_ciphertext = pending_ciphertext,
                 pending_ciphertext = NULL,
                 pending_session_id = NULL,
                 last_used_counter = $2,
                 verified_at = CURRENT_TIMESTAMP,
                 updated_at = CURRENT_TIMESTAMP
             WHERE user_id = $1 AND pending_session_id = $3 AND pending_ciphertext IS NOT NULL`,
            [userId, pendingCounter, sessionId],
          );
          if (rotated.rowCount !== 1) return false;

          await this.#pool.query(
            `UPDATE core_iam.session_security SET mfa_verified = true, last_activity_at = CURRENT_TIMESTAMP WHERE session_id = $1 AND user_id = $2`,
            [sessionId, userId],
          );
          return true;
        }
      }
    }

    return false;
  }

  async verifyStepUp(userId: UserId, sessionId: string, input: { password?: string; totpCode?: string }): Promise<boolean> {
    const factorRes = await this.#pool.query<{ secret_ciphertext: string; enabled: boolean }>(
      `SELECT secret_ciphertext, enabled FROM core_iam.mfa_factors WHERE user_id = $1`,
      [userId],
    );
    const factor = factorRes.rows[0];

    let ok = false;
    if (factor?.enabled) {
      // Prevent password-only step-up downgrade once TOTP is enrolled, and enforce TOTP single-use counter.
      if (!input.totpCode) return false;
      const matchedCounter = verifyTotpCodeWithCounter(decryptSensitiveString(factor.secret_ciphertext, this.#secret), input.totpCode);
      if (matchedCounter === null) return false;
      const claimed = await this.#pool.query(
        `UPDATE core_iam.mfa_factors
         SET last_used_counter = $2, updated_at = CURRENT_TIMESTAMP
         WHERE user_id = $1 AND enabled = true AND (last_used_counter IS NULL OR last_used_counter < $2)`,
        [userId, matchedCounter],
      );
      ok = claimed.rowCount === 1;
    } else if (input.password) {
      const accRes = await this.#pool.query<{ password: string | null }>(
        `SELECT password FROM core_iam."account" WHERE "userId" = $1 AND "providerId" = 'credential' LIMIT 1`,
        [userId],
      );
      const hash = accRes.rows[0]?.password;
      if (hash) ok = await verifyPassword({ hash, password: input.password });
    }
    if (!ok) return false;

    await this.#pool.query(
      `UPDATE core_iam.session_security
       SET step_up_verified_at = CURRENT_TIMESTAMP, last_activity_at = CURRENT_TIMESTAMP
       WHERE session_id = $1 AND user_id = $2`,
      [sessionId, userId],
    );
    return true;
  }

  async bindSessionTenant(sessionId: string, tenantId: string): Promise<void> {
    await this.#pool.query(
      `UPDATE core_iam.session_security SET bound_tenant_id = COALESCE(bound_tenant_id, $2::uuid) WHERE session_id = $1`,
      [sessionId, tenantId],
    );
  }

  async touchSessionActivity(sessionId: string, now = new Date()): Promise<void> {
    await this.#pool.query(
      `UPDATE core_iam.session_security SET last_activity_at = $2 WHERE session_id = $1`,
      [sessionId, now],
    );
  }

  async revokeSession(sessionId: string): Promise<void> {
    await this.#pool.query(
      `UPDATE core_iam.session_security SET revoked_at = CURRENT_TIMESTAMP, revoke_reason = 'session_revoked' WHERE session_id = $1 AND revoked_at IS NULL`,
      [sessionId],
    );
  }

  async revokeUserTenantSessions(userId: UserId, tenantId: string, reason = 'revoked'): Promise<void> {
    await this.#pool.query(
      `UPDATE core_iam.session_security
       SET revoked_at = CURRENT_TIMESTAMP, revoke_reason = $3
       WHERE user_id = $1 AND bound_tenant_id = $2::uuid AND revoked_at IS NULL`,
      [userId, tenantId, reason],
    );
  }

  async revokeAllUserSessions(userId: UserId, reason = 'revoked'): Promise<void> {
    await this.#pool.query(
      `INSERT INTO core_iam.user_revocations (user_id, suspended, revoked_before, reason, updated_at)
       VALUES ($1, false, clock_timestamp(), $2, CURRENT_TIMESTAMP)
       ON CONFLICT (user_id) DO UPDATE SET revoked_before = clock_timestamp(), reason = excluded.reason, updated_at = CURRENT_TIMESTAMP`,
      [userId, reason],
    );
    await this.#pool.query(
      `UPDATE core_iam.session_security SET revoked_at = CURRENT_TIMESTAMP, revoke_reason = $2 WHERE user_id = $1 AND revoked_at IS NULL`,
      [userId, reason],
    );
  }

  async suspendUser(userId: UserId, reason: string): Promise<void> {
    await this.#pool.query(
      `INSERT INTO core_iam.user_revocations (user_id, suspended, revoked_before, reason, updated_at)
       VALUES ($1, true, clock_timestamp(), $2, CURRENT_TIMESTAMP)
       ON CONFLICT (user_id) DO UPDATE SET suspended = true, revoked_before = clock_timestamp(), reason = excluded.reason, updated_at = CURRENT_TIMESTAMP`,
      [userId, reason],
    );
    await this.#pool.query(
      `UPDATE core_iam.session_security SET revoked_at = CURRENT_TIMESTAMP, revoke_reason = $2 WHERE user_id = $1 AND revoked_at IS NULL`,
      [userId, reason],
    );
  }

  async isUserSuspended(userId: UserId): Promise<boolean> {
    const res = await this.#pool.query<{ suspended: boolean }>(
      `SELECT suspended FROM core_iam.user_revocations WHERE user_id = $1`,
      [userId],
    );
    return Boolean(res.rows[0]?.suspended);
  }

  async hasTotpEnabled(userId: UserId): Promise<boolean> {
    const res = await this.#pool.query<{ enabled: boolean }>(
      `SELECT enabled FROM core_iam.mfa_factors WHERE user_id = $1`,
      [userId],
    );
    return Boolean(res.rows[0]?.enabled);
  }

  async close(): Promise<void> {
    await this.#pool.end();
  }
}

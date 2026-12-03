import type { UserId } from './ids.js';

export interface AuthSession {
  readonly userId: UserId;
  readonly sessionId: string;
  readonly email: string;
  readonly expiresAt: Date;
  readonly createdAt?: Date;
  readonly lastActivityAt?: Date;
  readonly boundTenantId?: string;
  readonly mfaVerified?: boolean;
  readonly stepUpVerifiedAt?: Date;
}

/**
 * Identity port (TADR-11). The embedded provider is the default adapter; SSO is a cloud adapter.
 * Nothing outside the adapter may touch identity tables (schema `core_iam`).
 */
export interface AuthPort {
  /** Handles the provider's own HTTP endpoints (sign-in, sign-out, ...). */
  handle(request: Request): Promise<Response>;
  /** Resolves the session carried by request headers (cookie or bearer). */
  getSession(headers: Headers): Promise<AuthSession | null>;
  /** Creates a user with a password. Used by provisioning and synthetic seeding only. */
  createUserWithPassword(input: { email: string; password: string; name: string }): Promise<UserId>;
  /** Generates and persists a pending encrypted TOTP secret for enrollment or step-up-gated rotation (MS-01 S2). */
  enrollTotp(
    userId: UserId,
    options?: { readonly sessionId?: string; readonly allowRotation?: boolean },
  ): Promise<{ secret: string; otpauthUri: string }>;
  /** Confirms TOTP enrollment on first valid 6-digit code and marks session MFA verified. */
  confirmTotp(userId: UserId, sessionId: string, code: string): Promise<boolean>;
  /** Verifies TOTP code on an existing factor (or session-bound pending rotation with recent step-up) and elevates session MFA status. */
  verifyMfa(
    userId: UserId,
    sessionId: string,
    code: string,
    options?: { readonly sessionHasMfa?: boolean; readonly sessionStepUpAt?: Date },
  ): Promise<boolean>;
  /** Verifies recent step-up challenge (TOTP code or current password) and stamps stepUpVerifiedAt. */
  verifyStepUp(userId: UserId, sessionId: string, input: { password?: string; totpCode?: string }): Promise<boolean>;
  /** Binds the active session to its resolved tenant (BFF session-tenant binding). */
  bindSessionTenant(sessionId: string, tenantId: string): Promise<void>;
  /** Updates sliding idle-timeout activity timestamp for the session. */
  touchSessionActivity(sessionId: string, now?: Date): Promise<void>;
  /** Revokes a single session immediately (idle timeout / sign-out). */
  revokeSession(sessionId: string): Promise<void>;
  /** Revokes all active sessions for a user in a single tenant immediately on next request. */
  revokeUserTenantSessions(userId: UserId, tenantId: string, reason?: string): Promise<void>;
  /** Revokes all active sessions for a user immediately on next request (AC-004). */
  revokeAllUserSessions(userId: UserId, reason?: string): Promise<void>;
  /** Platform-admin (RT-P1) global identity suspension and revocation of all sessions across tenants. */
  suspendUser(userId: UserId, reason: string): Promise<void>;
  /** Returns whether the identity is currently suspended. */
  isUserSuspended(userId: UserId): Promise<boolean>;
  /** Returns whether the user has a confirmed TOTP factor enrolled. */
  hasTotpEnabled(userId: UserId): Promise<boolean>;
}

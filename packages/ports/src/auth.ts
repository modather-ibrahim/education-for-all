import type { UserId } from './ids.js';

export interface AuthSession {
  readonly userId: UserId;
  readonly sessionId: string;
  readonly email: string;
  readonly expiresAt: Date;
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
}

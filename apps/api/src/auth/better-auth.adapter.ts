// The ONLY module allowed to import `better-auth` or the identity pool (dependency-cruiser rule
// `auth-adapter-only`). Everything else talks to identity through the AuthPort.
import { betterAuth } from 'better-auth';
import { createIdentityPool, type IdentityPool } from '@pc/db/iam';
import { newId, type AuthPort, type AuthSession, type UserId } from '@pc/ports';

export interface BetterAuthAdapterOptions {
  readonly authDbUrl: string;
  readonly secret: string;
  readonly publicUrl: string;
  readonly secureCookies: boolean;
}

/** Public self-service sign-up is closed: accounts are provisioned (MS-01) or seeded synthetically. */
const BLOCKED_PATHS = [/\/sign-up(\/|$)/];

export class BetterAuthAdapter implements AuthPort {
  readonly #pool: IdentityPool;
  readonly #auth;

  constructor(options: BetterAuthAdapterOptions) {
    this.#pool = createIdentityPool(options.authDbUrl);
    this.#auth = betterAuth({
      database: this.#pool,
      secret: options.secret,
      baseURL: options.publicUrl,
      basePath: '/api/auth',
      trustedOrigins: [new URL(options.publicUrl).origin],
      emailAndPassword: { enabled: true, minPasswordLength: 12 },
      session: { expiresIn: 60 * 60 * 8, updateAge: 60 * 60 },
      advanced: {
        useSecureCookies: options.secureCookies,
        database: { generateId: () => newId() },
      },
      telemetry: { enabled: false },
    });
  }

  async handle(request: Request): Promise<Response> {
    const path = new URL(request.url).pathname;
    if (BLOCKED_PATHS.some((re) => re.test(path))) return new Response(null, { status: 404 });
    return this.#auth.handler(request);
  }

  async getSession(headers: Headers): Promise<AuthSession | null> {
    const result = await this.#auth.api.getSession({ headers });
    if (!result) return null;
    return {
      userId: result.user.id as UserId,
      sessionId: result.session.id,
      email: result.user.email,
      expiresAt: new Date(result.session.expiresAt),
      mfaVerified: false,
      stepUpVerifiedAt: undefined,
    };
  }

  async createUserWithPassword(input: { email: string; password: string; name: string }): Promise<UserId> {
    const result = await this.#auth.api.signUpEmail({ body: input });
    return result.user.id as UserId;
  }

  async close(): Promise<void> {
    await this.#pool.end();
  }
}

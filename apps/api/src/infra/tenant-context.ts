import { Inject, Injectable } from '@nestjs/common';
import { ClsService } from 'nestjs-cls';
import type { SupportGrant } from '@pc/authz';
import type { Database, TenantScope, TenantTx } from '@pc/db';
import type { TenantId, UserId } from '@pc/ports';
import { DATABASE } from '../tokens.js';

export interface MembershipRecord {
  readonly id: string;
  readonly role: string;
  readonly schoolId: string | null;
  readonly assuranceLevel: number;
}

export interface AuthorizedTargetScope {
  readonly tenantWide: boolean;
  readonly allowedSchoolIds: readonly string[];
}

export interface Principal {
  readonly userId: UserId;
  readonly sessionId: string;
  readonly email: string;
  readonly tenantId: TenantId;
  readonly roles: readonly string[];
  readonly memberships: readonly MembershipRecord[];
  readonly assuranceLevel: 0 | 1 | 2 | 3;
  readonly hasMfa: boolean;
  readonly stepUpVerifiedAt?: Date;
  readonly supportGrant?: SupportGrant;
  readonly enabledModules: readonly string[];
  readonly entitlements: readonly string[];
  readonly killSwitches: readonly string[];
  readonly mfaRequiredRoleCategories: readonly string[];
  readonly tenantSchoolIds: readonly string[];
}

/**
 * Request-scoped tenant context carried by AsyncLocalStorage (nestjs-cls).
 * The tenant id is set by the session guard from the authorised session + verified membership,
 * never from a client parameter alone. The transaction is opened ONLY through Database.withTenant.
 */
@Injectable()
export class TenantContext {
  constructor(
    @Inject(ClsService) private readonly cls: ClsService,
    @Inject(DATABASE) private readonly db: Database,
  ) {}

  setPrincipal(principal: Principal): void {
    this.cls.set('principal', principal);
  }

  principal(): Principal {
    const p = this.cls.get<Principal | undefined>('principal');
    if (!p) throw new Error('no authenticated principal in context');
    return p;
  }

  setAuthorizedTargetScope(scope: AuthorizedTargetScope): void {
    this.cls.set('authorizedTargetScope', scope);
  }

  authorizedTargetScope(): AuthorizedTargetScope | undefined {
    return this.cls.get<AuthorizedTargetScope | undefined>('authorizedTargetScope');
  }

  /** Runs `fn` in a tenant transaction and exposes it to nested services via CLS (`currentTx()`). */
  async transaction<T>(fn: (tx: TenantTx, scope: TenantScope) => Promise<T>): Promise<T> {
    const { tenantId } = this.principal();
    return this.db.withTenant(tenantId, async (tx, scope) =>
      this.cls.run({ ifNested: 'inherit' }, async () => {
        this.cls.set('tx', tx);
        this.cls.set('scope', scope);
        return fn(tx, scope);
      }),
    );
  }

  currentTx(): TenantTx {
    const tx = this.cls.get<TenantTx | undefined>('tx');
    if (!tx) throw new Error('no tenant transaction in context');
    return tx;
  }
}

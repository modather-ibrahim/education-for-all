import { type DynamicModule, Module } from '@nestjs/common';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR, APP_PIPE, DiscoveryModule } from '@nestjs/core';
import { ClsModule } from 'nestjs-cls';
import { ZodSerializerInterceptor, ZodValidationPipe } from 'nestjs-zod';
import type { Database } from '@pc/db';
import type { AuthPort, StoragePort } from '@pc/ports';
import type { ApiConfig } from './config.js';
import { AuthzController } from './controllers/authz.controller.js';
import { DocumentsController } from './controllers/documents.controller.js';
import { FilesController } from './controllers/files.controller.js';
import { HealthController } from './controllers/health.controller.js';
import { IamController } from './controllers/iam.controller.js';
import { IdentityDocumentsController } from './controllers/identity-documents.controller.js';
import { MeController } from './controllers/me.controller.js';
import { SchoolsController } from './controllers/schools.controller.js';
import { TrustController } from './controllers/trust.controller.js';
import { AuthzGuard } from './auth/authz.guard.js';
import { ResourcePolicyLoader } from './auth/resource-policy.loader.js';
import { RoutePolicyVerifier } from './auth/route-policy.verifier.js';
import { SessionGuard } from './auth/session.guard.js';
import { ProblemFilter } from './infra/problem.filter.js';
import { TenantContext } from './infra/tenant-context.js';
import { AUTH_PORT, CONFIG, DATABASE, STORAGE_PORT } from './tokens.js';

export interface AppDependencies {
  readonly config: ApiConfig;
  readonly database: Database;
  readonly auth: AuthPort;
  readonly storage: StoragePort;
}

@Module({})
export class AppModule {
  static forRoot(deps: AppDependencies): DynamicModule {
    return {
      module: AppModule,
      imports: [DiscoveryModule, ClsModule.forRoot({ global: true, middleware: { mount: true, generateId: true } })],
      controllers: [
        HealthController,
        MeController,
        FilesController,
        SchoolsController,
        DocumentsController,
        AuthzController,
        IamController,
        IdentityDocumentsController,
        TrustController,
      ],
      providers: [
        { provide: CONFIG, useValue: deps.config },
        { provide: DATABASE, useValue: deps.database },
        { provide: AUTH_PORT, useValue: deps.auth },
        { provide: STORAGE_PORT, useValue: deps.storage },
        TenantContext,
        ResourcePolicyLoader,
        RoutePolicyVerifier,
        { provide: APP_GUARD, useClass: SessionGuard },
        { provide: APP_GUARD, useClass: AuthzGuard },
        { provide: APP_PIPE, useClass: ZodValidationPipe },
        { provide: APP_INTERCEPTOR, useClass: ZodSerializerInterceptor },
        { provide: APP_FILTER, useClass: ProblemFilter },
      ],
    };
  }
}

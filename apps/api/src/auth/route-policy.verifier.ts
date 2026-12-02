import { Inject, Injectable, type OnApplicationBootstrap, RequestMethod } from '@nestjs/common';
import { METHOD_METADATA } from '@nestjs/common/constants.js';
import { DiscoveryService, MetadataScanner, Reflector } from '@nestjs/core';
import { isKnownPermission } from '@pc/authz';
import { AUTHZ_POLICY_KEY, type RouteAuthzPolicy } from './authz.decorator.js';

/**
 * Runtime boot guard (`B5` / `AZT-42`): inspects EVERY registered NestJS controller and HTTP handler
 * via DiscoveryService. Fails startup immediately if any endpoint lacks an explicit `@PublicRoute()`,
 * `@AuthenticatedSelfRoute()`, or valid closed-catalog `@RequirePermission(...)`.
 */
@Injectable()
export class RoutePolicyVerifier implements OnApplicationBootstrap {
  constructor(
    @Inject(DiscoveryService) private readonly discovery: DiscoveryService,
    @Inject(MetadataScanner) private readonly scanner: MetadataScanner,
    @Inject(Reflector) private readonly reflector: Reflector,
  ) {}

  onApplicationBootstrap(): void {
    const violations: string[] = [];
    for (const wrapper of this.discovery.getControllers()) {
      const instance = wrapper.instance as Record<string, unknown> | undefined;
      const metatype = wrapper.metatype;
      if (!instance || !metatype) continue;
      const prototype = Object.getPrototypeOf(instance) as object;

      for (const methodName of this.scanner.getAllMethodNames(prototype)) {
        const handler = instance[methodName];
        if (typeof handler !== 'function') continue;
        const httpMethod = Reflect.getMetadata(METHOD_METADATA, handler) as RequestMethod | undefined;
        if (httpMethod === undefined) continue;

        const policy = this.reflector.getAllAndOverride<RouteAuthzPolicy | undefined>(AUTHZ_POLICY_KEY, [
          handler,
          metatype,
        ]);
        if (!policy) {
          violations.push(`${metatype.name}.${methodName}: missing authorization policy decorator`);
          continue;
        }
        if (policy.mode === 'permission' && !isKnownPermission(policy.permission)) {
          violations.push(`${metatype.name}.${methodName}: unknown permission "${policy.permission}"`);
        }
      }
    }

    if (violations.length > 0) {
      throw new Error(`RoutePolicyVerifier failed (AZT-42):\n${violations.join('\n')}`);
    }
  }
}

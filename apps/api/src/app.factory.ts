import 'reflect-metadata';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { VersioningType } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import multipart from '@fastify/multipart';
import fastifyStatic from '@fastify/static';
import { createDatabase } from '@pc/db';
import { LocalStorageAdapter } from '@pc/ports/local-storage';
import type { AuthPort } from '@pc/ports';
import { AppModule, type AppDependencies } from './app.module.js';
import { BetterAuthAdapter } from './auth/better-auth.adapter.js';
import { toWebHeaders } from './auth/session.guard.js';
import type { ApiConfig } from './config.js';

export interface ApiApp {
  readonly app: NestFastifyApplication;
  close(): Promise<void>;
}

/** Wires the real adapters from configuration (used by main.ts and by integration tests). */
export function createDependencies(config: ApiConfig): AppDependencies & { closeAll(): Promise<void> } {
  const database = createDatabase({ url: config.appDbUrl, applicationName: 'api' });
  const auth = new BetterAuthAdapter({
    authDbUrl: config.authDbUrl,
    secret: config.authSecret,
    publicUrl: config.publicUrl,
    secureCookies: config.publicUrl.startsWith('https://'),
  });
  return {
    config,
    database,
    auth,
    storage: new LocalStorageAdapter(config.dataDir),
    async closeAll() {
      await database.close();
      await auth.close();
    },
  };
}

/** Mounts the identity provider's own endpoints under /api/auth/* through the Auth port. */
function mountAuthRoutes(app: NestFastifyApplication, auth: AuthPort, publicUrl: string): void {
  const fastify = app.getHttpAdapter().getInstance();
  fastify.route({
    method: ['GET', 'POST'],
    url: '/api/auth/*',
    handler: async (req, reply) => {
      const url = new URL(req.url, publicUrl);
      const hasBody = req.method !== 'GET' && req.body !== undefined;
      const response = await auth.handle(
        new Request(url, {
          method: req.method,
          headers: toWebHeaders(req.headers),
          ...(hasBody ? { body: typeof req.body === 'string' ? req.body : JSON.stringify(req.body) } : {}),
        }),
      );
      reply.status(response.status);
      response.headers.forEach((value, key) => {
        if (key.toLowerCase() !== 'set-cookie') void reply.header(key, value);
      });
      const cookies = response.headers.getSetCookie();
      if (cookies.length) void reply.header('set-cookie', cookies);
      return reply.send(response.body ? Buffer.from(await response.arrayBuffer()) : null);
    },
  });
}

export async function createApiApp(deps: AppDependencies & { closeAll?(): Promise<void> }): Promise<ApiApp> {
  const { config } = deps;
  const https = config.tls ? { key: readFileSync(config.tls.keyFile), cert: readFileSync(config.tls.certFile) } : null;
  const adapter = new FastifyAdapter({ trustProxy: true, bodyLimit: 1024 * 1024, ...(https ? { https } : {}) });
  const app = await NestFactory.create<NestFastifyApplication>(AppModule.forRoot(deps), adapter, { logger: config.profile === 'test' ? ['error'] : ['log', 'warn', 'error'] });
  app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });
  await app.register(multipart, { limits: { fileSize: config.maxUploadBytes, files: 1, fields: 5 }, throwFileSizeLimit: true });
  mountAuthRoutes(app, deps.auth, config.publicUrl);
  if (config.webDist) {
    // Self-hosted web client (fonts and assets included): no CDN, works with no internet in `lan`.
    const root = resolve(config.webDist);
    await app.register(fastifyStatic, { root, prefix: '/', wildcard: false });
    // SPA fallback as the lowest-priority route (Nest owns the not-found handler). API paths never fall back.
    app.getHttpAdapter().getInstance().get('/*', (req, reply) => {
      if (req.url.startsWith('/v1/') || req.url.startsWith('/api/')) {
        return reply.status(404).header('content-type', 'application/problem+json').send({ type: 'urn:problem:resource.not_found', code: 'resource.not_found', status: 404, title: 'Not found', traceId: String(req.id) });
      }
      return reply.sendFile('index.html', root);
    });
  }
  await app.init();
  return {
    app,
    async close() {
      await app.close();
      await deps.closeAll?.();
    },
  };
}

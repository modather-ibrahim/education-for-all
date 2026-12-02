import type { INestApplication } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule, type OpenAPIObject } from '@nestjs/swagger';
import { cleanupOpenApiDoc } from 'nestjs-zod';

/** OpenAPI 3.1 document generated from the Zod contracts (single source; T110 §4.1, NFR-MNT-04). */
export function buildOpenApi(app: INestApplication, version: string): OpenAPIObject {
  const config = new DocumentBuilder()
    .setOpenAPIVersion('3.1.0')
    .setTitle('platform-core API')
    .setDescription('MS-00 foundation endpoints. Errors use application/problem+json with native Arabic/English titles.')
    .setVersion(version)
    .addCookieAuth('better-auth.session_token')
    .build();
  return cleanupOpenApiDoc(SwaggerModule.createDocument(app, config), { version: '3.1' });
}

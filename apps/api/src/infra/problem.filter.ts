import { type ArgumentsHost, Catch, type ExceptionFilter, HttpException, Logger } from '@nestjs/common';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { ZodValidationException } from 'nestjs-zod';
import { CurriculumNotPermittedError } from '@pc/profiles';
import { isTenantContextError, OperationConflictError } from '@pc/db';
import { negotiateLocale, t, type MessageKey } from '@pc/i18n';
import type { Problem } from '@pc/contracts';

interface Mapped {
  status: number;
  code: string;
  errors?: Array<{ field: string; code: string }>;
}

const HTTP_CODES: Record<number, string> = {
  401: 'auth.unauthenticated',
  403: 'auth.not_a_member',
  404: 'resource.not_found',
  413: 'files.too_large',
  422: 'request.invalid',
};

function map(error: unknown): Mapped {
  if (error instanceof ZodValidationException) {
    const issues = (error.getZodError() as { issues?: Array<{ path: PropertyKey[] }> }).issues ?? [];
    return { status: 422, code: 'request.invalid', errors: issues.map((i) => ({ field: i.path.map(String).join('.'), code: 'request.invalid' })) };
  }
  if (error instanceof OperationConflictError) return { status: 409, code: 'operation.payload_mismatch' };
  if (error instanceof CurriculumNotPermittedError) return { status: 422, code: 'curriculum.not_permitted' };
  if (isTenantContextError(error)) return { status: 404, code: 'tenant.context_missing' };
  const fastifyCode = (error as { code?: unknown })?.code;
  if (fastifyCode === 'FST_REQ_FILE_TOO_LARGE' || fastifyCode === 'FST_FILES_LIMIT') return { status: 413, code: 'files.too_large' };
  if (fastifyCode === 'FST_INVALID_MULTIPART_CONTENT_TYPE') return { status: 422, code: 'files.missing' };
  if (error instanceof HttpException) {
    const status = error.getStatus();
    const message = typeof error.getResponse() === 'string' ? (error.getResponse() as string) : error.message;
    const code = /^[a-z_]+\.[a-z_.]+$/.test(message) ? message : (HTTP_CODES[status] ?? 'internal');
    return { status, code };
  }
  return { status: 500, code: 'internal' };
}

/** Problem-details envelope with native Arabic/English text from the message catalog (T110 §4.2). */
@Catch()
export class ProblemFilter implements ExceptionFilter {
  private readonly logger = new Logger('Problem');

  catch(exception: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const req = http.getRequest<FastifyRequest>();
    const reply = http.getResponse<FastifyReply>();
    const mapped = map(exception);
    if (mapped.status >= 500) this.logger.error(exception instanceof Error ? exception.stack : String(exception));
    const locale = negotiateLocale(req.headers['accept-language']);
    const key = `errors.${mapped.code}` as MessageKey;
    const body: Problem = {
      type: `urn:problem:${mapped.code}`,
      code: mapped.code,
      status: mapped.status,
      title: t(locale, key) ?? t(locale, 'errors.internal'),
      ...(mapped.errors ? { errors: mapped.errors } : {}),
      traceId: String(req.id),
    };
    void reply.status(mapped.status).header('content-type', 'application/problem+json').header('content-language', locale).send(body);
  }
}

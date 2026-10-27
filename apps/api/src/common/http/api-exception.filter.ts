import { type ArgumentsHost, Catch, type ExceptionFilter, Logger } from '@nestjs/common';
import { type Response } from 'express';

import { toHttpError } from './http-error.mapper.js';

/** Turns every exception on a REST route into the failure envelope (see {@link toHttpError}). */
@Catch()
export class ApiExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(ApiExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): unknown {
    // Not a REST call: hand the error back so GraphQL can format it (step 6).
    if (host.getType() !== 'http') {
      return exception;
    }
    const { status, body } = toHttpError(exception);
    if (body.error.code === 'INTERNAL_SERVER_ERROR') {
      this.logger.error(
        exception instanceof Error ? (exception.stack ?? exception.message) : exception,
      );
    }
    host.switchToHttp().getResponse<Response>().status(status).json(body);
    return undefined;
  }
}

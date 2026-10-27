import { type INestApplication } from '@nestjs/common';

import { ApiExceptionFilter } from './common/http/api-exception.filter.js';
import { EnvelopeInterceptor } from './common/http/envelope.interceptor.js';

export const API_PREFIX = 'api/v1';

/** App-wide HTTP setup shared by `main.ts` and the tests, so both run the same configuration. */
export function configureApp<T extends INestApplication>(app: T): T {
  app.setGlobalPrefix(API_PREFIX);
  app.useGlobalFilters(new ApiExceptionFilter());
  app.useGlobalInterceptors(new EnvelopeInterceptor());
  app.enableShutdownHooks();
  return app;
}

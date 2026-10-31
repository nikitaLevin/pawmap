import { type INestApplication } from '@nestjs/common';
import cookieParser from 'cookie-parser';

import { setupApiDocs } from './common/http/api-docs.js';
import { API_PREFIX } from './common/http/api-prefix.js';
import { ApiExceptionFilter } from './common/http/api-exception.filter.js';
import { EnvelopeInterceptor } from './common/http/envelope.interceptor.js';

export interface AppSetupOptions {
  /** Serve Swagger at `/api/docs`. Off in production (PLAN §5.2). */
  readonly apiDocs?: boolean;
}

/** App-wide HTTP setup shared by `main.ts` and the tests, so both run the same configuration. */
export function configureApp<T extends INestApplication>(app: T, options: AppSetupOptions = {}): T {
  app.setGlobalPrefix(API_PREFIX);
  // Parses `Cookie` into `req.cookies`; only the auth routes read it (the refresh cookie).
  app.use(cookieParser());
  app.useGlobalFilters(new ApiExceptionFilter());
  app.useGlobalInterceptors(new EnvelopeInterceptor());
  app.enableShutdownHooks();
  if (options.apiDocs === true) {
    setupApiDocs(app);
  }
  return app;
}

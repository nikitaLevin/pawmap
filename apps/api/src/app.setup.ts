import { type INestApplication } from '@nestjs/common';
import cookieParser from 'cookie-parser';
import { type Express } from 'express';

import { setupApiDocs } from './common/http/api-docs.js';
import { API_PREFIX } from './common/http/api-prefix.js';
import { ApiExceptionFilter } from './common/http/api-exception.filter.js';
import { EnvelopeInterceptor } from './common/http/envelope.interceptor.js';
import { FLY_PRIVATE_NETWORK } from './common/http/fly-network.js';

export interface AppSetupOptions {
  /** Serve Swagger at `/api/docs`. Off in production (PLAN §5.2). */
  readonly apiDocs?: boolean;
  /**
   * Peers whose `X-Forwarded-For` Express believes (`trust proxy`). Only Fly's private network by
   * default, so a public client cannot choose its own rate-limit bucket (F5).
   */
  readonly trustedProxies?: readonly string[];
}

/** App-wide HTTP setup shared by `main.ts` and the tests, so both run the same configuration. */
export function configureApp<T extends INestApplication>(app: T, options: AppSetupOptions = {}): T {
  app.setGlobalPrefix(API_PREFIX);
  // Nest types the adapter's instance as `any`; the app always runs on platform-express.
  const express: unknown = app.getHttpAdapter().getInstance();
  (express as Express).set('trust proxy', [...(options.trustedProxies ?? [FLY_PRIVATE_NETWORK])]);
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

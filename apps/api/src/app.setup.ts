import { type INestApplication } from '@nestjs/common';

export const API_PREFIX = 'api/v1';

/** App-wide HTTP setup shared by `main.ts` and the tests, so both run the same configuration. */
export function configureApp<T extends INestApplication>(app: T): T {
  app.setGlobalPrefix(API_PREFIX);
  app.enableShutdownHooks();
  return app;
}

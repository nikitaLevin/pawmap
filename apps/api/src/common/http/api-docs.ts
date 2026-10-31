import { type INestApplication } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';

import { REFRESH_COOKIE_NAME } from '../../modules/auth/refresh-cookie.js';

/** Swagger UI at `/api/docs`, the JSON document at `/api/docs-json`. */
export const API_DOCS_PATH = 'api/docs';

/** Mounts Swagger for the REST API (PLAN §5.2). Never called in production. */
export function setupApiDocs(app: INestApplication): void {
  const config = new DocumentBuilder()
    .setTitle('pawmap REST API')
    .setDescription(
      'Auth, uploads, health, GDPR export and admin. Everything else is GraphQL at /graphql.',
    )
    .setVersion('1')
    .addBearerAuth()
    .addCookieAuth(REFRESH_COOKIE_NAME)
    .build();
  SwaggerModule.setup(API_DOCS_PATH, app, SwaggerModule.createDocument(app, config));
}

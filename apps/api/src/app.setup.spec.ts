import {
  Body,
  Controller,
  Get,
  type INestApplication,
  Ip,
  NotFoundException,
  Post,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { apiFailureSchema, apiSuccessSchema } from '@pawmap/shared-types';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { z } from 'zod';

import { type AppSetupOptions, configureApp } from './app.setup.js';
import { ConflictError } from './common/errors/domain-error.js';

type App = Parameters<typeof request>[0];

@Controller('probe')
class ProbeController {
  @Get('data')
  data(): { readonly name: string } {
    return { name: 'Rex' };
  }

  @Get('empty')
  empty(): void {
    return undefined;
  }

  @Get('conflict')
  conflict(): never {
    throw new ConflictError('Already friends');
  }

  @Get('not-found')
  notFound(): never {
    throw new NotFoundException('No such dog');
  }

  @Get('crash')
  crash(): never {
    throw new Error('connection to 10.0.0.3 refused');
  }

  @Get('ip')
  ip(@Ip() ip: string): { readonly ip: string } {
    return { ip };
  }

  @Post('echo')
  echo(@Body() body: unknown): unknown {
    return body;
  }
}

/** Above body-parser's default 100 kB JSON limit. */
const OVERSIZED_JSON = JSON.stringify({ bio: 'x'.repeat(200_000) });

describe('configureApp (REST envelope and error filter)', () => {
  let app: INestApplication<App>;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ controllers: [ProbeController] }).compile();
    app = configureApp(moduleRef.createNestApplication<INestApplication<App>>({ logger: false }));
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('wraps handler results in a success envelope', async () => {
    const response = await request(app.getHttpServer()).get('/api/v1/probe/data');

    expect(response.status).toBe(200);
    expect(apiSuccessSchema(z.object({ name: z.string() })).parse(response.body).data).toEqual({
      name: 'Rex',
    });
  });

  it('uses null data when a handler returns nothing', async () => {
    const response = await request(app.getHttpServer()).get('/api/v1/probe/empty');

    expect(response.body).toEqual({ success: true, data: null, error: null, meta: null });
  });

  it('maps a domain error to its status and error code', async () => {
    const response = await request(app.getHttpServer()).get('/api/v1/probe/conflict');

    expect(response.status).toBe(409);
    expect(apiFailureSchema.parse(response.body).error).toEqual({
      code: 'CONFLICT',
      message: 'Already friends',
    });
  });

  it('maps a Nest HttpException to the failure envelope', async () => {
    const response = await request(app.getHttpServer()).get('/api/v1/probe/not-found');

    expect(response.status).toBe(404);
    expect(apiFailureSchema.parse(response.body).error.code).toBe('NOT_FOUND');
  });

  it('answers unknown routes with a NOT_FOUND envelope', async () => {
    const response = await request(app.getHttpServer()).get('/api/v1/nope');

    expect(response.status).toBe(404);
    expect(apiFailureSchema.parse(response.body).error.code).toBe('NOT_FOUND');
  });

  it('hides internals of unexpected errors behind a generic 500', async () => {
    const response = await request(app.getHttpServer()).get('/api/v1/probe/crash');

    expect(response.status).toBe(500);
    expect(apiFailureSchema.parse(response.body).error).toEqual({
      code: 'INTERNAL_SERVER_ERROR',
      message: 'Internal server error',
    });
    expect(JSON.stringify(response.body)).not.toContain('10.0.0.3');
  });

  it('answers malformed JSON with a 400 BAD_USER_INPUT envelope', async () => {
    const response = await request(app.getHttpServer())
      .post('/api/v1/probe/echo')
      .set('content-type', 'application/json')
      .send('{bad');

    expect(response.status).toBe(400);
    expect(apiFailureSchema.parse(response.body).error.code).toBe('BAD_USER_INPUT');
  });

  it('answers an oversized body with a 413 envelope, not a 500', async () => {
    const response = await request(app.getHttpServer())
      .post('/api/v1/probe/echo')
      .set('content-type', 'application/json')
      .send(OVERSIZED_JSON);

    expect(response.status).toBe(413);
    expect(apiFailureSchema.parse(response.body).error.code).toBe('BAD_USER_INPUT');
  });

  it('only serves routes under the /api/v1 prefix', async () => {
    const response = await request(app.getHttpServer()).get('/probe/data');

    expect(response.status).toBe(404);
  });
});

describe('configureApp (trusted proxies)', () => {
  const ipSchema = apiSuccessSchema(z.object({ ip: z.string() }));

  async function resolvedIp(options: AppSetupOptions, forwardedFor: string): Promise<string> {
    const moduleRef = await Test.createTestingModule({ controllers: [ProbeController] }).compile();
    const app = configureApp(
      moduleRef.createNestApplication<INestApplication<App>>({ logger: false }),
      options,
    );
    await app.init();
    try {
      const response = await request(app.getHttpServer())
        .get('/api/v1/probe/ip')
        .set('X-Forwarded-For', forwardedFor);
      return ipSchema.parse(response.body).data.ip;
    } finally {
      await app.close();
    }
  }

  it('ignores X-Forwarded-For from outside Fly’s private network by default', async () => {
    const ip = await resolvedIp({}, '203.0.113.9');

    expect(ip).not.toBe('203.0.113.9');
    expect(ip).toMatch(/127\.0\.0\.1|::1/);
  });

  it('takes the client address from X-Forwarded-For when the peer is a trusted proxy', async () => {
    const ip = await resolvedIp({ trustedProxies: ['loopback'] }, '203.0.113.9');

    expect(ip).toBe('203.0.113.9');
  });

  it('stops at the first untrusted hop, so a client cannot prepend a spoofed address', async () => {
    const ip = await resolvedIp({ trustedProxies: ['loopback'] }, '198.51.100.1, 203.0.113.9');

    expect(ip).toBe('203.0.113.9');
  });
});

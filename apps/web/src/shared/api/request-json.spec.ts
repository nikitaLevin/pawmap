import { delay, http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { z } from 'zod';

import { ApiRequestError } from './api-error';
import { requestJson } from './request-json';

const BASE = 'http://localhost';
const nameSchema = z.object({ name: z.string() });
const server = setupServer();

function envelope(data: unknown) {
  return { success: true, data, error: null, meta: null };
}

function failure(code: string, message: string) {
  return { success: false, data: null, error: { code, message }, meta: null };
}

async function caught(promise: Promise<unknown>): Promise<ApiRequestError> {
  try {
    await promise;
  } catch (error: unknown) {
    if (error instanceof ApiRequestError) {
      return error;
    }
    throw error;
  }
  throw new Error('expected the request to fail');
}

beforeAll(() => {
  server.listen({ onUnhandledFrame: 'error' });
});
afterEach(() => {
  server.resetHandlers();
});
afterAll(() => {
  server.close();
});

describe('requestJson', () => {
  it('returns the data of a success envelope, parsed with the schema', async () => {
    server.use(http.get(`${BASE}/api/v1/dog`, () => HttpResponse.json(envelope({ name: 'Rex' }))));

    const data = await requestJson('/api/v1/dog', { schema: nameSchema, baseUrl: BASE });

    expect(data).toEqual({ name: 'Rex' });
  });

  it('sends a JSON body and the bearer token', async () => {
    let seen: { body: unknown; auth: string | null; type: string | null } | undefined;
    server.use(
      http.post(`${BASE}/api/v1/echo`, async ({ request }) => {
        seen = {
          body: await request.json(),
          auth: request.headers.get('authorization'),
          type: request.headers.get('content-type'),
        };
        return HttpResponse.json(envelope({ name: 'ok' }));
      }),
    );

    await requestJson('/api/v1/echo', {
      method: 'POST',
      body: { a: 1 },
      accessToken: 'token-1',
      schema: nameSchema,
      baseUrl: BASE,
    });

    expect(seen).toEqual({ body: { a: 1 }, auth: 'Bearer token-1', type: 'application/json' });
  });

  it('turns a failure envelope into an ApiRequestError with status, code and message', async () => {
    server.use(
      http.post(`${BASE}/api/v1/auth/login`, () =>
        HttpResponse.json(failure('UNAUTHENTICATED', 'Wrong email or password'), { status: 401 }),
      ),
    );

    const error = await caught(
      requestJson('/api/v1/auth/login', { method: 'POST', schema: nameSchema, baseUrl: BASE }),
    );

    expect(error).toMatchObject({
      status: 401,
      code: 'UNAUTHENTICATED',
      message: 'Wrong email or password',
    });
  });

  it('reports a response that is not an envelope (a proxy error page) as a server error', async () => {
    server.use(http.get(`${BASE}/api/v1/dog`, () => new HttpResponse('<html>', { status: 502 })));

    const error = await caught(requestJson('/api/v1/dog', { schema: nameSchema, baseUrl: BASE }));

    expect(error).toMatchObject({ status: 502, code: 'INTERNAL_SERVER_ERROR' });
  });

  it('reports data that does not match the schema as a server error', async () => {
    server.use(http.get(`${BASE}/api/v1/dog`, () => HttpResponse.json(envelope({ name: 42 }))));

    const error = await caught(requestJson('/api/v1/dog', { schema: nameSchema, baseUrl: BASE }));

    expect(error.code).toBe('INTERNAL_SERVER_ERROR');
  });

  it('gives up on a call that hangs, so it cannot hold a lock forever', async () => {
    server.use(
      http.get(`${BASE}/api/v1/dog`, async () => {
        await delay(500);
        return HttpResponse.json(envelope({ name: 'late' }));
      }),
    );

    const error = await caught(
      requestJson('/api/v1/dog', { schema: nameSchema, baseUrl: BASE, timeoutMs: 20 }),
    );

    expect(error).toMatchObject({ status: 0, code: 'NETWORK_ERROR' });
  });

  it('reports a failed connection as a network error', async () => {
    server.use(http.get(`${BASE}/api/v1/dog`, () => HttpResponse.error()));

    const error = await caught(requestJson('/api/v1/dog', { schema: nameSchema, baseUrl: BASE }));

    expect(error).toMatchObject({ status: 0, code: 'NETWORK_ERROR' });
  });
});

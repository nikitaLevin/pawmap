import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';

import { createAuthApi, REFRESH_TIMEOUT_MS } from './auth-api';

const BASE = 'http://localhost';
const server = setupServer();
const SESSION = {
  accessToken: 'token',
  tokenType: 'Bearer',
  expiresIn: 900,
  user: {
    id: '0192f5a0-0000-7000-8000-000000000001',
    email: 'alex@example.com',
    displayName: 'Alex',
    emailVerified: false,
    role: 'user',
  },
};

function envelope(data: unknown) {
  return HttpResponse.json({ success: true, data, error: null, meta: null });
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

describe('createAuthApi', () => {
  const api = createAuthApi(BASE);

  it('registers with POST /api/v1/auth/register', async () => {
    let body: unknown;
    server.use(
      http.post(`${BASE}/api/v1/auth/register`, async ({ request }) => {
        body = await request.json();
        return envelope(SESSION);
      }),
    );

    const session = await api.register({
      email: 'alex@example.com',
      password: 'correct horse battery',
      displayName: 'Alex',
    });

    expect(session.accessToken).toBe('token');
    expect(body).toEqual({
      email: 'alex@example.com',
      password: 'correct horse battery',
      displayName: 'Alex',
    });
  });

  it('bounds the refresh call, which runs under the cross-tab lock', () => {
    expect(REFRESH_TIMEOUT_MS).toBeGreaterThan(0);
    expect(REFRESH_TIMEOUT_MS).toBeLessThanOrEqual(30_000);
  });

  it('logs in, refreshes and logs out on their auth routes', async () => {
    const paths: string[] = [];
    const record =
      (data: unknown) =>
      ({ request }: { request: Request }) => {
        paths.push(new URL(request.url).pathname);
        return envelope(data);
      };
    server.use(
      http.post(`${BASE}/api/v1/auth/login`, record(SESSION)),
      http.post(`${BASE}/api/v1/auth/refresh`, record(SESSION)),
      http.post(`${BASE}/api/v1/auth/logout`, record(null)),
    );

    await api.login({ email: 'alex@example.com', password: 'x' });
    await api.refresh();
    await api.logout();

    expect(paths).toEqual(['/api/v1/auth/login', '/api/v1/auth/refresh', '/api/v1/auth/logout']);
  });
});

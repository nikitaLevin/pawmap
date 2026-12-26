import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';

import { ApiRequestError } from '@/shared/api/api-error';

import { createEmailFlowsApi } from './email-flows-api';

const BASE = 'http://localhost';
const TOKEN = `00000000-0000-7000-8000-000000000e01.${'A'.repeat(43)}`;
const server = setupServer();

function ok() {
  return HttpResponse.json({ success: true, data: null, error: null, meta: null });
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

describe('createEmailFlowsApi', () => {
  const api = createEmailFlowsApi(BASE);

  it('verifies an address with POST /api/v1/auth/verify-email', async () => {
    let body: unknown;
    server.use(
      http.post(`${BASE}/api/v1/auth/verify-email`, async ({ request }) => {
        body = await request.json();
        return ok();
      }),
    );

    await api.verifyEmail(TOKEN);

    expect(body).toEqual({ token: TOKEN });
  });

  it('asks for a reset link with POST /api/v1/auth/password/forgot', async () => {
    let body: unknown;
    server.use(
      http.post(`${BASE}/api/v1/auth/password/forgot`, async ({ request }) => {
        body = await request.json();
        return HttpResponse.json(
          { success: true, data: null, error: null, meta: null },
          { status: 202 },
        );
      }),
    );

    await api.forgotPassword('alex@example.com');

    expect(body).toEqual({ email: 'alex@example.com' });
  });

  it('resets the password with POST /api/v1/auth/password/reset', async () => {
    let body: unknown;
    server.use(
      http.post(`${BASE}/api/v1/auth/password/reset`, async ({ request }) => {
        body = await request.json();
        return ok();
      }),
    );

    await api.resetPassword({ token: TOKEN, newPassword: 'a brand new passphrase' });

    expect(body).toEqual({ token: TOKEN, newPassword: 'a brand new passphrase' });
  });

  it('reports an unusable link as INVALID_TOKEN', async () => {
    server.use(
      http.post(`${BASE}/api/v1/auth/verify-email`, () =>
        HttpResponse.json(
          {
            success: false,
            data: null,
            error: { code: 'INVALID_TOKEN', message: 'This link is invalid or has expired.' },
            meta: null,
          },
          { status: 400 },
        ),
      ),
    );

    await expect(api.verifyEmail(TOKEN)).rejects.toMatchObject(
      new ApiRequestError(400, 'INVALID_TOKEN', 'This link is invalid or has expired.'),
    );
  });
});

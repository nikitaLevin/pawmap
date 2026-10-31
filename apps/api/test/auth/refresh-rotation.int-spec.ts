import { DataSource } from 'typeorm';
import { afterAll, afterEach, beforeAll, describe, expect, inject, it, vi } from 'vitest';

import {
  REFRESH_TOKENS_REPOSITORY,
  type RefreshTokensRepository,
} from '../../src/modules/auth/refresh-tokens.repository.js';
import {
  PASSWORD,
  post,
  refresh,
  refreshTokenFrom,
  registerUser,
  uniqueEmail,
  withRefreshCookie,
} from '../support/auth-client.js';
import { started } from '../support/started.js';
import { createTestApp, type HttpApp } from '../support/test-app.js';
import { createTestDatabase, type TestDatabase } from '../support/test-database.js';

interface TokenRow {
  readonly family_id: string;
  readonly revoked_at: Date | null;
}

describe('refresh rotation transactions against real Postgres', () => {
  let database: TestDatabase | undefined;
  let app: HttpApp | undefined;

  const http = (): HttpApp => started(app, 'app');

  async function tokensOf(email: string): Promise<readonly TokenRow[]> {
    return http()
      .get(DataSource)
      .query<TokenRow[]>(
        `SELECT t.family_id, t.revoked_at FROM refresh_tokens t
         JOIN users u ON u.id = t.user_id WHERE u.email = $1`,
        [email],
      );
  }

  async function userCount(email: string): Promise<number> {
    const rows = await http()
      .get(DataSource)
      .query<{ count: number }[]>('SELECT count(*)::int AS count FROM users WHERE email = $1', [
        email,
      ]);
    return rows[0]?.count ?? 0;
  }

  function repository(): RefreshTokensRepository {
    return http().get<RefreshTokensRepository>(REFRESH_TOKENS_REPOSITORY);
  }

  beforeAll(async () => {
    database = await createTestDatabase(inject('postgresAdminUrl'));
    app = await createTestApp({ databaseUrl: database.url, redisUrl: inject('redisUrl') });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  // F3: clean up only what was created, so a failing beforeAll reports its own error.
  afterAll(async () => {
    await app?.close();
    await database?.drop();
  });

  it('rolls registration back when the refresh token cannot be stored', async () => {
    const email = uniqueEmail();
    vi.spyOn(repository(), 'insert').mockRejectedValueOnce(new Error('disk full'));

    const failed = await post(http(), '/auth/register').send({
      email,
      password: PASSWORD,
      displayName: 'Alex',
    });

    expect(failed.status).toBe(500);
    expect(await userCount(email)).toBe(0);
    expect((await registerUser(http(), email)).email).toBe(email);
  });

  it('rolls a rotation back when the old token cannot be marked, so it still works', async () => {
    const { email, refreshToken } = await registerUser(http());
    vi.spyOn(repository(), 'markReplaced').mockRejectedValueOnce(new Error('connection reset'));

    const failed = await refresh(http(), refreshToken);
    const retried = await refresh(http(), refreshToken);

    expect(failed.status).toBe(500);
    expect(retried.status).toBe(200);
    // The new token from the failed attempt was rolled back: one original, one replacement.
    expect(await tokensOf(email)).toHaveLength(2);
  });

  it('keeps the family revoked after reuse, although the request fails', async () => {
    const { email, refreshToken: first } = await registerUser(http());
    await refresh(http(), first);

    const reuse = await refresh(http(), first);

    expect(reuse.status).toBe(401);
    const tokens = await tokensOf(email);
    expect(tokens).toHaveLength(2);
    expect(tokens.every((token) => token.revoked_at !== null)).toBe(true);
  });

  it('never leaves two live tokens when the same token is refreshed concurrently', async () => {
    const { email, refreshToken } = await registerUser(http());

    const responses = await Promise.all([
      refresh(http(), refreshToken),
      refresh(http(), refreshToken),
    ]);

    // The row lock serialises the two: one rotates, the other then counts as reuse.
    expect(responses.map((response) => response.status).sort()).toEqual([200, 401]);
    const live = (await tokensOf(email)).filter((token) => token.revoked_at === null);
    expect(live).toEqual([]);
    const winner = responses.find((response) => response.status === 200);
    expect(
      winner === undefined ? 0 : (await refresh(http(), refreshTokenFrom(winner))).status,
    ).toBe(401);
  });

  it('leaves no live token when logout races a refresh of the same session', async () => {
    const { email, refreshToken } = await registerUser(http());

    await Promise.all([
      refresh(http(), refreshToken),
      withRefreshCookie(post(http(), '/auth/logout'), refreshToken),
    ]);

    const live = (await tokensOf(email)).filter((token) => token.revoked_at === null);
    expect(live).toEqual([]);
  });
});

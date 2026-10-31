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
import { travelPastRefreshGrace } from '../support/clock.js';
import { started } from '../support/started.js';
import { createTestApp, type HttpApp } from '../support/test-app.js';
import { createTestDatabase, type TestDatabase } from '../support/test-database.js';

/** Long enough for an unblocked logout to commit; a blocked one just waits it out. */
const LOGOUT_HEAD_START_MS = 300;

interface TokenRow {
  readonly family_id: string;
  readonly revoked_at: Date | null;
  readonly grace_used_at: Date | null;
}

describe('refresh rotation transactions against real Postgres', () => {
  let database: TestDatabase | undefined;
  let app: HttpApp | undefined;

  const http = (): HttpApp => started(app, 'app');

  async function tokensOf(email: string): Promise<readonly TokenRow[]> {
    return http()
      .get(DataSource)
      .query<TokenRow[]>(
        `SELECT t.family_id, t.revoked_at, t.grace_used_at FROM refresh_tokens t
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
    vi.useRealTimers();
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
    travelPastRefreshGrace();

    const reuse = await refresh(http(), first);

    expect(reuse.status).toBe(401);
    const tokens = await tokensOf(email);
    expect(tokens).toHaveLength(2);
    expect(tokens.every((token) => token.revoked_at !== null)).toBe(true);
  });

  describe('grace window for a just-rotated token (F8)', () => {
    it('gives a re-presented token a new token in the same family, and both stay usable', async () => {
      const { email, refreshToken: first } = await registerUser(http());
      const winner = refreshTokenFrom(await refresh(http(), first));

      const graced = await refresh(http(), first);

      expect(graced.status).toBe(200);
      const tokens = await tokensOf(email);
      expect(new Set(tokens.map((token) => token.family_id)).size).toBe(1);
      expect(tokens.filter((token) => token.revoked_at === null)).toHaveLength(2);
      expect((await refresh(http(), winner)).status).toBe(200);
      expect((await refresh(http(), refreshTokenFrom(graced))).status).toBe(200);
    });

    it('revokes the family on a third presentation of the same token', async () => {
      const { email, refreshToken: first } = await registerUser(http());
      await refresh(http(), first);
      await refresh(http(), first);

      const third = await refresh(http(), first);

      expect(third.status).toBe(401);
      expect((await tokensOf(email)).filter((token) => token.revoked_at === null)).toEqual([]);
    });

    it('revokes the family when the token is re-presented after the window', async () => {
      const { email, refreshToken: first } = await registerUser(http());
      const winner = refreshTokenFrom(await refresh(http(), first));
      travelPastRefreshGrace();

      const late = await refresh(http(), first);

      expect(late.status).toBe(401);
      expect((await refresh(http(), winner)).status).toBe(401);
      expect((await tokensOf(email)).filter((token) => token.revoked_at === null)).toEqual([]);
    });

    it('revokes the grace sibling once the successor is rotated, so the sibling is then reuse', async () => {
      const { email, refreshToken: first } = await registerUser(http());
      const successor = refreshTokenFrom(await refresh(http(), first));
      const sibling = refreshTokenFrom(await refresh(http(), first));

      const next = await refresh(http(), successor);
      const live = (await tokensOf(email)).filter((token) => token.revoked_at === null);
      const siblingAfter = await refresh(http(), sibling);

      expect(next.status).toBe(200);
      expect(live).toHaveLength(1);
      expect(siblingAfter.status).toBe(401);
      expect((await refresh(http(), refreshTokenFrom(next))).status).toBe(401);
    });

    it('lets two concurrent refreshes of one token both succeed (two tabs on load)', async () => {
      const { email, refreshToken } = await registerUser(http());

      const responses = await Promise.all([
        refresh(http(), refreshToken),
        refresh(http(), refreshToken),
      ]);

      // The row lock serialises the two: one rotates, the other gets the grace.
      expect(responses.map((response) => response.status)).toEqual([200, 200]);
      expect((await tokensOf(email)).filter((token) => token.revoked_at === null)).toHaveLength(2);
    });

    it('cannot revive a family that a concurrent logout revokes during the grace', async () => {
      const { email, refreshToken: first } = await registerUser(http());
      const successor = refreshTokenFrom(await refresh(http(), first));
      const repo = repository();
      const hasLiveToken = repo.hasLiveToken.bind(repo);
      let logout: Promise<unknown> = Promise.resolve();
      // Logout of the successor starts after the grace checked the family is alive and before
      // it inserts the sibling. Logout must wait for the grace, then revoke the sibling too.
      vi.spyOn(repo, 'hasLiveToken').mockImplementationOnce(async (familyId, manager) => {
        const alive = await hasLiveToken(familyId, manager);
        logout = withRefreshCookie(post(http(), '/auth/logout'), successor).then();
        await new Promise((resolve) => setTimeout(resolve, LOGOUT_HEAD_START_MS));
        return alive;
      });

      const graced = await refresh(http(), first);
      await logout;

      expect(graced.status).toBe(200);
      expect((await tokensOf(email)).filter((token) => token.revoked_at === null)).toEqual([]);
    });

    it('grants at most one grace when the same token is refreshed concurrently', async () => {
      const { email, refreshToken } = await registerUser(http());

      const responses = await Promise.all([
        refresh(http(), refreshToken),
        refresh(http(), refreshToken),
        refresh(http(), refreshToken),
      ]);

      // Rotation, grace, then reuse: the third revokes the family, whatever the order.
      expect(responses.map((response) => response.status).sort()).toEqual([200, 200, 401]);
      const tokens = await tokensOf(email);
      expect(tokens.filter((token) => token.grace_used_at !== null)).toHaveLength(1);
      expect(tokens.filter((token) => token.revoked_at === null)).toEqual([]);
    });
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

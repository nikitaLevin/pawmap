import { BIO_MAX, INTERESTS, INTERESTS_MAX } from '@pawmap/shared-types';
import { DataSource } from 'typeorm';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { z } from 'zod';

import { registerUser, uniqueIp } from '../support/auth-client.js';
import { errorCodes, graphql } from '../support/graphql-client.js';
import { started } from '../support/started.js';
import { createTestApp, type HttpApp } from '../support/test-app.js';
import { createTestDatabase, type TestDatabase } from '../support/test-database.js';

const ME_FIELDS = 'id email displayName bio interests emailVerified role';
const UPDATE_ME = `mutation UpdateMe($input: UpdateMeInput!) { updateMe(input: $input) { ${ME_FIELDS} } }`;
const UPDATE_ME_LIMIT_PER_MINUTE = 20;

const meSchema = z.object({
  id: z.uuid(),
  email: z.string(),
  displayName: z.string(),
  bio: z.string().nullable(),
  interests: z.array(z.string()),
  emailVerified: z.boolean(),
  role: z.string(),
});

/** The account row as stored, to prove a refused update changed nothing. */
const storedSchema = z.object({
  email: z.string(),
  role: z.string(),
  email_verified_at: z.date().nullable(),
  is_demo: z.boolean(),
  display_name: z.string(),
  bio: z.string().nullable(),
  interests: z.array(z.string()),
});

describe('me and updateMe over GraphQL', () => {
  let database: TestDatabase | undefined;
  let app: HttpApp | undefined;

  const http = (): HttpApp => started(app, 'app');

  async function stored(userId: string): Promise<z.infer<typeof storedSchema>> {
    const rows: unknown = await http()
      .get(DataSource)
      .query(
        'SELECT email, role, email_verified_at, is_demo, display_name, bio, interests FROM users WHERE id = $1',
        [userId],
      );
    return storedSchema.parse(z.array(z.unknown()).length(1).parse(rows)[0]);
  }

  async function signedIn() {
    const { email, session } = await registerUser(http());
    return { email, token: session.accessToken, userId: session.user.id };
  }

  beforeAll(async () => {
    database = await createTestDatabase(inject('postgresAdminUrl'));
    app = await createTestApp({ databaseUrl: database.url, redisUrl: inject('redisUrl') });
  });

  afterAll(async () => {
    await app?.close();
    await database?.drop();
  });

  describe('authentication', () => {
    it('refuses `me` without a token with UNAUTHENTICATED and no data', async () => {
      const response = await graphql(http(), { query: `{ me { ${ME_FIELDS} } }` });

      expect(errorCodes(response)).toEqual(['UNAUTHENTICATED']);
      expect(response.data).toBeNull();
    });

    it('refuses a forged token with the same generic UNAUTHENTICATED', async () => {
      const response = await graphql(http(), { query: '{ me { id } }', token: 'not.a.jwt' });

      expect(errorCodes(response)).toEqual(['UNAUTHENTICATED']);
      expect(response.errors?.[0]?.message).toBe('Authentication required');
    });

    it('refuses `updateMe` without a token', async () => {
      const response = await graphql(http(), {
        query: UPDATE_ME,
        variables: { input: { bio: 'x' } },
      });

      expect(errorCodes(response)).toEqual(['UNAUTHENTICATED']);
    });
  });

  describe('me', () => {
    it('returns the new owner’s own profile', async () => {
      const { email, token, userId } = await signedIn();

      const response = await graphql(http(), { query: `{ me { ${ME_FIELDS} } }`, token });

      expect(response.errors).toBeUndefined();
      expect(meSchema.parse((response.data as { me: unknown }).me)).toEqual({
        id: userId,
        email,
        displayName: 'Alex',
        bio: null,
        interests: [],
        emailVerified: false,
        role: 'user',
      });
    });

    it('has no field for persistence-only columns such as the password hash', async () => {
      const { token } = await signedIn();

      const response = await graphql(http(), { query: '{ me { passwordHash } }', token });

      expect(errorCodes(response)).toEqual(['BAD_USER_INPUT']);
    });
  });

  describe('updateMe', () => {
    it('saves display name, bio and interests and returns them', async () => {
      const { token, userId } = await signedIn();
      const input = { displayName: '  Sam  ', bio: 'Two dogs.', interests: ['hiking', 'training'] };

      const response = await graphql(http(), { query: UPDATE_ME, variables: { input }, token });

      expect(response.errors).toBeUndefined();
      expect(meSchema.parse((response.data as { updateMe: unknown }).updateMe)).toMatchObject({
        displayName: 'Sam',
        bio: 'Two dogs.',
        interests: ['hiking', 'training'],
      });
      expect(await stored(userId)).toMatchObject({
        display_name: 'Sam',
        bio: 'Two dogs.',
        interests: ['hiking', 'training'],
      });
    });

    it('changes only the fields in the patch', async () => {
      const { token, userId } = await signedIn();
      await graphql(http(), { query: UPDATE_ME, variables: { input: { bio: 'First' } }, token });

      await graphql(http(), {
        query: UPDATE_ME,
        variables: { input: { displayName: 'Kim' } },
        token,
      });

      expect(await stored(userId)).toMatchObject({ display_name: 'Kim', bio: 'First' });
    });

    it('stores markup in the bio verbatim as text; rendering it safely is the client’s job', async () => {
      const { token, userId } = await signedIn();
      const bio = '<img src=x onerror=alert(1)>';

      await graphql(http(), { query: UPDATE_ME, variables: { input: { bio } }, token });

      expect((await stored(userId)).bio).toBe(bio);
    });

    it('clears the bio with a blank string', async () => {
      const { token, userId } = await signedIn();
      await graphql(http(), { query: UPDATE_ME, variables: { input: { bio: 'Hi' } }, token });

      await graphql(http(), { query: UPDATE_ME, variables: { input: { bio: '   ' } }, token });

      expect((await stored(userId)).bio).toBeNull();
    });

    describe('refuses fields the profile edit may not set, and changes nothing', () => {
      it.each([
        ['role', 'admin'],
        ['email', 'attacker@example.com'],
        ['emailVerified', true],
        ['isDemo', true],
        ['unknownField', 'x'],
      ])('%s in the input variables', async (field, value) => {
        const { token, userId } = await signedIn();
        const before = await stored(userId);

        const response = await graphql(http(), {
          query: UPDATE_ME,
          variables: { input: { displayName: 'Mallory', [field]: value } },
          token,
        });

        expect(errorCodes(response)).toEqual(['BAD_USER_INPUT']);
        expect(await stored(userId)).toEqual(before);
      });

      it.each([
        ['role', 'admin'],
        ['email', '"attacker@example.com"'],
        ['emailVerified', 'true'],
      ])('%s written inline in the document', async (field, literal) => {
        const { token, userId } = await signedIn();
        const before = await stored(userId);

        const response = await graphql(http(), {
          query: `mutation { updateMe(input: { displayName: "Mallory", ${field}: ${literal} }) { id } }`,
          token,
        });

        expect(errorCodes(response)).toEqual(['BAD_USER_INPUT']);
        expect(await stored(userId)).toEqual(before);
      });
    });

    describe('validates with the shared schema, and changes nothing on failure', () => {
      const tooMany = INTERESTS.slice(0, INTERESTS_MAX + 1);

      it.each([
        ['an interest not on the list', { interests: ['skydiving'] }],
        ['duplicate interests', { interests: ['hiking', 'hiking'] }],
        [`more than ${String(INTERESTS_MAX)} interests`, { interests: tooMany }],
        ['a bio over the maximum', { bio: 'x'.repeat(BIO_MAX + 1) }],
        ['a blank display name', { displayName: '   ' }],
        ['a null display name', { displayName: null }],
        ['an empty patch', {}],
        ['a NUL byte in the bio (Postgres would refuse it with a 500)', { bio: 'Hi\u0000' }],
        ['a right-to-left override in the display name', { displayName: 'Alex\u202E' }],
      ])('%s', async (_case, input) => {
        const { token, userId } = await signedIn();
        const before = await stored(userId);

        const response = await graphql(http(), { query: UPDATE_ME, variables: { input }, token });

        expect(errorCodes(response)).toEqual(['BAD_USER_INPUT']);
        expect(await stored(userId)).toEqual(before);
      });

      it('names the invalid field without echoing the submitted value', async () => {
        const { token } = await signedIn();
        const secretish = 'y'.repeat(BIO_MAX + 1);

        const response = await graphql(http(), {
          query: UPDATE_ME,
          variables: { input: { bio: secretish } },
          token,
        });

        expect(response.errors?.[0]?.message).toContain('bio');
        expect(response.errors?.[0]?.message).not.toContain(secretish);
      });
    });

    it(`allows ${String(UPDATE_ME_LIMIT_PER_MINUTE)} updates a minute per account, from any address`, async () => {
      const { token } = await signedIn();
      const other = await signedIn();
      const update = (accessToken: string) =>
        graphql(http(), {
          query: UPDATE_ME,
          variables: { input: { bio: 'again' } },
          token: accessToken,
          headers: { 'Fly-Client-IP': uniqueIp() },
        });

      for (let call = 0; call < UPDATE_ME_LIMIT_PER_MINUTE; call += 1) {
        expect(errorCodes(await update(token))).toEqual([]);
      }
      const overLimit = await update(token);
      const otherAccount = await update(other.token);

      expect(errorCodes(overLimit)).toEqual(['RATE_LIMITED']);
      expect(errorCodes(otherAccount)).toEqual([]);
    });
  });
});

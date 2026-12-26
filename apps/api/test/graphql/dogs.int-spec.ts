import {
  DOG_NAME_MAX,
  DOGS_PER_OWNER_MAX,
  TEMPERAMENTS_MAX,
  TEMPERAMENTS,
} from '@pawmap/shared-types';
import { DataSource } from 'typeorm';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { z } from 'zod';

import { registerUser } from '../support/auth-client.js';
import { errorCodes, graphql, type GraphqlResponse } from '../support/graphql-client.js';
import { started } from '../support/started.js';
import { createTestApp, type HttpApp } from '../support/test-app.js';
import { createTestDatabase, type TestDatabase } from '../support/test-database.js';

const DOG_FIELDS = 'id name breed birthDate size temperament sociability';
const MY_DOGS = `query MyDogs($first: Int, $after: String) {
  myDogs(first: $first, after: $after) { items { ${DOG_FIELDS} } nextCursor }
}`;
const CREATE_DOG = `mutation CreateDog($input: CreateDogInput!) { createDog(input: $input) { ${DOG_FIELDS} } }`;
const UPDATE_DOG = `mutation UpdateDog($id: ID!, $input: UpdateDogInput!) {
  updateDog(id: $id, input: $input) { ${DOG_FIELDS} }
}`;
const DELETE_DOG = 'mutation DeleteDog($id: ID!) { deleteDog(id: $id) }';

/** Never assigned by the API (its ids are UUIDv7; this is a v4). */
const UNKNOWN_DOG_ID = '6f1c2d3e-4b5a-4c6d-8e7f-001122334455';

const NEW_DOG = {
  name: 'Biscuit',
  breed: 'beagle',
  birthDate: '2021-04-02',
  size: 'medium',
  temperament: ['playful', 'curious'],
  sociability: 'friendly',
} as const;

function newDog(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return { ...NEW_DOG, ...overrides };
}

const dogSchema = z.strictObject({
  id: z.uuid(),
  name: z.string(),
  breed: z.string(),
  birthDate: z.string().nullable(),
  size: z.string(),
  temperament: z.array(z.string()),
  sociability: z.string(),
});

const pageSchema = z.strictObject({
  items: z.array(dogSchema),
  nextCursor: z.string().nullable(),
});

/** The row as stored, to prove a refused write changed nothing. */
const storedSchema = z.object({
  id: z.string(),
  owner_id: z.string(),
  name: z.string(),
  breed: z.string(),
  birth_date: z.string().nullable(),
  size: z.string(),
  temperament: z.array(z.string()),
  sociability: z.string(),
  photo_key: z.string().nullable(),
  updated_at: z.date(),
});

interface Owner {
  readonly token: string;
  readonly userId: string;
}

function field<T>(response: GraphqlResponse, name: string, schema: z.ZodType<T>): T {
  expect(response.errors).toBeUndefined();
  return schema.parse((response.data as Record<string, unknown>)[name]);
}

describe('dogs over GraphQL', () => {
  let database: TestDatabase | undefined;
  let app: HttpApp | undefined;

  const http = (): HttpApp => started(app, 'app');
  const sql = (query: string, params: readonly unknown[] = []): Promise<unknown> =>
    http()
      .get(DataSource)
      .query(query, [...params]);

  async function owner(): Promise<Owner> {
    const { session } = await registerUser(http());
    return { token: session.accessToken, userId: session.user.id };
  }

  async function createDog(as: Owner, overrides: Record<string, unknown> = {}) {
    const response = await graphql(http(), {
      query: CREATE_DOG,
      variables: { input: newDog(overrides) },
      token: as.token,
    });
    return field(response, 'createDog', dogSchema);
  }

  function myDogs(as: Owner, variables: Record<string, unknown> = {}): Promise<GraphqlResponse> {
    return graphql(http(), { query: MY_DOGS, variables, token: as.token });
  }

  async function storedDog(id: string): Promise<z.infer<typeof storedSchema> | null> {
    const rows = z.array(z.unknown()).parse(
      await sql(
        `SELECT id, owner_id, name, breed, birth_date::text AS birth_date, size, temperament,
                sociability, photo_key, updated_at
         FROM dogs WHERE id = $1`,
        [id],
      ),
    );
    return rows.length === 0 ? null : storedSchema.parse(rows[0]);
  }

  async function dogCount(ownerId: string): Promise<number> {
    const rows = z
      .array(z.object({ count: z.coerce.number() }))
      .parse(await sql('SELECT count(*) FROM dogs WHERE owner_id = $1', [ownerId]));
    return rows[0]?.count ?? -1;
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
    it.each([
      ['myDogs', MY_DOGS, {}],
      ['createDog', CREATE_DOG, { input: newDog() }],
      ['updateDog', UPDATE_DOG, { id: UNKNOWN_DOG_ID, input: { name: 'X' } }],
      ['deleteDog', DELETE_DOG, { id: UNKNOWN_DOG_ID }],
    ])('refuses %s without a token', async (_name, query, variables) => {
      const response = await graphql(http(), { query, variables });

      expect(errorCodes(response)).toEqual(['UNAUTHENTICATED']);
    });
  });

  describe('the owner’s own dogs', () => {
    it('creates a dog, stores it for the caller and lists it', async () => {
      const alex = await owner();

      const created = await createDog(alex, { name: '  Biscuit  ' });

      expect(created).toMatchObject(newDog());
      expect(await storedDog(created.id)).toMatchObject({
        owner_id: alex.userId,
        photo_key: null,
      });
      expect(field(await myDogs(alex), 'myDogs', pageSchema)).toEqual({
        items: [created],
        nextCursor: null,
      });
    });

    it('lists a dog created after an earlier list (no loader cache outlives a request)', async () => {
      const alex = await owner();
      expect(field(await myDogs(alex), 'myDogs', pageSchema).items).toEqual([]);

      const created = await createDog(alex);

      expect(field(await myDogs(alex), 'myDogs', pageSchema).items).toEqual([created]);
    });

    it('starts with no dogs', async () => {
      const alex = await owner();

      expect(field(await myDogs(alex), 'myDogs', pageSchema)).toEqual({
        items: [],
        nextCursor: null,
      });
    });

    it('defaults temperament to none and birth date to unknown', async () => {
      const alex = await owner();
      const { temperament: _t, birthDate: _b, ...required } = NEW_DOG;

      const response = await graphql(http(), {
        query: CREATE_DOG,
        variables: { input: required },
        token: alex.token,
      });

      expect(field(response, 'createDog', dogSchema)).toMatchObject({
        temperament: [],
        birthDate: null,
      });
    });

    it('updates only the fields in the patch', async () => {
      const alex = await owner();
      const dog = await createDog(alex);

      const response = await graphql(http(), {
        query: UPDATE_DOG,
        variables: { id: dog.id, input: { size: 'large', birthDate: null } },
        token: alex.token,
      });

      expect(field(response, 'updateDog', dogSchema)).toEqual({
        ...dog,
        size: 'large',
        birthDate: null,
      });
    });

    it('deletes the dog and its row', async () => {
      const alex = await owner();
      const dog = await createDog(alex);

      const response = await graphql(http(), {
        query: DELETE_DOG,
        variables: { id: dog.id },
        token: alex.token,
      });

      expect(field(response, 'deleteDog', z.literal(true))).toBe(true);
      expect(await storedDog(dog.id)).toBeNull();
    });
  });

  describe('ownership: another owner’s dog does not exist for you', () => {
    it('answers NOT_FOUND to updateDog, with the same message as for an unknown id, and changes nothing', async () => {
      const alex = await owner();
      const mallory = await owner();
      const dog = await createDog(alex);
      const before = await storedDog(dog.id);

      const foreign = await graphql(http(), {
        query: UPDATE_DOG,
        variables: { id: dog.id, input: { name: 'Stolen', size: 'giant' } },
        token: mallory.token,
      });
      const unknown = await graphql(http(), {
        query: UPDATE_DOG,
        variables: { id: UNKNOWN_DOG_ID, input: { name: 'Stolen' } },
        token: mallory.token,
      });

      expect(errorCodes(foreign)).toEqual(['NOT_FOUND']);
      expect(errorCodes(unknown)).toEqual(['NOT_FOUND']);
      expect(foreign.errors?.[0]?.message).toBe(unknown.errors?.[0]?.message);
      expect(foreign.data).toBeNull();
      expect(await storedDog(dog.id)).toEqual(before);
    });

    it('answers NOT_FOUND to deleteDog, with the same message as for an unknown id, and keeps the row', async () => {
      const alex = await owner();
      const mallory = await owner();
      const dog = await createDog(alex);
      const before = await storedDog(dog.id);

      const foreign = await graphql(http(), {
        query: DELETE_DOG,
        variables: { id: dog.id },
        token: mallory.token,
      });
      const unknown = await graphql(http(), {
        query: DELETE_DOG,
        variables: { id: UNKNOWN_DOG_ID },
        token: mallory.token,
      });

      expect(errorCodes(foreign)).toEqual(['NOT_FOUND']);
      expect(foreign.errors?.[0]?.message).toBe(unknown.errors?.[0]?.message);
      expect(await storedDog(dog.id)).toEqual(before);
    });

    it('never lists another owner’s dogs, even with requests interleaved', async () => {
      const alex = await owner();
      const sam = await owner();
      const alexDog = await createDog(alex, { name: 'Alexdog' });
      const samDog = await createDog(sam, { name: 'Samdog' });

      const pages = await Promise.all(
        Array.from({ length: 10 }, (_, index) => myDogs(index % 2 === 0 ? alex : sam)),
      );

      pages.forEach((response, index) => {
        const ids = field(response, 'myDogs', pageSchema).items.map((dog) => dog.id);
        expect(ids).toEqual([index % 2 === 0 ? alexDog.id : samDog.id]);
      });
    });

    it.each([
      ['an inline id that is not a UUID', 'mutation { deleteDog(id: "1 OR 1=1") }'],
      ['an inline numeric id', 'mutation { deleteDog(id: 42) }'],
    ])('refuses %s with BAD_USER_INPUT, never a database error', async (_case, query) => {
      const alex = await owner();

      const response = await graphql(http(), { query, token: alex.token });

      expect(errorCodes(response)).toEqual(['BAD_USER_INPUT']);
    });
  });

  describe('validation with the shared schema, changing nothing on failure', () => {
    it.each([
      ['a birth date in the future', { birthDate: '2999-01-01' }],
      ['an impossible birth date', { birthDate: '2021-02-30' }],
      ['a blank name', { name: '   ' }],
      [`a name over ${String(DOG_NAME_MAX)} characters`, { name: 'x'.repeat(DOG_NAME_MAX + 1) }],
      ['a NUL byte in the name', { name: 'Bis\u0000cuit' }],
      ['a breed not on the list', { breed: 'wolf' }],
      ['a size not on the list', { size: 'huge' }],
      ['a repeated temperament', { temperament: ['calm', 'calm'] }],
      [
        `more than ${String(TEMPERAMENTS_MAX)} temperaments`,
        { temperament: TEMPERAMENTS.slice(0, TEMPERAMENTS_MAX + 1) },
      ],
      ['an owner id', { ownerId: '0190a5e8-0000-7000-8000-000000000001' }],
      ['a photo key', { photoKey: 'uploads/x.webp' }],
      ['an unknown field', { colour: 'brown' }],
    ])('createDog refuses %s', async (_case, overrides) => {
      const alex = await owner();

      const response = await graphql(http(), {
        query: CREATE_DOG,
        variables: { input: newDog(overrides) },
        token: alex.token,
      });

      expect(errorCodes(response)).toEqual(['BAD_USER_INPUT']);
      expect(await dogCount(alex.userId)).toBe(0);
    });

    it('createDog refuses an owner id written inline in the document', async () => {
      const alex = await owner();
      const sam = await owner();

      const response = await graphql(http(), {
        query: `mutation { createDog(input: { name: "X", breed: beagle, size: small, sociability: friendly, ownerId: "${sam.userId}" }) { id } }`,
        token: alex.token,
      });

      expect(errorCodes(response)).toEqual(['BAD_USER_INPUT']);
      expect(await dogCount(sam.userId)).toBe(0);
      expect(await dogCount(alex.userId)).toBe(0);
    });

    it.each([
      ['an empty patch', {}],
      ['a null name', { name: null }],
      ['a future birth date', { birthDate: '2999-01-01' }],
      ['an owner id', { ownerId: '0190a5e8-0000-7000-8000-000000000001' }],
    ])('updateDog refuses %s', async (_case, input) => {
      const alex = await owner();
      const dog = await createDog(alex);
      const before = await storedDog(dog.id);

      const response = await graphql(http(), {
        query: UPDATE_DOG,
        variables: { id: dog.id, input },
        token: alex.token,
      });

      expect(errorCodes(response)).toEqual(['BAD_USER_INPUT']);
      expect(await storedDog(dog.id)).toEqual(before);
    });
  });

  describe(`at most ${String(DOGS_PER_OWNER_MAX)} dogs per owner`, () => {
    it(`refuses dog number ${String(DOGS_PER_OWNER_MAX + 1)} with CONFLICT`, async () => {
      const alex = await owner();
      for (let count = 0; count < DOGS_PER_OWNER_MAX; count += 1) {
        await createDog(alex, { name: `Dog ${String(count)}` });
      }

      const response = await graphql(http(), {
        query: CREATE_DOG,
        variables: { input: newDog() },
        token: alex.token,
      });

      expect(errorCodes(response)).toEqual(['CONFLICT']);
      expect(await dogCount(alex.userId)).toBe(DOGS_PER_OWNER_MAX);
    });

    it('holds under concurrent creates', async () => {
      const alex = await owner();
      const attempts = DOGS_PER_OWNER_MAX + 5;

      const responses = await Promise.all(
        Array.from({ length: attempts }, (_, index) =>
          graphql(http(), {
            query: CREATE_DOG,
            variables: { input: newDog({ name: `Dog ${String(index)}` }) },
            token: alex.token,
          }),
        ),
      );

      expect(responses.flatMap(errorCodes)).toEqual(
        Array.from({ length: attempts - DOGS_PER_OWNER_MAX }, () => 'CONFLICT'),
      );
      expect(await dogCount(alex.userId)).toBe(DOGS_PER_OWNER_MAX);
    });

    it('counts per owner: another owner can still add dogs', async () => {
      const alex = await owner();
      const sam = await owner();
      for (let count = 0; count < DOGS_PER_OWNER_MAX; count += 1) {
        await createDog(alex);
      }

      await createDog(sam);

      expect(await dogCount(sam.userId)).toBe(1);
    });
  });

  describe('deletes clean up rows', () => {
    it('deleting the account deletes its dogs (ON DELETE CASCADE) and no one else’s', async () => {
      const alex = await owner();
      const sam = await owner();
      await createDog(alex);
      await createDog(alex);
      const samDog = await createDog(sam);

      await sql('DELETE FROM users WHERE id = $1', [alex.userId]);

      expect(await dogCount(alex.userId)).toBe(0);
      expect(await storedDog(samDog.id)).not.toBeNull();
    });
  });

  describe('myDogs pagination', () => {
    async function ownerWithDogs(count: number) {
      const alex = await owner();
      const ids: string[] = [];
      for (let index = 0; index < count; index += 1) {
        ids.push((await createDog(alex, { name: `Dog ${String(index)}` })).id);
      }
      return { alex, ids };
    }

    it('pages oldest first with an opaque cursor', async () => {
      const { alex, ids } = await ownerWithDogs(3);

      const first = field(await myDogs(alex, { first: 2 }), 'myDogs', pageSchema);
      const second = field(
        await myDogs(alex, { first: 2, after: first.nextCursor }),
        'myDogs',
        pageSchema,
      );

      expect(first.items.map((dog) => dog.id)).toEqual(ids.slice(0, 2));
      expect(first.nextCursor).not.toBeNull();
      for (const id of ids) {
        expect(first.nextCursor).not.toContain(id);
      }
      expect(second.items.map((dog) => dog.id)).toEqual(ids.slice(2));
      expect(second.nextCursor).toBeNull();
    });

    it.each([
      ['garbage', '!!!'],
      ['a raw dog id', '0190a5e8-0000-7000-8000-000000000001'],
      ['base64 of JSON with a bad id', Buffer.from('{"id":"x"}').toString('base64url')],
      ['base64 of SQL', Buffer.from("' OR 1=1 --").toString('base64url')],
      ['an empty string', ''],
      ['an overlong string', 'a'.repeat(1_000)],
    ])('refuses %s as `after` with BAD_USER_INPUT, never a 500', async (_case, after) => {
      const alex = await owner();

      const response = await myDogs(alex, { after });

      expect(errorCodes(response)).toEqual(['BAD_USER_INPUT']);
    });

    it.each([0, -1, DOGS_PER_OWNER_MAX + 1])('refuses first = %i', async (first) => {
      const alex = await owner();

      expect(errorCodes(await myDogs(alex, { first }))).toEqual(['BAD_USER_INPUT']);
    });
  });

  describe('complexity: the step 7 budget still bites', () => {
    it('refuses enough aliased full pages to pass the budget', async () => {
      const alex = await owner();
      const pages = Array.from(
        { length: 6 },
        (_, index) =>
          `p${String(index)}: myDogs(first: ${String(DOGS_PER_OWNER_MAX)}) { items { ${DOG_FIELDS} } nextCursor }`,
      );

      const response = await graphql(http(), {
        query: `{ ${pages.join(' ')} }`,
        token: alex.token,
      });

      expect(errorCodes(response)).toEqual(['BAD_USER_INPUT']);
      expect(response.errors?.[0]?.message).toMatch(/complexity/i);
    });

    it('cannot be lowered with a negative `first` next to expensive fields', async () => {
      const alex = await owner();
      const pages = Array.from(
        { length: 6 },
        (_, index) =>
          `p${String(index)}: myDogs(first: ${String(DOGS_PER_OWNER_MAX)}) { items { ${DOG_FIELDS} } nextCursor }`,
      );

      const response = await graphql(http(), {
        query: `{ ${pages.join(' ')} discount: myDogs(first: -100000) { items { ${DOG_FIELDS} } } }`,
        token: alex.token,
      });

      expect(errorCodes(response)).toEqual(['BAD_USER_INPUT']);
      expect(response.errors?.[0]?.message).toMatch(/complexity/i);
      expect(response.data ?? null).toBeNull();
    });

    it('allows a normal page', async () => {
      const alex = await owner();

      expect(errorCodes(await myDogs(alex, { first: DOGS_PER_OWNER_MAX }))).toEqual([]);
    });
  });
});

import { gql } from '@apollo/client';
import { HttpResponse } from 'msw';
import { graphql } from 'msw/graphql';
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import { createAuthSession } from '@/features/auth/auth-session';
import { ApiRequestError } from '@/shared/api/api-error';
import { fakeAuthApi, fakeSession } from '@/test/auth-fakes';

import { createApolloClient } from './apollo-client';

const server = setupServer();
const URI = 'http://localhost/graphql';
/** MSW 3 scopes GraphQL handlers to one endpoint. */
const api = graphql.link(URI);
const ME = gql`
  query Me {
    me {
      id
      displayName
    }
  }
`;
const ME_DATA = { me: { __typename: 'Me', id: 'u1', displayName: 'Alex' } };

interface GraphqlBody {
  data: Record<string, unknown> | null;
  errors?: { message: string; extensions: { code: string } }[];
}

/** A GraphQL response; typed so MSW's GraphQL handlers accept it. */
function respond(body: GraphqlBody) {
  // MSW 3 does not infer the body type from the argument (NoInfer), so it is passed.
  return HttpResponse.json<GraphqlBody>(body);
}

function unauthenticated() {
  return respond({
    data: null,
    errors: [{ message: 'Authentication required', extensions: { code: 'UNAUTHENTICATED' } }],
  });
}

/** `me` succeeds only with `Bearer <token>`; every Authorization header seen is recorded. */
function meAcceptingToken(token: string, seen: (string | null)[]) {
  return api.query('Me', ({ request }) => {
    const header = request.headers.get('authorization');
    seen.push(header);
    return header === `Bearer ${token}` ? respond({ data: ME_DATA }) : unauthenticated();
  });
}

/** A signed-in tab whose access token has gone stale; the REST refresh issues `fresh`. */
async function signedInTab(refresh = vi.fn(() => Promise.resolve(fakeSession())), stale = 'stale') {
  const api = fakeAuthApi({
    login: vi.fn(() => Promise.resolve({ ...fakeSession(), accessToken: stale })),
    refresh,
  });
  const session = createAuthSession({ api, locks: undefined });
  await session.login({ email: 'alex@example.com', password: 'correct horse battery' });
  const client = createApolloClient({ session, uri: URI });
  const query = () => client.query({ query: ME, fetchPolicy: 'network-only' });
  return { api, session, client, query };
}

function freshSession() {
  return { ...fakeSession(), accessToken: 'fresh' };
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

describe('createApolloClient', () => {
  it('sends the session’s access token as a bearer token', async () => {
    const seen: (string | null)[] = [];
    server.use(meAcceptingToken('stale', seen));
    const { query } = await signedInTab();

    const result = await query();

    expect(result.data).toEqual(ME_DATA);
    expect(seen).toEqual(['Bearer stale']);
  });

  it('sends no Authorization header without a session, and stays out when the cookie is refused', async () => {
    const seen: (string | null)[] = [];
    server.use(meAcceptingToken('stale', seen));
    const refresh = vi.fn(() =>
      Promise.reject(new ApiRequestError(401, 'UNAUTHENTICATED', 'No session')),
    );
    const session = createAuthSession({ api: fakeAuthApi({ refresh }), locks: undefined });
    const client = createApolloClient({ session, uri: URI });

    await expect(client.query({ query: ME })).rejects.toThrow('Authentication required');
    expect(seen).toEqual([null]);
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('refreshes through the session on UNAUTHENTICATED and retries once with the new token', async () => {
    const seen: (string | null)[] = [];
    server.use(meAcceptingToken('fresh', seen));
    const refresh = vi.fn(() => Promise.resolve(freshSession()));
    const { query, session } = await signedInTab(refresh);

    const result = await query();

    expect(result.data).toEqual(ME_DATA);
    expect(seen).toEqual(['Bearer stale', 'Bearer fresh']);
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(session.getAccessToken()).toBe('fresh');
  });

  it('refreshes once for concurrent queries that all hit an expired token', async () => {
    const seen: (string | null)[] = [];
    server.use(meAcceptingToken('fresh', seen));
    const refresh = vi.fn(
      () =>
        new Promise<ReturnType<typeof freshSession>>((resolve) => {
          setTimeout(() => {
            resolve(freshSession());
          }, 20);
        }),
    );
    const { query } = await signedInTab(refresh);

    const results = await Promise.all([query(), query(), query()]);

    expect(results.map((result) => result.data)).toEqual([ME_DATA, ME_DATA, ME_DATA]);
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('does not refresh again for a stale response that arrives after the token changed', async () => {
    const seen: (string | null)[] = [];
    let staleAnswers = 0;
    server.use(
      api.query('Me', async ({ request }) => {
        const header = request.headers.get('authorization');
        seen.push(header);
        if (header === 'Bearer fresh') {
          return respond({ data: ME_DATA });
        }
        staleAnswers += 1;
        // The second stale request is answered only after the first one's refresh finished.
        if (staleAnswers === 2) {
          await new Promise((resolve) => setTimeout(resolve, 100));
        }
        return unauthenticated();
      }),
    );
    const refresh = vi.fn(() => Promise.resolve(freshSession()));
    const { client } = await signedInTab(refresh);
    // Two real requests: Apollo would otherwise share one for identical queries in flight.
    const separateQuery = () =>
      client.query({
        query: ME,
        fetchPolicy: 'network-only',
        context: { queryDeduplication: false },
      });

    const results = await Promise.all([separateQuery(), separateQuery()]);

    expect(results.map((result) => result.data)).toEqual([ME_DATA, ME_DATA]);
    expect(seen.filter((header) => header === 'Bearer stale')).toHaveLength(2);
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('keeps the session when the refresh fails on the network, and returns the original error', async () => {
    server.use(api.query('Me', () => unauthenticated()));
    const refresh = vi.fn(() => Promise.reject(new ApiRequestError(0, 'NETWORK_ERROR', 'offline')));
    const { query, session } = await signedInTab(refresh);

    await expect(query()).rejects.toThrow('Authentication required');
    expect(session.getState().status).toBe('authenticated');
  });

  it('gives up after one retry when the new token is refused too', async () => {
    server.use(api.query('Me', () => unauthenticated()));
    const refresh = vi.fn(() => Promise.resolve(freshSession()));
    const { query } = await signedInTab(refresh);

    await expect(query()).rejects.toThrow('Authentication required');
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('returns the original error and leaves sign-out to the session when the refresh is refused', async () => {
    server.use(api.query('Me', () => unauthenticated()));
    const refresh = vi.fn(() =>
      Promise.reject(new ApiRequestError(401, 'UNAUTHENTICATED', 'Session expired')),
    );
    const { query, session } = await signedInTab(refresh);

    await expect(query()).rejects.toThrow('Authentication required');
    expect(session.getState()).toEqual({ status: 'anonymous' });
  });

  it('does not refresh for other errors', async () => {
    server.use(
      api.query('Me', () =>
        respond({
          data: null,
          errors: [{ message: 'Invalid input', extensions: { code: 'BAD_USER_INPUT' } }],
        }),
      ),
    );
    const refresh = vi.fn(() => Promise.resolve(freshSession()));
    const { query } = await signedInTab(refresh);

    await expect(query()).rejects.toThrow('Invalid input');
    expect(refresh).not.toHaveBeenCalled();
  });
});

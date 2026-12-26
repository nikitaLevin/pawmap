import { useQuery } from '@apollo/client/react';
import { act, render, screen } from '@testing-library/react';
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import type * as ApolloClientModule from '@/shared/graphql/apollo-client';
import { MY_PROFILE_QUERY } from '@/features/profile/profile.documents';
import { AuthGate } from '@/features/auth/auth-gate';
import { authHarness, fakeSession, router } from '@/test/auth-fakes';
import { graphqlApi, graphqlResponse, TEST_GRAPHQL_URI } from '@/test/graphql';

import { AppShell } from './app-shell';

vi.mock('next/navigation', () => ({ usePathname: () => '/profile/edit', useRouter: () => router }));
// The shell builds its client for `/graphql`; under test that needs an origin.
vi.mock('@/shared/graphql/apollo-client', async (importOriginal) => {
  const original = await importOriginal<typeof ApolloClientModule>();
  return {
    ...original,
    createApolloClient: (options: Parameters<typeof original.createApolloClient>[0]) =>
      original.createApolloClient({ ...options, uri: TEST_GRAPHQL_URI }),
  };
});

const server = setupServer();

const CREDENTIALS = { email: 'alex@example.com', password: 'correct horse battery' };

function profileFor(displayName: string) {
  return {
    __typename: 'Me',
    id: `id-${displayName}`,
    email: `${displayName.toLowerCase()}@example.com`,
    displayName,
    bio: null,
    interests: [],
    emailVerified: false,
  };
}

function ProfileName() {
  const { data } = useQuery(MY_PROFILE_QUERY);
  return <p>{data?.me.displayName ?? 'loading'}</p>;
}

async function signedIn() {
  const harness = authHarness();
  await harness.manager.login({ email: 'alex@example.com', password: 'correct horse battery' });
  return harness;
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

describe('AppShell', () => {
  it('marks the current section in the bottom navigation, nested pages included', async () => {
    const { wrapper: Wrapper } = await signedIn();

    render(
      <Wrapper>
        <AppShell>
          <p>page</p>
        </AppShell>
      </Wrapper>,
    );

    expect(screen.getByRole('navigation', { name: 'Main' })).toHaveTextContent('HomeMapProfile');
    expect(screen.getByRole('link', { name: 'Profile' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: 'Home' })).not.toHaveAttribute('aria-current');
  });

  it('reminds an unverified owner to confirm their address, above the page', async () => {
    const { wrapper: Wrapper } = await signedIn();

    render(
      <Wrapper>
        <AppShell>
          <p>page</p>
        </AppShell>
      </Wrapper>,
    );

    expect(screen.getByRole('region', { name: 'Confirm your email' })).toBeInTheDocument();
  });

  it('gives pages a GraphQL client that sends the session’s access token', async () => {
    const seen: (string | null)[] = [];
    server.use(
      graphqlApi.query('MyProfile', ({ request }) => {
        seen.push(request.headers.get('authorization'));
        return graphqlResponse({
          data: {
            me: {
              __typename: 'Me',
              id: 'u1',
              email: 'alex@example.com',
              displayName: 'Alex',
              bio: null,
              interests: [],
              emailVerified: false,
            },
          },
        });
      }),
    );
    const { wrapper: Wrapper } = await signedIn();

    render(
      <Wrapper>
        <AppShell>
          <ProfileName />
        </AppShell>
      </Wrapper>,
    );

    expect(await screen.findByText('Alex')).toBeVisible();
    expect(seen).toEqual(['Bearer access-token']);
  });

  it('starts a fresh client and cache for the next account after a logout in the same tab', async () => {
    const accounts: Readonly<Record<string, string>> = {
      'Bearer token-a': 'Alex',
      'Bearer token-b': 'Bea',
    };
    const seen: (string | null)[] = [];
    server.use(
      graphqlApi.query('MyProfile', ({ request }) => {
        const header = request.headers.get('authorization');
        seen.push(header);
        return graphqlResponse({ data: { me: profileFor(accounts[header ?? ''] ?? '?') } });
      }),
    );
    const login = vi
      .fn()
      .mockResolvedValueOnce({ ...fakeSession('Alex'), accessToken: 'token-a' })
      .mockResolvedValueOnce({ ...fakeSession('Bea'), accessToken: 'token-b' });
    const { manager, wrapper: Wrapper } = authHarness({ login });
    await manager.login(CREDENTIALS);
    render(
      <Wrapper>
        <AuthGate>
          <AppShell>
            <ProfileName />
          </AppShell>
        </AuthGate>
      </Wrapper>,
    );
    expect(await screen.findByText('Alex')).toBeVisible();

    await act(() => manager.logout());
    await act(() => manager.login(CREDENTIALS));

    expect(await screen.findByText('Bea')).toBeVisible();
    expect(screen.queryByText('Alex')).toBeNull();
    expect(seen).toEqual(['Bearer token-a', 'Bearer token-b']);
  });
});

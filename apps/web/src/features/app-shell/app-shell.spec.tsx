import { useQuery } from '@apollo/client/react';
import { render, screen } from '@testing-library/react';
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import type * as ApolloClientModule from '@/shared/graphql/apollo-client';
import { MY_PROFILE_QUERY } from '@/features/profile/profile.documents';
import { authHarness } from '@/test/auth-fakes';
import { graphqlApi, graphqlResponse, TEST_GRAPHQL_URI } from '@/test/graphql';

import { AppShell } from './app-shell';

vi.mock('next/navigation', () => ({ usePathname: () => '/profile/edit' }));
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
});

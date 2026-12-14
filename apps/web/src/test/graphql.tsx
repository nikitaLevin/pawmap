import { ApolloProvider } from '@apollo/client/react';
import { HttpResponse } from 'msw';
import { graphql } from 'msw/graphql';
import { type ReactNode } from 'react';

import { createApolloClient } from '@/shared/graphql/apollo-client';
import { ThemeProvider } from '@/shared/theme/theme-provider';

import { authHarness } from './auth-fakes';

/** Absolute: specs run outside a browser, where `/graphql` has no origin. */
export const TEST_GRAPHQL_URI = 'http://localhost/graphql';

/** MSW 3 scopes GraphQL handlers to one endpoint. */
export const graphqlApi = graphql.link(TEST_GRAPHQL_URI);

export interface GraphqlErrorBody {
  message: string;
  extensions: { code: string };
}

export interface GraphqlBody {
  data: Record<string, unknown> | null;
  errors?: GraphqlErrorBody[];
}

/** A GraphQL response. MSW 3 does not infer the body type from the argument, so it is passed. */
export function graphqlResponse(body: GraphqlBody) {
  return HttpResponse.json<GraphqlBody>(body);
}

/** A response with one error carrying `extensions.code`, as the API sends it. */
export function graphqlError(code: string, message: string) {
  return graphqlResponse({ data: null, errors: [{ message, extensions: { code } }] });
}

/**
 * A signed-in session, a real Apollo Client against MSW, and the theme provider: what the
 * `(app)` area gives its screens.
 */
export async function signedInGraphqlHarness() {
  const harness = authHarness();
  await harness.manager.login({ email: 'alex@example.com', password: 'correct horse battery' });
  const client = createApolloClient({ session: harness.manager, uri: TEST_GRAPHQL_URI });
  const AuthWrapper = harness.wrapper;
  const wrapper = ({ children }: { readonly children: ReactNode }) => (
    <AuthWrapper>
      <ThemeProvider>
        <ApolloProvider client={client}>{children}</ApolloProvider>
      </ThemeProvider>
    </AuthWrapper>
  );
  return { ...harness, client, wrapper };
}

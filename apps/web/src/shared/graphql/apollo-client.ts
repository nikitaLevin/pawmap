import { ApolloClient, ApolloLink, HttpLink, InMemoryCache } from '@apollo/client';

import { createAuthLink, type GraphqlTokenSource } from './auth-link';

/** Same origin: the Next.js rewrite and proxy forward it to the API (config/http.ts). */
export const GRAPHQL_PATH = '/graphql';

export interface ApolloClientOptions {
  readonly session: GraphqlTokenSource;
  /** Absolute in tests, which run outside a browser. */
  readonly uri?: string;
}

/**
 * One client per signed-in tab session, so the normalised cache never outlives the session
 * that filled it (`GraphqlProvider` creates it inside the auth gate).
 */
export function createApolloClient({
  session,
  uri = GRAPHQL_PATH,
}: ApolloClientOptions): ApolloClient {
  return new ApolloClient({
    link: ApolloLink.from([createAuthLink(session), new HttpLink({ uri })]),
    cache: new InMemoryCache(),
  });
}

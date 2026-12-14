import { ApolloLink } from '@apollo/client';
import { from, mergeMap, type Observable, of } from 'rxjs';

/** The part of the tab's session (`AuthSessionManager`) the link needs. */
export interface GraphqlTokenSource {
  readonly getAccessToken: () => string | null;
  readonly refreshAccessToken: () => Promise<string>;
}

/** What the API puts in `extensions.code` for a missing, expired or forged token. */
const UNAUTHENTICATED = 'UNAUTHENTICATED';

function isUnauthenticated(result: ApolloLink.Result): boolean {
  const errors = 'errors' in result ? result.errors : undefined;
  return errors?.some((error) => error.extensions?.code === UNAUTHENTICATED) ?? false;
}

function withBearer(
  headers: Readonly<Record<string, string>> | undefined,
  token: string | null,
): Record<string, string> {
  return token === null ? { ...headers } : { ...headers, authorization: `Bearer ${token}` };
}

/**
 * Adds the in-memory access token to every operation. When the API answers `UNAUTHENTICATED`
 * (the token expired), it asks the session for a new one and retries the operation once. The
 * refresh itself is the session's: single-flight within the tab and under the cross-tab Web
 * Lock (F8), shared with REST retries. If the refresh fails, the original error goes back to
 * the caller and the session decides whether that means signed out (401/403) or offline.
 */
export function createAuthLink(tokens: GraphqlTokenSource): ApolloLink {
  return new ApolloLink((operation, forward) => {
    const send = (token: string | null): Observable<ApolloLink.Result> => {
      operation.setContext(({ headers }: { headers?: Record<string, string> }) => ({
        headers: withBearer(headers, token),
      }));
      return forward(operation);
    };
    const retryOnce = (refused: ApolloLink.Result): Observable<ApolloLink.Result> =>
      from(tokens.refreshAccessToken().catch(() => null)).pipe(
        mergeMap((token) => (token === null ? of(refused) : send(token))),
      );
    return send(tokens.getAccessToken()).pipe(
      mergeMap((result) => (isUnauthenticated(result) ? retryOnce(result) : of(result))),
    );
  });
}

import { unwrapResolverError } from '@apollo/server/errors';
import { ApolloServerPluginLandingPageDisabled } from '@apollo/server/plugin/disabled';
import { ApolloServerPluginLandingPageLocalDefault } from '@apollo/server/plugin/landingPage/default';
import { ApolloDriver, type ApolloDriverConfig } from '@nestjs/apollo';
import { GRAPHQL_MAX_COMPLEXITY, GRAPHQL_MAX_DEPTH } from '@pawmap/shared-types';

import { createComplexityPlugin } from './complexity.plugin.js';
import { createDepthLimitRule } from './depth-limit.rule.js';
import { toGraphQLFormattedError } from './gql-error.mapper.js';
import { type GraphqlContext } from './request-context.js';
import { type RequestLoaders } from './request-loaders.js';

/** Outside the REST prefix; the web app's rewrite and proxy forward it (apps/web/src/config/http.ts). */
export const GRAPHQL_PATH = '/graphql';

/**
 * Lexical tokens a document may have; graphql's parser stops past this. The largest real
 * operation is far below it (100 aliased `me` fields are about 600), and it bounds the work any
 * validation rule or the complexity estimate can be made to do.
 */
const GRAPHQL_MAX_TOKENS = 2_000;

export interface GraphqlOptionsInput {
  readonly production: boolean;
  /** Receives the stack of an unexpected error; clients only see a generic message. */
  readonly logError: (detail: unknown) => void;
  /** Called once per request: DataLoaders cache what they load, so each request needs new ones. */
  readonly createLoaders: () => RequestLoaders;
}

function errorDetail(error: unknown): unknown {
  const original = unwrapResolverError(error);
  return original instanceof Error ? (original.stack ?? original.message) : original;
}

/**
 * Apollo server options (PLAN §3.1, GraphQL hardening):
 * - schema built in memory from the code-first classes, sorted; `schema:generate` writes the
 *   committed `src/schema.gql` and the drift test compares the two;
 * - CSRF prevention and no HTTP batching (one operation per request, so a batch cannot
 *   multiply one request's budget);
 * - a token cap on documents, a depth limit as a validation rule, a complexity budget as a plugin;
 * - introspection, the Sandbox and "did you mean" hints only outside production;
 * - errors leave with a shared code in `extensions.code` and no stack trace;
 * - each request's context carries its own DataLoaders.
 */
export function createGraphqlOptions({
  production,
  logError,
  createLoaders,
}: GraphqlOptionsInput): ApolloDriverConfig {
  return {
    driver: ApolloDriver,
    path: GRAPHQL_PATH,
    autoSchemaFile: true,
    sortSchema: true,
    playground: false,
    csrfPrevention: true,
    allowBatchedHttpRequests: false,
    introspection: !production,
    hideSchemaDetailsFromClientErrors: production,
    includeStacktraceInErrorResponses: false,
    parseOptions: { maxLexicalTokens: GRAPHQL_MAX_TOKENS },
    validationRules: [createDepthLimitRule(GRAPHQL_MAX_DEPTH)],
    plugins: [
      production
        ? ApolloServerPluginLandingPageDisabled()
        : ApolloServerPluginLandingPageLocalDefault({ footer: false }),
      createComplexityPlugin({ maxComplexity: GRAPHQL_MAX_COMPLEXITY }),
    ],
    context: ({ req, res }: Pick<GraphqlContext, 'req' | 'res'>): GraphqlContext => ({
      req,
      res,
      loaders: createLoaders(),
    }),
    formatError: (formatted, error) => {
      const result = toGraphQLFormattedError(formatted, error);
      if (result.extensions?.code === 'INTERNAL_SERVER_ERROR') {
        logError(errorDetail(error));
      }
      return result;
    },
  };
}

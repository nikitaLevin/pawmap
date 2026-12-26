import { type ApolloServerPlugin } from '@apollo/server';
import { type DocumentNode, GraphQLError, type GraphQLSchema } from 'graphql';
import { type ComplexityEstimator } from '@nestjs/graphql';
import { fieldExtensionsEstimator, getComplexity, simpleEstimator } from 'graphql-query-complexity';

/**
 * Cost of a root field that reads the database, set with `@Query(…, { complexity })`. With the
 * budget of 500 it allows a few dozen such fields per request, so 100 aliased `me` fields
 * (each 10 + its selections) are refused.
 */
export const DB_FIELD_COMPLEXITY = 10;
/** Every other field (scalars, objects already loaded). */
const DEFAULT_FIELD_COMPLEXITY = 1;

export interface ComplexityPluginOptions {
  readonly maxComplexity: number;
}

interface Operation {
  readonly schema: GraphQLSchema;
  readonly document: DocumentNode;
  readonly operationName: string | null;
  readonly variables: Record<string, unknown> | undefined;
}

function badInput(message: string): GraphQLError {
  return new GraphQLError(message, { extensions: { code: 'BAD_USER_INPUT' } });
}

function measure({ schema, document, operationName, variables }: Operation): number {
  try {
    return getComplexity({
      schema,
      query: document,
      ...(operationName === null ? {} : { operationName }),
      variables: variables ?? {},
      estimators: [
        fieldExtensionsEstimator(),
        simpleEstimator({ defaultComplexity: DEFAULT_FIELD_COMPLEXITY }),
      ],
    });
  } catch (error: unknown) {
    // Variables that do not match their declared types; execution would refuse them too.
    throw badInput(error instanceof Error ? error.message : 'Invalid variables');
  }
}

/**
 * Refuses an operation whose estimated cost exceeds the budget, after it validated and before
 * it executes. Each field counts once per occurrence, so aliases and fragment spreads are paid
 * for; a field's cost is its `complexity` extension, else 1, plus that of its selections.
 */
export function createComplexityPlugin({
  maxComplexity,
}: ComplexityPluginOptions): ApolloServerPlugin {
  const enforce = (operation: Operation): void => {
    const complexity = measure(operation);
    if (complexity > maxComplexity) {
      throw badInput(
        `Query complexity ${String(complexity)} exceeds the maximum of ${String(maxComplexity)}.`,
      );
    }
  };
  return {
    requestDidStart: () =>
      Promise.resolve({
        // Always a promise, so a refusal reaches Apollo as a rejection, never a synchronous throw.
        didResolveOperation: ({ schema, document, operationName, request }) =>
          Promise.resolve().then(() => {
            enforce({ schema, document, operationName, variables: request.variables });
          }),
      }),
  };
}

/**
 * Cost of a paginated list field (`{ items, nextCursor }`): the DB read plus its selection
 * once per item the page can hold, so a large `first` is paid for and the budget still bites.
 * The estimate runs before argument validation, so `first` is clamped to 1…`maxFirst`: a
 * negative value would otherwise subtract from the cost of the rest of the operation.
 */
export function connectionComplexity(maxFirst: number): ComplexityEstimator {
  return ({ args, childComplexity }) => {
    const requested: unknown = args.first;
    const first =
      typeof requested === 'number' ? Math.min(Math.max(requested, 1), maxFirst) : maxFirst;
    return DB_FIELD_COMPLEXITY + first * childComplexity;
  };
}

import { fileURLToPath } from 'node:url';

import { type GraphQLSchema, lexicographicSortSchema, printSchema } from 'graphql';

/** `apps/api/src/schema.gql`, committed and read by the web app's codegen. */
export const SCHEMA_FILE_PATH = fileURLToPath(new URL('../../src/schema.gql', import.meta.url));

const HEADER = [
  '# Generated from the code-first resolvers. Do not edit by hand:',
  '# run `pnpm --filter @pawmap/api schema:generate` (needs Docker) and commit the result.',
  '',
  '',
].join('\n');

/** Sorted, so the file only changes when the schema does. */
export function printSchemaFile(schema: GraphQLSchema): string {
  return `${HEADER}${printSchema(lexicographicSortSchema(schema))}\n`;
}

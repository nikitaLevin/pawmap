import { type CodegenConfig } from '@graphql-codegen/cli';

/**
 * Web GraphQL types from the API's committed schema (PLAN §3.1, §10.4). Run `pnpm turbo codegen`
 * after the schema or an operation changes and commit `src/graphql/generated`; CI fails when a
 * fresh run differs (codegen drift).
 */
const config: CodegenConfig = {
  schema: '../api/src/schema.gql',
  documents: ['src/**/*.{ts,tsx}', '!src/graphql/generated/**'],
  ignoreNoDocuments: false,
  generates: {
    'src/graphql/generated/': {
      preset: 'client',
      presetConfig: { fragmentMasking: false },
      config: {
        useTypeImports: true,
        // Unions of the shared spellings (`'hiking'`), matching `Interest` in shared-types.
        enumsAsTypes: true,
        strictScalars: true,
        scalars: { ID: 'string' },
      },
    },
  },
};

export default config;

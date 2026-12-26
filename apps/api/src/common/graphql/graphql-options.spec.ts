import { GRAPHQL_MAX_DEPTH } from '@pawmap/shared-types';
import { GraphQLError, type GraphQLFormattedError } from 'graphql';
import { describe, expect, it, vi } from 'vitest';

import { ConflictError } from '../errors/domain-error.js';
import { createGraphqlOptions } from './graphql-options.js';
import { type RequestLoaders } from './request-loaders.js';

function options(production: boolean) {
  const logError = vi.fn();
  const createLoaders = vi.fn(() => ({ marker: Symbol('loaders') }) as unknown as RequestLoaders);
  return {
    config: createGraphqlOptions({ production, logError, createLoaders }),
    logError,
    createLoaders,
  };
}

type ContextFactory = (ctx: object) => { readonly loaders?: unknown };

/** The plugin's identifying name, from Apollo's internal `__internal_plugin_id__`. */
function pluginIds(production: boolean): readonly string[] {
  const plugins = options(production).config.plugins ?? [];
  return plugins.map(
    (plugin) => (plugin as { __internal_plugin_id__?: string }).__internal_plugin_id__ ?? 'custom',
  );
}

describe('createGraphqlOptions', () => {
  it.each([true, false])('keeps the always-on hardening (production: %s)', (production) => {
    const { config } = options(production);

    expect(config).toMatchObject({
      path: '/graphql',
      autoSchemaFile: true,
      sortSchema: true,
      csrfPrevention: true,
      allowBatchedHttpRequests: false,
      includeStacktraceInErrorResponses: false,
      playground: false,
    });
    // Realtime goes over Socket.IO (PLAN §3.5): no GraphQL subscriptions.
    expect(config).not.toHaveProperty('subscriptions');
    expect(config.validationRules).toHaveLength(1);
    // Caps the document before parsing, so no rule ever walks an outsized one.
    expect(config.parseOptions).toEqual({ maxLexicalTokens: 2_000 });
  });

  it('turns introspection, the Sandbox and schema hints off in production', () => {
    const { config } = options(true);

    expect(config.introspection).toBe(false);
    expect(config.hideSchemaDetailsFromClientErrors).toBe(true);
    expect(pluginIds(true)).toContain('LandingPageDisabled');
  });

  it('serves introspection and the local Sandbox outside production', () => {
    const { config } = options(false);

    expect(config.introspection).toBe(true);
    expect(config.hideSchemaDetailsFromClientErrors).toBe(false);
    // The local Sandbox plugin carries no id; it is the one that is neither disabled nor ours.
    expect(pluginIds(false)).not.toContain('LandingPageDisabled');
    expect(options(false).config.plugins).toHaveLength(2);
  });

  it('always installs the complexity plugin next to the landing page one', () => {
    expect(pluginIds(true)).toEqual(['LandingPageDisabled', 'custom']);
    expect(options(true).config.plugins).toHaveLength(2);
  });

  it('formats a domain error into extensions.code without logging it', () => {
    const { config, logError } = options(true);
    const original = new ConflictError();

    const result = config.formatError?.(
      { message: original.message, extensions: { code: 'INTERNAL_SERVER_ERROR' } },
      new GraphQLError(original.message, { originalError: original }),
    );

    expect(result?.extensions).toEqual({ code: 'CONFLICT' });
    expect(logError).not.toHaveBeenCalled();
  });

  it('logs an unexpected error with its stack and returns the generic one', () => {
    const { config, logError } = options(true);
    const original = new Error('relation "users" does not exist');
    const formatted: GraphQLFormattedError = { message: original.message };

    const result = config.formatError?.(
      formatted,
      new GraphQLError(original.message, { originalError: original }),
    );

    expect(result?.message).toBe('Internal server error');
    expect(logError).toHaveBeenCalledWith(original.stack);
  });

  it('builds the context from the Express request and response, with loaders', () => {
    const req = {};
    const res = {};
    const { config, createLoaders } = options(false);

    const context = (config.context as ContextFactory)({ req, res });

    const [built] = createLoaders.mock.results;
    expect(context).toEqual({ req, res, loaders: built?.value as unknown });
  });

  it('creates new DataLoaders for every request, so no cache is shared between users', () => {
    const { config, createLoaders } = options(false);
    const build = config.context as ContextFactory;

    const first = build({ req: {}, res: {} });
    const second = build({ req: {}, res: {} });

    expect(createLoaders).toHaveBeenCalledTimes(2);
    expect(first.loaders).not.toBe(second.loaders);
  });

  it('limits depth to the shared constant', () => {
    expect(GRAPHQL_MAX_DEPTH).toBe(7);
  });
});

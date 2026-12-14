import { describe, expect, it } from 'vitest';

import {
  graphqlExecutionContext,
  httpExecutionContext,
} from '../../test-support/execution-context.js';
import { GqlAuthGuard } from './gql-auth.guard.js';
import { JwtAuthGuard } from './jwt-auth.guard.js';

describe('GqlAuthGuard', () => {
  const req = { headers: { authorization: 'Bearer x' } };

  it('hands passport the Express request from the GraphQL context', () => {
    expect(new GqlAuthGuard().getRequest(graphqlExecutionContext({ req, res: {} }))).toBe(req);
  });

  it('also works on a REST route', () => {
    expect(new GqlAuthGuard().getRequest(httpExecutionContext({ req, res: {} }))).toBe(req);
  });

  it('keeps JwtAuthGuard’s generic UNAUTHENTICATED handling', () => {
    expect(new GqlAuthGuard()).toBeInstanceOf(JwtAuthGuard);
  });
});

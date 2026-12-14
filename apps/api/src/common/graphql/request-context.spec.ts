import { describe, expect, it } from 'vitest';

import {
  graphqlExecutionContext,
  httpExecutionContext,
} from '../../test-support/execution-context.js';
import { requestResponseOf } from './request-context.js';

describe('requestResponseOf', () => {
  const req = { headers: { 'fly-client-ip': '203.0.113.7' } };
  const res = { header: () => undefined };

  it('returns the Express request and response of a REST call', () => {
    expect(requestResponseOf(httpExecutionContext({ req, res }))).toEqual({ req, res });
  });

  it('returns the Express request and response from the GraphQL context, not the resolver root', () => {
    const result = requestResponseOf(graphqlExecutionContext({ req, res }));

    expect(result.req).toBe(req);
    expect(result.res).toBe(res);
  });
});

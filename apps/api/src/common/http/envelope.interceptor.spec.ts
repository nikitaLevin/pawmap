import { type CallHandler, type ExecutionContext } from '@nestjs/common';
import { lastValueFrom, of } from 'rxjs';
import { describe, expect, it } from 'vitest';

import { EnvelopeInterceptor } from './envelope.interceptor.js';

function contextOfType(type: string): ExecutionContext {
  return { getType: () => type } as unknown as ExecutionContext;
}

function handlerReturning(value: unknown): CallHandler {
  return { handle: () => of(value) };
}

describe('EnvelopeInterceptor', () => {
  const interceptor = new EnvelopeInterceptor();

  it('wraps HTTP results in a success envelope', async () => {
    const result = await lastValueFrom(
      interceptor.intercept(contextOfType('http'), handlerReturning({ status: 'ok' })),
    );

    expect(result).toEqual({ success: true, data: { status: 'ok' }, error: null, meta: null });
  });

  it('passes non-HTTP results (GraphQL, WebSocket) through untouched', async () => {
    const result = await lastValueFrom(
      interceptor.intercept(contextOfType('graphql'), handlerReturning({ me: null })),
    );

    expect(result).toEqual({ me: null });
  });
});

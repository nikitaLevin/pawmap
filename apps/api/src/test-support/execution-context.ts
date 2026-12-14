import { type ExecutionContext } from '@nestjs/common';

/** Request and response objects a fake context carries; only what the code under test reads. */
export interface FakeHttp {
  readonly req: object;
  readonly res: object;
  /** The handler whose metadata guards read; a plain stand-in by default. */
  readonly handler?: (...args: never[]) => unknown;
}

class FakeClass {
  readonly kind = 'fake';
}
function fakeHandler(): void {
  // A stand-in resolver or route handler; its name feeds throttler keys.
}

/** A REST execution context, as Nest builds it for a controller method. */
export function httpExecutionContext({
  req,
  res,
  handler = fakeHandler,
}: FakeHttp): ExecutionContext {
  const args = [req, res, undefined];
  return {
    getType: () => 'http',
    getArgs: () => args,
    getArgByIndex: (index: number) => args[index],
    getClass: () => FakeClass,
    getHandler: () => handler,
    switchToHttp: () => ({
      getRequest: () => req,
      getResponse: () => res,
      getNext: () => undefined,
    }),
  } as unknown as ExecutionContext;
}

/**
 * A GraphQL execution context: args are `[root, args, context, info]`, and `switchToHttp()`
 * returns the root and args, not the request, which is why code must not use it here.
 */
export function graphqlExecutionContext({
  req,
  res,
  handler = fakeHandler,
}: FakeHttp): ExecutionContext {
  const args = [undefined, {}, { req, res }, {}];
  return {
    getType: () => 'graphql',
    getArgs: () => args,
    getArgByIndex: (index: number) => args[index],
    getClass: () => FakeClass,
    getHandler: () => handler,
    switchToHttp: () => ({
      getRequest: () => args[0],
      getResponse: () => args[1],
      getNext: () => args[2],
    }),
  } as unknown as ExecutionContext;
}

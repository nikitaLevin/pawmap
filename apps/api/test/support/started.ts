/**
 * Unwraps a resource that `beforeAll` assigns. Specs declare it as `T | undefined` so `afterAll`
 * can skip what was never created (F3); tests reach it through this instead of `!`.
 */
export function started<T>(resource: T | undefined, name: string): T {
  if (resource === undefined) {
    throw new Error(`${name} was not started; see the beforeAll error above`);
  }
  return resource;
}

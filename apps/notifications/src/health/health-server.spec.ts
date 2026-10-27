import { afterEach, describe, expect, it } from 'vitest';

import { HealthServer } from './health-server.js';

/** Port 0 lets the OS pick a free port, so tests never collide. */
const ANY_FREE_PORT = 0;

describe('HealthServer', () => {
  let server: HealthServer | undefined;

  afterEach(async () => {
    await server?.onApplicationShutdown();
    server = undefined;
  });

  async function start(): Promise<string> {
    server = new HealthServer({ HEALTH_PORT: ANY_FREE_PORT });
    await server.onApplicationBootstrap();
    return `http://127.0.0.1:${String(server.port())}`;
  }

  it('answers GET /health with 200 and an ok status', async () => {
    const baseUrl = await start();

    const response = await fetch(`${baseUrl}/health`);

    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('application/json');
    expect(await response.json()).toEqual({ status: 'ok' });
  });

  it('answers /health with a query string, as Fly checks may add one', async () => {
    const baseUrl = await start();

    const response = await fetch(`${baseUrl}/health?probe=fly`);

    expect(response.status).toBe(200);
  });

  it.each([
    ['GET', '/'],
    ['GET', '/healthz'],
    ['POST', '/health'],
  ])('answers %s %s with 404', async (method, path) => {
    const baseUrl = await start();

    const response = await fetch(`${baseUrl}${path}`, { method });

    expect(response.status).toBe(404);
  });

  it('stops listening on shutdown', async () => {
    const baseUrl = await start();

    await server?.onApplicationShutdown();
    server = undefined;

    await expect(fetch(`${baseUrl}/health`)).rejects.toThrow();
  });

  it('refuses to report a port before it has started', () => {
    server = new HealthServer({ HEALTH_PORT: ANY_FREE_PORT });

    expect(() => server?.port()).toThrow(/not listening/);
  });

  it('treats shutdown before start as a no-op', async () => {
    server = new HealthServer({ HEALTH_PORT: ANY_FREE_PORT });

    await expect(server.onApplicationShutdown()).resolves.toBeUndefined();
  });
});

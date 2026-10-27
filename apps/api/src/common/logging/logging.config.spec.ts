import { createServer, type IncomingMessage, type Server } from 'node:http';
import { Writable } from 'node:stream';

import { pinoHttp } from 'pino-http';
import request from 'supertest';
import { afterEach, describe, expect, it } from 'vitest';

import { buildPinoHttpOptions, resolveRequestId } from './logging.config.js';

/** Collects pino's JSON lines in memory. */
function memoryStream(): { stream: Writable; lines: () => Record<string, unknown>[] } {
  const chunks: string[] = [];
  const stream = new Writable({
    write(chunk: Buffer, _encoding, done) {
      chunks.push(chunk.toString());
      done();
    },
  });
  const lines = (): Record<string, unknown>[] =>
    chunks
      .join('')
      .split('\n')
      .filter(Boolean)
      .map((line) => JSON.parse(line) as Record<string, unknown>);
  return { stream, lines };
}

describe('buildPinoHttpOptions', () => {
  let server: Server | undefined;

  afterEach(() => {
    server?.close();
    server = undefined;
  });

  function serve(log: (req: IncomingMessage) => void): {
    app: Server;
    lines: () => Record<string, unknown>[];
  } {
    const { stream, lines } = memoryStream();
    const middleware = pinoHttp(buildPinoHttpOptions({ LOG_LEVEL: 'info' }), stream);
    server = createServer((req, res) => {
      middleware(req, res);
      log(req);
      res.setHeader('set-cookie', 'refresh=opaque-refresh-token; HttpOnly');
      res.end('ok');
    });
    return { app: server, lines };
  }

  it('redacts credentials in request and response headers', async () => {
    const { app, lines } = serve(() => undefined);

    await request(app)
      .get('/api/v1/dogs')
      .set('Authorization', 'Bearer secret-access-token')
      .set('Cookie', 'refresh=opaque-refresh-token');

    const output = JSON.stringify(lines());
    expect(output).not.toContain('secret-access-token');
    expect(output).not.toContain('opaque-refresh-token');
    expect(output).toContain('[REDACTED]');
  });

  it('redacts coordinates and secrets in logged objects', async () => {
    const { app, lines } = serve((req) => {
      req.log.info(
        { position: { lat: 52.520008, lng: 13.404954 }, input: { password: 'hunter2' } },
        'walk position received',
      );
    });

    await request(app).get('/api/v1/walk');

    const output = JSON.stringify(lines());
    expect(output).not.toContain('52.520008');
    expect(output).not.toContain('13.404954');
    expect(output).not.toContain('hunter2');
  });

  it('logs at the configured level', () => {
    expect(buildPinoHttpOptions({ LOG_LEVEL: 'warn' }).level).toBe('warn');
  });

  it.each(['/api/v1/health', '/api/v1/health/ready', '/api/v1/health/ready?probe=fly'])(
    'does not log requests to %s, which Fly polls',
    async (path) => {
      const { app, lines } = serve(() => undefined);

      await request(app).get(path);

      expect(lines()).toHaveLength(0);
    },
  );

  it.each(['/api/v1/healthz', '/api/v1/health-tips', '/api/v1/health/ready/extra'])(
    'still logs %s, which only looks like a health endpoint',
    async (path) => {
      const { app, lines } = serve(() => undefined);

      await request(app).get(path);

      expect(lines()).toHaveLength(1);
    },
  );

  it('tags every request log line with a request ID', async () => {
    const { app, lines } = serve(() => undefined);

    await request(app).get('/api/v1/dogs').set('x-request-id', 'req-123');

    expect(lines()[0]).toMatchObject({ req: { id: 'req-123' } });
  });
});

describe('resolveRequestId', () => {
  function fakeExchange(header?: string | string[]): {
    req: { headers: Record<string, string | string[]> };
    res: { setHeader: (name: string, value: string) => void };
    headers: Record<string, string>;
  } {
    const headers: Record<string, string> = {};
    const req = { headers: header === undefined ? {} : { 'x-request-id': header } };
    const res = {
      setHeader: (name: string, value: string) => {
        headers[name] = value;
      },
    };
    return { req, res, headers };
  }

  it('reuses a well-formed incoming x-request-id and echoes it back', () => {
    const { req, res, headers } = fakeExchange('fly-abc_123');

    const id = resolveRequestId(req, res);

    expect(id).toBe('fly-abc_123');
    expect(headers['x-request-id']).toBe('fly-abc_123');
  });

  it('generates a UUID when the header is missing', () => {
    const { req, res, headers } = fakeExchange();

    const id = resolveRequestId(req, res);

    expect(id).toMatch(/^[0-9a-f-]{36}$/);
    expect(headers['x-request-id']).toBe(id);
  });

  it('replaces a header that could inject content into the logs', () => {
    const { req, res } = fakeExchange('evil\n{"level":60}');

    expect(resolveRequestId(req, res)).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('replaces an overly long header', () => {
    const { req, res } = fakeExchange('a'.repeat(200));

    expect(resolveRequestId(req, res)).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('ignores a repeated header', () => {
    const { req, res } = fakeExchange(['one', 'two']);

    expect(resolveRequestId(req, res)).toMatch(/^[0-9a-f-]{36}$/);
  });
});

import { randomUUID } from 'node:crypto';

import { LOG_REDACT_CENSOR, LOG_REDACT_PATHS } from '@pawmap/shared-types';
import { type Options } from 'pino-http';

import { type Env } from '../../config/env.js';

const REQUEST_ID_HEADER = 'x-request-id';
/** Accept upstream IDs (Fly, the web app) only if they cannot inject anything into a log line. */
const REQUEST_ID_PATTERN = /^[\w-]{1,128}$/;
/**
 * Fly polls these every few seconds; logging each poll would drown everything else.
 * Exact paths, so a future route that merely starts with `/api/v1/health` is still logged.
 */
const QUIET_PATHS: ReadonlySet<string> = new Set(['/api/v1/health', '/api/v1/health/ready']);

interface RequestLike {
  readonly headers: Readonly<Record<string, string | string[] | undefined>>;
}

interface ResponseLike {
  setHeader(name: string, value: string): unknown;
}

/** Reuses a well-formed incoming `x-request-id` or generates one, and echoes it on the response. */
export function resolveRequestId(req: RequestLike, res: ResponseLike): string {
  const incoming = req.headers[REQUEST_ID_HEADER];
  const id =
    typeof incoming === 'string' && REQUEST_ID_PATTERN.test(incoming) ? incoming : randomUUID();
  res.setHeader(REQUEST_ID_HEADER, id);
  return id;
}

/** JSON request logging with a request ID and redaction of credentials and coordinates. */
export function buildPinoHttpOptions(env: Pick<Env, 'LOG_LEVEL'>): Options {
  return {
    level: env.LOG_LEVEL,
    redact: { paths: [...LOG_REDACT_PATHS], censor: LOG_REDACT_CENSOR },
    genReqId: resolveRequestId,
    autoLogging: { ignore: (req) => isQuietPath(req.url) },
  };
}

function isQuietPath(url: string | undefined): boolean {
  const path = url?.split('?', 1)[0];
  return path !== undefined && QUIET_PATHS.has(path);
}

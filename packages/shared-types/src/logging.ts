// Log redaction shared by the API and the notifications worker (PLAN §1.2 rule 7, §3.5).

/** Keys whose values never reach the logs, wherever they appear in a logged object. */
export const SENSITIVE_LOG_KEYS = [
  'password',
  'newPassword',
  'token',
  'refreshToken',
  'authorization',
  'cookie',
  'lat',
  'lng',
  'latitude',
  'longitude',
] as const;

/** pino `redact.paths`: every sensitive key at the top level and one level deep, plus fixed paths. */
export const LOG_REDACT_PATHS: readonly string[] = [
  ...SENSITIVE_LOG_KEYS.flatMap((key) => [key, `*.${key}`]),
  'req.headers.authorization',
  'req.headers.cookie',
  'res.headers["set-cookie"]',
  // BullMQ job payloads can hold emails and single-use links (PLAN §3.3).
  'job.data',
  // An email job's link carries a raw token. Not a bare `url` key: that would hide `req.url`.
  'data.url',
  '*.data.url',
];

export const LOG_REDACT_CENSOR = '[REDACTED]';

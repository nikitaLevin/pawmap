import { createPrivateKey } from 'node:crypto';

import { z } from 'zod';

import { isDevJwtKey } from './dev-jwt-key.js';

const LOG_LEVELS = ['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'] as const;
const DEFAULT_PORT = 3001;
const MAX_PORT = 65_535;
const MIN_RSA_MODULUS_BITS = 2048;

/** Single-line env values (`.env`, CI) carry the PEM's newlines as `\n`. */
function unescapeNewlines(value: string): string {
  return value.replaceAll('\\n', '\n');
}

function isStrongRsaPrivateKey(pem: string): boolean {
  try {
    const key = createPrivateKey(pem);
    const bits = key.asymmetricKeyDetails?.modulusLength ?? 0;
    return key.asymmetricKeyType === 'rsa' && bits >= MIN_RSA_MODULUS_BITS;
  } catch {
    return false;
  }
}

/** RS256 signing key for access tokens (PEM). The public key is derived from it. */
const jwtPrivateKeySchema = z
  .string()
  .transform(unescapeNewlines)
  .refine(isStrongRsaPrivateKey, {
    message: `must be an RSA private key in PEM format, at least ${String(MIN_RSA_MODULUS_BITS)} bits`,
  });

const envObjectSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(MAX_PORT).default(DEFAULT_PORT),
  LOG_LEVEL: z.enum(LOG_LEVELS).default('info'),
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
  REDIS_URL: z.url({ protocol: /^rediss?$/ }),
  JWT_PRIVATE_KEY: jwtPrivateKeySchema,
  /**
   * The web app's origin. Emailed links are built from it, never from the request's `Host`,
   * so a forged header cannot point a reset link elsewhere.
   */
  WEB_ORIGIN: z.url({ protocol: /^https?$/ }).transform((value) => new URL(value).origin),
  /** BullMQ key prefix; the worker must use the same one. Tests isolate themselves with it. */
  QUEUE_PREFIX: z
    .string()
    .regex(/^[\w-]{1,64}$/)
    .default('bull'),
  /** Set by Fly on every machine; its presence means the app runs behind Fly's proxy. */
  FLY_APP_NAME: z.string().min(1).optional(),
});

/** API environment. Validated once at boot; the app refuses to start when it does not parse. */
export const envSchema = envObjectSchema.superRefine((env, ctx) => {
  if (env.NODE_ENV === 'production' && !env.WEB_ORIGIN.startsWith('https://')) {
    ctx.addIssue({ code: 'custom', path: ['WEB_ORIGIN'], message: 'must be https in production' });
  }
  if (env.NODE_ENV === 'production' && isDevJwtKey(env.JWT_PRIVATE_KEY)) {
    ctx.addIssue({
      code: 'custom',
      path: ['JWT_PRIVATE_KEY'],
      message:
        'is the public development key from .env.example; production needs its own (fly secrets set JWT_PRIVATE_KEY=...)',
    });
  }
});

/** The subset the TypeORM CLI needs, so migrations run without the rest of the app's config. */
export const databaseEnvSchema = envObjectSchema.pick({ DATABASE_URL: true });

export type Env = Readonly<z.infer<typeof envSchema>>;
export type EnvSource = Readonly<Record<string, string | undefined>>;

export class InvalidEnvError extends Error {
  constructor(problems: readonly string[]) {
    super(`Invalid environment:\n${problems.map((problem) => `  - ${problem}`).join('\n')}`);
    this.name = 'InvalidEnvError';
  }
}

/**
 * Parses `source` (usually `process.env`) against `schema`. The error lists every invalid
 * variable by name and never echoes values, which may be secrets.
 */
export function parseEnv(source: EnvSource): Env;
export function parseEnv<S extends z.ZodType>(source: EnvSource, schema: S): Readonly<z.infer<S>>;
export function parseEnv(source: EnvSource, schema: z.ZodType = envSchema): unknown {
  const result = schema.safeParse(source);
  if (!result.success) {
    throw new InvalidEnvError(
      result.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`),
    );
  }
  return Object.freeze(result.data);
}

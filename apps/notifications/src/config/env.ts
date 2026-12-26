import { z } from 'zod';

const DEFAULT_HEALTH_PORT = 8080;
const MAX_PORT = 65_535;
const LOG_LEVELS = ['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'] as const;

/** `smtp`: Mailpit locally; `resend`: production; `disabled`: until a sending domain is verified. */
export const MAIL_TRANSPORTS = ['smtp', 'resend', 'disabled'] as const;

const workerEnvObjectSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  HEALTH_PORT: z.coerce.number().int().min(0).max(MAX_PORT).default(DEFAULT_HEALTH_PORT),
  LOG_LEVEL: z.enum(LOG_LEVELS).default('info'),
  REDIS_URL: z.url({ protocol: /^rediss?$/ }),
  /** BullMQ key prefix; must match the API's `QUEUE_PREFIX`. */
  QUEUE_PREFIX: z
    .string()
    .regex(/^[\w-]{1,64}$/)
    .default('bull'),
  MAIL_TRANSPORT: z.enum(MAIL_TRANSPORTS),
  /** Sender, e.g. `Caniva <no-reply@your-domain>`. */
  MAIL_FROM: z.string().trim().min(3).optional(),
  SMTP_URL: z.url({ protocol: /^smtps?$/ }).optional(),
  RESEND_API_KEY: z.string().min(1).optional(),
});

/** Worker environment, validated once at boot; the worker refuses to start when it does not parse. */
export const workerEnvSchema = workerEnvObjectSchema.superRefine((env, ctx) => {
  const require = (key: 'MAIL_FROM' | 'SMTP_URL' | 'RESEND_API_KEY', why: string): void => {
    if (env[key] === undefined) {
      ctx.addIssue({ code: 'custom', path: [key], message: `is required ${why}` });
    }
  };
  if (env.MAIL_TRANSPORT !== 'disabled') {
    require('MAIL_FROM', 'to send email');
  }
  if (env.MAIL_TRANSPORT === 'smtp') {
    require('SMTP_URL', 'for MAIL_TRANSPORT=smtp');
  }
  if (env.MAIL_TRANSPORT === 'resend') {
    require('RESEND_API_KEY', 'for MAIL_TRANSPORT=resend');
  }
});

export type WorkerEnv = Readonly<z.infer<typeof workerEnvSchema>>;

/** Injection token for the validated, frozen {@link WorkerEnv}. */
export const WORKER_ENV = Symbol('WORKER_ENV');

/** Parses `source` (usually `process.env`). The error names invalid variables, never their values. */
export function parseWorkerEnv(source: Readonly<Record<string, string | undefined>>): WorkerEnv {
  const result = workerEnvSchema.safeParse(source);
  if (!result.success) {
    const problems = result.error.issues.map(
      (issue) => `  - ${issue.path.join('.')}: ${issue.message}`,
    );
    throw new Error(`Invalid environment:\n${problems.join('\n')}`);
  }
  return Object.freeze(result.data);
}

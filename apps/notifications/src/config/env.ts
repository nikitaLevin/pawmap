import { z } from 'zod';

const DEFAULT_HEALTH_PORT = 8080;
const MAX_PORT = 65_535;

/**
 * Worker environment, validated once at boot. Only the health port for now; Redis and the
 * mailer settings arrive with the BullMQ consumer in step 9.
 */
export const workerEnvSchema = z.object({
  HEALTH_PORT: z.coerce.number().int().min(0).max(MAX_PORT).default(DEFAULT_HEALTH_PORT),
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

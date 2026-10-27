import { type FactoryProvider, Inject, Injectable, Logger } from '@nestjs/common';

import { withTimeout } from '../../common/async/with-timeout.js';
import { ServiceUnavailableError } from '../../common/errors/domain-error.js';
import { DatabaseProbe } from '../../infra/db/database.probe.js';
import { RedisProbe } from '../../infra/redis/redis.probe.js';

/** A dependency that must answer before the API takes traffic. */
export interface DependencyProbe {
  readonly name: string;
  ping(): Promise<void>;
}

export interface ReadinessReport {
  readonly ready: boolean;
  readonly down: readonly string[];
}

/** Well under Fly's health-check timeout, so a hung dependency reads as "down", not as a hang. */
export const READINESS_TIMEOUT_MS = 2_000;

export const READINESS_PROBES = Symbol('READINESS_PROBES');

export const readinessProbesProvider: FactoryProvider<readonly DependencyProbe[]> = {
  provide: READINESS_PROBES,
  inject: [DatabaseProbe, RedisProbe],
  useFactory: (...probes: DependencyProbe[]) => probes,
};

@Injectable()
export class ReadinessService {
  private readonly logger = new Logger(ReadinessService.name);

  constructor(@Inject(READINESS_PROBES) private readonly probes: readonly DependencyProbe[]) {}

  /** Pings every dependency in parallel, each with {@link READINESS_TIMEOUT_MS}. */
  async check(): Promise<ReadinessReport> {
    const results = await Promise.allSettled(
      this.probes.map((probe) => withTimeout(probe.ping(), READINESS_TIMEOUT_MS, probe.name)),
    );
    const failures = this.probes.flatMap((probe, index) => {
      const result = results[index];
      return result?.status === 'rejected'
        ? [{ name: probe.name, reason: result.reason as unknown }]
        : [];
    });
    for (const { name, reason } of failures) {
      this.logger.warn(`Readiness: ${name} is down (${describeReason(reason)})`);
    }
    return { ready: failures.length === 0, down: failures.map(({ name }) => name) };
  }

  /** Throws {@link ServiceUnavailableError} unless every dependency answers. */
  async assertReady(): Promise<void> {
    const { ready } = await this.check();
    if (!ready) {
      // Which dependency is down goes to the logs, not to the public response.
      throw new ServiceUnavailableError('Service is not ready');
    }
  }
}

function describeReason(reason: unknown): string {
  return reason instanceof Error ? reason.message : String(reason);
}

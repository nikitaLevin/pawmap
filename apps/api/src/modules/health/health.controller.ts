import { Controller, Get } from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import { type HealthResponse } from '@pawmap/shared-types';

import { ReadinessService } from './readiness.service.js';

// Fly probes these every few seconds from a handful of addresses.
@SkipThrottle({ default: true, email: true })
@Controller('health')
export class HealthController {
  constructor(private readonly readiness: ReadinessService) {}

  /** Liveness: the process is up. It never touches dependencies, so an outage does not restart machines. */
  @Get()
  check(): HealthResponse {
    return { status: 'ok' };
  }

  /** Readiness: Postgres and Redis answer in time, otherwise 503 `SERVICE_UNAVAILABLE`. */
  @Get('ready')
  async ready(): Promise<HealthResponse> {
    await this.readiness.assertReady();
    return { status: 'ok' };
  }
}

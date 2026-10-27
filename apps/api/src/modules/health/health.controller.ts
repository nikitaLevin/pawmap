import { Controller, Get } from '@nestjs/common';
import { type HealthResponse } from '@pawmap/shared-types';

@Controller('health')
export class HealthController {
  /** Liveness only. Readiness (Postgres, Redis) arrives with `/health/ready` in step 2. */
  @Get()
  check(): HealthResponse {
    return { status: 'ok' };
  }
}

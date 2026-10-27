import { Module } from '@nestjs/common';

import { HealthController } from './health.controller.js';
import { ReadinessService, readinessProbesProvider } from './readiness.service.js';

@Module({
  controllers: [HealthController],
  providers: [ReadinessService, readinessProbesProvider],
})
export class HealthModule {}

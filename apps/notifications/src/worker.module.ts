import { Module } from '@nestjs/common';

import { parseWorkerEnv, WORKER_ENV, type WorkerEnv } from './config/env.js';
import { HealthServer } from './health/health-server.js';

/** Root module of the notifications worker. BullMQ processors and mail adapters arrive in step 9. */
@Module({
  providers: [
    // Env is validated while the module graph is built, so a bad environment stops the boot.
    { provide: WORKER_ENV, useFactory: (): WorkerEnv => parseWorkerEnv(process.env) },
    HealthServer,
  ],
})
export class WorkerModule {}

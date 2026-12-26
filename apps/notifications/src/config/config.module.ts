import { Global, Module } from '@nestjs/common';

import { parseWorkerEnv, WORKER_ENV, type WorkerEnv } from './env.js';

/** The validated env, parsed while the module graph is built, so a bad environment stops the boot. */
@Global()
@Module({
  providers: [{ provide: WORKER_ENV, useFactory: (): WorkerEnv => parseWorkerEnv(process.env) }],
  exports: [WORKER_ENV],
})
export class ConfigModule {}

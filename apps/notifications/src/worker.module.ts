import { BullModule } from '@nestjs/bullmq';
import { Inject, Logger, Module, type OnApplicationShutdown } from '@nestjs/common';
import { LOG_REDACT_CENSOR, LOG_REDACT_PATHS, NOTIFICATIONS_QUEUE } from '@pawmap/shared-types';
import { type Redis } from 'ioredis';
import { LoggerModule } from 'nestjs-pino';

import { ConfigModule } from './config/config.module.js';
import { WORKER_ENV, type WorkerEnv } from './config/env.js';
import { DEAD_LETTERS, RedisDeadLetters } from './email/dead-letters.js';
import { EmailProcessor } from './email/email.processor.js';
import { RedisSentLog, SENT_LOG } from './email/sent-log.js';
import { HealthServer } from './health/health-server.js';
import { QueueConnectionLifecycle } from './infra/queue-connection.js';
import { QueueConnectionModule } from './infra/queue-connection.module.js';
import {
  closeRedisClient,
  connectRedisClient,
  createRedisClient,
  REDIS_CLIENT,
} from './infra/redis-client.js';
import { createMailer } from './mail/create-mailer.js';
import { MAILER } from './mail/mailer.js';

/** Root module of the notifications worker (PLAN §3.3): BullMQ consumer, mailer, `/health`. */
@Module({
  imports: [
    ConfigModule,
    LoggerModule.forRootAsync({
      inject: [WORKER_ENV],
      // JSON logs with the same redaction as the API; job payloads (`job.data`) never appear.
      useFactory: (env: WorkerEnv) => ({
        pinoHttp: {
          level: env.LOG_LEVEL,
          redact: { paths: [...LOG_REDACT_PATHS], censor: LOG_REDACT_CENSOR },
        },
      }),
    }),
    BullModule.forRootAsync({
      imports: [QueueConnectionModule],
      inject: [WORKER_ENV, QueueConnectionLifecycle],
      useFactory: (env: WorkerEnv, lifecycle: QueueConnectionLifecycle) => ({
        connection: {
          url: env.REDIS_URL,
          connectionName: 'pawmap-notifications-queue',
          retryStrategy: lifecycle.retryStrategy,
        },
        prefix: env.QUEUE_PREFIX,
      }),
    }),
    BullModule.registerQueue({ name: NOTIFICATIONS_QUEUE }),
  ],
  providers: [
    {
      provide: REDIS_CLIENT,
      inject: [WORKER_ENV],
      useFactory: (env: WorkerEnv): Promise<Redis> =>
        connectRedisClient(createRedisClient(env.REDIS_URL, new Logger('Redis'))),
    },
    { provide: MAILER, inject: [WORKER_ENV], useFactory: createMailer },
    { provide: SENT_LOG, useClass: RedisSentLog },
    { provide: DEAD_LETTERS, useClass: RedisDeadLetters },
    EmailProcessor,
    HealthServer,
  ],
})
export class WorkerModule implements OnApplicationShutdown {
  constructor(@Inject(REDIS_CLIENT) private readonly redis: Redis) {}

  async onApplicationShutdown(): Promise<void> {
    await closeRedisClient(this.redis);
  }
}

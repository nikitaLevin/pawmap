import { BullModule } from '@nestjs/bullmq';
import { Global, Module } from '@nestjs/common';
import { NOTIFICATIONS_QUEUE } from '@pawmap/shared-types';

import { type Env } from '../../config/env.js';
import { ENV } from '../../config/env.module.js';
import { NotificationsQueue } from './notifications.queue.js';
import { QueueConnectionLifecycle } from './queue-connection.js';
import { QueueConnectionModule } from './queue-connection.module.js';

/**
 * BullMQ on the app's Redis (PLAN §3.3). BullMQ opens and closes its own connections (it needs
 * `maxRetriesPerRequest: null` and blocking clients), so it gets the URL, not the shared client.
 */
@Global()
@Module({
  imports: [
    BullModule.forRootAsync({
      imports: [QueueConnectionModule],
      inject: [ENV, QueueConnectionLifecycle],
      useFactory: (env: Env, lifecycle: QueueConnectionLifecycle) => ({
        connection: {
          url: env.REDIS_URL,
          connectionName: 'pawmap-api-queue',
          retryStrategy: lifecycle.retryStrategy,
        },
        prefix: env.QUEUE_PREFIX,
      }),
    }),
    BullModule.registerQueue({ name: NOTIFICATIONS_QUEUE }),
  ],
  providers: [NotificationsQueue],
  exports: [NotificationsQueue],
})
export class QueueModule {}

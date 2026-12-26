import { Module } from '@nestjs/common';

import { QueueConnectionLifecycle } from './queue-connection.js';

/** Not global, so its destroy hook runs early and stops BullMQ's reconnects before closing. */
@Module({ providers: [QueueConnectionLifecycle], exports: [QueueConnectionLifecycle] })
export class QueueConnectionModule {}

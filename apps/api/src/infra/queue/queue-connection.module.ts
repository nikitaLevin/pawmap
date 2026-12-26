import { Module } from '@nestjs/common';

import { QueueConnectionLifecycle } from './queue-connection.js';

/** Not global, and imported by AppModule itself, so its destroy hook runs before BullMQ's. */
@Module({ providers: [QueueConnectionLifecycle], exports: [QueueConnectionLifecycle] })
export class QueueConnectionModule {}

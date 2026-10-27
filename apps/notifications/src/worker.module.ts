import { Module } from '@nestjs/common';

/** Root module of the notifications worker. BullMQ processors and mail adapters arrive in step 8. */
@Module({})
export class WorkerModule {}

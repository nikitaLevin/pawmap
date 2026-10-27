import { type INestApplicationContext } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';

import { WorkerModule } from './worker.module.js';

type WorkerOptions = Parameters<typeof NestFactory.createApplicationContext>[1];

/**
 * Boots the worker as a standalone application context (no HTTP server).
 * Shutdown hooks let BullMQ workers finish their in-flight job on SIGTERM.
 */
export async function createWorker(options?: WorkerOptions): Promise<INestApplicationContext> {
  const context = await NestFactory.createApplicationContext(WorkerModule, options);
  context.enableShutdownHooks();
  return context;
}

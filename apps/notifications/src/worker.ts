import { type INestApplicationContext } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { Logger } from 'nestjs-pino';

import { WorkerModule } from './worker.module.js';

type WorkerOptions = Parameters<typeof NestFactory.createApplicationContext>[1];

function withoutLogger(options: WorkerOptions): Omit<NonNullable<WorkerOptions>, 'logger'> {
  const { logger: _logger, ...rest } = options ?? {};
  return rest;
}

/**
 * Boots the worker as a standalone application context (no HTTP server apart from `/health`).
 * Logs go through pino unless the caller passes its own `logger` (tests pass `false`).
 * Shutdown hooks let BullMQ finish the job in flight on SIGTERM.
 */
export async function createWorker(options?: WorkerOptions): Promise<INestApplicationContext> {
  const usePino = options?.logger === undefined;
  const context = await NestFactory.createApplicationContext(
    WorkerModule,
    usePino ? { bufferLogs: true, ...withoutLogger(options) } : options,
  );
  if (usePino) {
    context.useLogger(context.get(Logger));
  }
  context.enableShutdownHooks();
  return context;
}

import { once } from 'node:events';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';

import {
  Inject,
  Injectable,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from '@nestjs/common';
import { type HealthResponse } from '@pawmap/shared-types';

import { WORKER_ENV, type WorkerEnv } from '../config/env.js';

const HEALTH_PATH = '/health';
const OK_BODY = JSON.stringify({ status: 'ok' } satisfies HealthResponse);

/**
 * The worker's only HTTP surface: `GET /health` for Fly's check on the private network
 * (PLAN §3.3). It also keeps the process alive between jobs. Everything else is a 404.
 */
@Injectable()
export class HealthServer implements OnApplicationBootstrap, OnApplicationShutdown {
  private server: Server | undefined;

  constructor(@Inject(WORKER_ENV) private readonly env: Pick<WorkerEnv, 'HEALTH_PORT'>) {}

  async onApplicationBootstrap(): Promise<void> {
    const server = createServer(handle);
    server.listen(this.env.HEALTH_PORT);
    await once(server, 'listening');
    this.server = server;
  }

  async onApplicationShutdown(): Promise<void> {
    const server = this.server;
    if (server === undefined) {
      return;
    }
    this.server = undefined;
    server.closeAllConnections();
    server.close();
    await once(server, 'close');
  }

  /** The bound port; differs from the configured one when that is 0 (tests). */
  port(): number {
    const address = this.server?.address();
    if (address === undefined || address === null || typeof address === 'string') {
      throw new Error('Health server is not listening');
    }
    return address.port;
  }
}

function handle(req: IncomingMessage, res: ServerResponse): void {
  const path = req.url?.split('?', 1)[0];
  if (req.method === 'GET' && path === HEALTH_PATH) {
    res.writeHead(200, { 'content-type': 'application/json' }).end(OK_BODY);
    return;
  }
  res.writeHead(404).end();
}

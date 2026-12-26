import { RedisContainer } from '@testcontainers/redis';
import { GenericContainer, Wait } from 'testcontainers';
import { type TestProject } from 'vitest/node';

import { MAILPIT_IMAGE, REDIS_IMAGE } from '../support/images.js';

const SMTP_PORT = 1025;
const MAILPIT_API_PORT = 8025;

declare module 'vitest' {
  export interface ProvidedContext {
    readonly redisUrl: string;
    readonly smtpUrl: string;
    /** Mailpit's HTTP API, where tests read what the worker sent. */
    readonly mailpitUrl: string;
  }
}

/** One Redis and one Mailpit for the whole run; each test file uses its own queue prefix. */
export default async function setup(project: TestProject): Promise<() => Promise<void>> {
  const [redis, mailpit] = await Promise.all([
    new RedisContainer(REDIS_IMAGE).start(),
    new GenericContainer(MAILPIT_IMAGE)
      .withExposedPorts(SMTP_PORT, MAILPIT_API_PORT)
      .withWaitStrategy(Wait.forHttp('/readyz', MAILPIT_API_PORT))
      .start(),
  ]);
  const host = mailpit.getHost();

  project.provide('redisUrl', redis.getConnectionUrl());
  project.provide('smtpUrl', `smtp://${host}:${String(mailpit.getMappedPort(SMTP_PORT))}`);
  project.provide(
    'mailpitUrl',
    `http://${host}:${String(mailpit.getMappedPort(MAILPIT_API_PORT))}`,
  );

  return async () => {
    await Promise.all([redis.stop(), mailpit.stop()]);
  };
}

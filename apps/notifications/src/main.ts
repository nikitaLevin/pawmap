import 'reflect-metadata';

import { createWorker } from './worker.js';

// The /health server keeps the process alive until SIGTERM; the BullMQ consumer joins in step 9.
await createWorker();

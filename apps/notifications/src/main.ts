import 'reflect-metadata';

import { loadEnvFile } from './config/load-env-file.js';
import { createWorker } from './worker.js';

loadEnvFile();

// The BullMQ consumer and the /health server keep the process alive until SIGTERM.
await createWorker();

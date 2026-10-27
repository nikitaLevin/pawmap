import 'reflect-metadata';

import { createWorker } from './worker.js';

// The context has nothing to keep the event loop busy until the BullMQ consumer (step 8)
// and the /health server (step 3) are added, so for now the process exits after boot.
await createWorker();

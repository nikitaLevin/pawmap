import { vi } from 'vitest';

import { REFRESH_REUSE_GRACE_MS } from '../../src/modules/auth/refresh-token.service.js';

/**
 * Moves `Date` (only) past the refresh grace window, so a re-presented token counts as reuse.
 * Timers stay real for the database and Redis clients; call `vi.useRealTimers()` afterwards.
 */
export function travelPastRefreshGrace(): void {
  vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + REFRESH_REUSE_GRACE_MS + 1_000 });
}

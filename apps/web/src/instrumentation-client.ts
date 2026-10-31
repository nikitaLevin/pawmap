import { z } from 'zod';

/**
 * Runs before hydration, so before any schema is used in the browser. zod probes whether it may
 * compile validators with `new Function` on first use; the CSP has no 'unsafe-eval', so the
 * probe is always blocked (a console CSP violation) and zod falls back anyway. Opting out up
 * front keeps the console clean without weakening the policy.
 */
z.config({ jitless: true });

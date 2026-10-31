import { type Request } from '@playwright/test';

import { expect, newOwner, registerThroughForm, test } from './fixtures';

const REFRESH_PATH = '/api/v1/auth/refresh';

interface Span {
  readonly start: number;
  end: number;
}

/**
 * F8: every new tab refreshes on load, because the access token lives in memory only. Two tabs
 * of one browser (one cookie jar) loading at the same moment must both stay signed in, and the
 * Web Lock must make the second refresh wait for the first instead of racing it.
 */
test('two tabs refreshing at once both stay signed in, one refresh after the other', async ({
  context,
  page: first,
}) => {
  const owner = newOwner();
  await registerThroughForm(first, owner);
  const second = await context.newPage();
  await second.goto('/home');
  await expect(second.getByRole('heading', { name: `Hi, ${owner.name}` })).toBeVisible();

  const spans = new Map<Request, Span>();
  context.on('request', (request) => {
    if (new URL(request.url()).pathname === REFRESH_PATH) {
      spans.set(request, { start: Date.now(), end: Number.POSITIVE_INFINITY });
    }
  });
  context.on('requestfinished', (request) => {
    const span = spans.get(request);
    if (span !== undefined) {
      span.end = Date.now();
    }
  });

  await Promise.all([first.reload(), second.reload()]);

  for (const tab of [first, second]) {
    await expect(tab.getByRole('heading', { name: `Hi, ${owner.name}` })).toBeVisible();
  }
  const ordered = [...spans.values()].sort((a, b) => a.start - b.start);
  expect(ordered).toHaveLength(2);
  expect(ordered[1]?.start).toBeGreaterThanOrEqual(ordered[0]?.end ?? Number.POSITIVE_INFINITY);

  // The session survived: another simultaneous reload still works for both tabs.
  await Promise.all([first.reload(), second.reload()]);
  for (const tab of [first, second]) {
    await expect(tab.getByRole('heading', { name: `Hi, ${owner.name}` })).toBeVisible();
  }
});

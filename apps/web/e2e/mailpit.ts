import { expect } from '@playwright/test';
import { z } from 'zod';

/** Mailpit's web UI and API from the compose stack (`docker/compose.yml`). */
const MAILPIT_URL = process.env.MAILPIT_URL ?? 'http://localhost:8025';
const WAIT_MS = 20_000;

const searchSchema = z.object({
  messages: z.array(z.object({ ID: z.string(), Subject: z.string() })),
});
const messageSchema = z.object({ Text: z.string() });

export interface Email {
  readonly subject: string;
  readonly text: string;
}

async function search(query: string): Promise<z.infer<typeof searchSchema>['messages']> {
  const response = await fetch(`${MAILPIT_URL}/api/v1/search?query=${encodeURIComponent(query)}`);
  return searchSchema.parse(await response.json()).messages;
}

async function read(id: string): Promise<string> {
  const response = await fetch(`${MAILPIT_URL}/api/v1/message/${id}`);
  // Mail bodies use CRLF line ends.
  return messageSchema.parse(await response.json()).Text.replaceAll('\r', '');
}

/** Every email to `to` whose subject contains `subject`, newest first. */
export async function emailsTo(to: string, subject: string): Promise<readonly Email[]> {
  const messages = await search(`to:"${to}" subject:"${subject}"`);
  return Promise.all(
    messages.map(async (message) => ({ subject: message.Subject, text: await read(message.ID) })),
  );
}

/** Waits until at least `count` such emails arrived (the worker sends asynchronously). */
export async function waitForEmails(
  to: string,
  subject: string,
  count = 1,
): Promise<readonly Email[]> {
  let found: readonly Email[] = [];
  await expect
    .poll(
      async () => {
        found = await emailsTo(to, subject);
        return found.length;
      },
      { timeout: WAIT_MS, message: `${String(count)} "${subject}" email(s) to ${to}` },
    )
    .toBeGreaterThanOrEqual(count);
  return found;
}

/** The link to `path` in an email body, e.g. `/verify-email#token=…`. */
export function linkTo(email: Email, path: string): string {
  const match = new RegExp(`https?://\\S+${path}#token=\\S+`).exec(email.text);
  if (match === null) {
    throw new Error(`No ${path} link in "${email.subject}"`);
  }
  return match[0];
}

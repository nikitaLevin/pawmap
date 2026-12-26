import { type PendingEmail } from '../../../infra/queue/notifications.queue.js';

/** Injection token for {@link EmailSender}; `NotificationsQueue` in the app. */
export const EMAIL_SENDER = Symbol('EMAIL_SENDER');

/** Hands an email to the worker. Resolves false when it could not be queued; never throws. */
export interface EmailSender {
  enqueue(pending: PendingEmail): Promise<boolean>;
}

/** The part of the config the email flows read: links point at the web app only. */
export interface WebOriginConfig {
  readonly WEB_ORIGIN: string;
}

// Test doubles shared by the email flow specs (not loaded by the app).
import { type EntityManager } from 'typeorm';

import { type TransactionRunner } from '../../../infra/db/transaction-runner.js';
import { type PendingEmail } from '../../../infra/queue/notifications.queue.js';
import { type User, type UserCredentials } from '../../users/user.js';
import { type UsersRepository } from '../../users/users.repository.js';
import { type EmailSender } from './email-sender.js';

export const MANAGER = { tag: 'transaction' } as unknown as EntityManager;
export const USER_ID = '0193f1d2-7c4a-7b2e-9a1f-000000000001';
export const WEB_ORIGIN = 'https://pawmap.example';

export function aUser(overrides: Partial<User> = {}): User {
  return {
    id: USER_ID,
    email: 'alex@example.com',
    displayName: 'Alex',
    bio: null,
    interests: [],
    emailVerifiedAt: null,
    role: 'user',
    isDemo: false,
    ...overrides,
  };
}

export const IMMEDIATE_TRANSACTIONS: TransactionRunner = {
  run: (work) => work(MANAGER),
};

/** Records what would be enqueued; `queued` is false to simulate Redis being down. */
export class FakeEmailSender implements EmailSender {
  sent: readonly PendingEmail[] = [];
  queued = true;

  enqueue(pending: PendingEmail): Promise<boolean> {
    this.sent = [...this.sent, pending];
    return Promise.resolve(this.queued);
  }
}

/** Users by id, with the writes the email flows make. */
export class FakeUsersRepository implements UsersRepository {
  constructor(public credentials: readonly UserCredentials[] = []) {}

  create(): Promise<User> {
    return Promise.reject(new Error('not used'));
  }

  findById(id: string): Promise<User | null> {
    return Promise.resolve(this.credentials.find((entry) => entry.user.id === id)?.user ?? null);
  }

  findCredentialsByEmail(email: string): Promise<UserCredentials | null> {
    return Promise.resolve(this.credentials.find((entry) => entry.user.email === email) ?? null);
  }

  updateProfile(): Promise<User | null> {
    return Promise.reject(new Error('not used'));
  }

  findPasswordHash(id: string): Promise<string | null> {
    return Promise.resolve(
      this.credentials.find((entry) => entry.user.id === id)?.passwordHash ?? null,
    );
  }

  markEmailVerified(id: string, at: Date): Promise<void> {
    this.credentials = this.credentials.map((entry) =>
      entry.user.id === id && entry.user.emailVerifiedAt === null
        ? { ...entry, user: { ...entry.user, emailVerifiedAt: at } }
        : entry,
    );
    return Promise.resolve();
  }

  updatePasswordHash(id: string, passwordHash: string): Promise<void> {
    this.credentials = this.credentials.map((entry) =>
      entry.user.id === id ? { ...entry, passwordHash } : entry,
    );
    return Promise.resolve();
  }
}

import { type DataSource, type EntityManager } from 'typeorm';
import { describe, expect, it, vi } from 'vitest';

import { TypeOrmTransactionRunner } from './transaction-runner.js';

describe('TypeOrmTransactionRunner', () => {
  it('runs the work in a DataSource transaction and returns its result', async () => {
    const manager = { tag: 'transaction' } as unknown as EntityManager;
    const dataSource = {
      transaction: vi.fn((work: (m: EntityManager) => Promise<unknown>) => work(manager)),
    };
    const runner = new TypeOrmTransactionRunner(dataSource as unknown as DataSource);

    const result = await runner.run((received) => Promise.resolve(received === manager));

    expect(result).toBe(true);
    expect(dataSource.transaction).toHaveBeenCalledOnce();
  });
});

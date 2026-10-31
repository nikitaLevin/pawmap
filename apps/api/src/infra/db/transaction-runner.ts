import { Injectable } from '@nestjs/common';
import { DataSource, type EntityManager } from 'typeorm';

/** Injection token for {@link TransactionRunner}. */
export const TRANSACTION_RUNNER = Symbol('TRANSACTION_RUNNER');

/**
 * Runs work in one database transaction (PLAN §3.5): `work` receives the transaction's
 * `EntityManager` and passes it to every repository call that must be part of it. The
 * transaction commits when `work` resolves and rolls back when it rejects.
 */
export interface TransactionRunner {
  run<T>(work: (manager: EntityManager) => Promise<T>): Promise<T>;
}

/** Persistence-layer adapter, so services depend on the interface rather than on `DataSource`. */
@Injectable()
export class TypeOrmTransactionRunner implements TransactionRunner {
  constructor(private readonly dataSource: DataSource) {}

  run<T>(work: (manager: EntityManager) => Promise<T>): Promise<T> {
    return this.dataSource.transaction(work);
  }
}

import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';

/** Readiness probe for Postgres. */
@Injectable()
export class DatabaseProbe {
  readonly name = 'postgres';

  constructor(private readonly dataSource: DataSource) {}

  async ping(): Promise<void> {
    await this.dataSource.query('SELECT 1');
  }
}

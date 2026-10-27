import { type MigrationInterface, type QueryRunner } from 'typeorm';

/** 0000 (PLAN §4): PostGIS for the Phase 3 clinic map, citext for case-insensitive emails. */
export class InitExtensions1793059200000 implements MigrationInterface {
  readonly name = 'InitExtensions1793059200000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('CREATE EXTENSION IF NOT EXISTS postgis');
    await queryRunner.query('CREATE EXTENSION IF NOT EXISTS citext');
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP EXTENSION IF EXISTS citext');
    await queryRunner.query('DROP EXTENSION IF EXISTS postgis');
  }
}

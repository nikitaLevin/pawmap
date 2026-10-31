import { type MigrationInterface, type QueryRunner } from 'typeorm';

/**
 * 0002 (step 6, F8): `refresh_tokens.grace_used_at`, so a just-rotated token gets at most one
 * grace-window sibling. Nullable and additive, so the previous release keeps working.
 * Generated from the entities and reviewed by hand.
 */
export class AddRefreshTokenGrace1793449714625 implements MigrationInterface {
  readonly name = 'AddRefreshTokenGrace1793449714625';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
            ALTER TABLE "refresh_tokens"
            ADD "grace_used_at" TIMESTAMP WITH TIME ZONE
        `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
            ALTER TABLE "refresh_tokens" DROP COLUMN "grace_used_at"
        `);
  }
}

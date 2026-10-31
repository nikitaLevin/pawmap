import { type MigrationInterface, type QueryRunner } from 'typeorm';

/**
 * 0003 (step 6, F8 follow-up): `refresh_tokens.parent_id`, so rotating one child of a graced
 * token can revoke the other. Nullable and additive, so the previous release keeps working.
 * Generated from the entities and reviewed by hand.
 */
export class AddRefreshTokenParent1793454637219 implements MigrationInterface {
  readonly name = 'AddRefreshTokenParent1793454637219';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
            ALTER TABLE "refresh_tokens"
            ADD "parent_id" uuid
        `);
    await queryRunner.query(`
            CREATE INDEX "IDX_5a8e126b7a91b145aa651af550" ON "refresh_tokens" ("parent_id")
        `);
    await queryRunner.query(`
            ALTER TABLE "refresh_tokens"
            ADD CONSTRAINT "FK_5a8e126b7a91b145aa651af5507" FOREIGN KEY ("parent_id") REFERENCES "refresh_tokens"("id") ON DELETE
            SET NULL ON UPDATE NO ACTION
        `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
            ALTER TABLE "refresh_tokens" DROP CONSTRAINT "FK_5a8e126b7a91b145aa651af5507"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."IDX_5a8e126b7a91b145aa651af550"
        `);
    await queryRunner.query(`
            ALTER TABLE "refresh_tokens" DROP COLUMN "parent_id"
        `);
  }
}

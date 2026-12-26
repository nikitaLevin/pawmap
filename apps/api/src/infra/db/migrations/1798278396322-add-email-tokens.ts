import { type MigrationInterface, type QueryRunner } from 'typeorm';

/**
 * 0005 (PLAN §4, step 9): `email_tokens`, single-use verification and reset tokens, with the
 * `email_token_purpose` enum. Generated from `EmailTokenEntity` and reviewed by hand.
 *
 * - Only the SHA-256 of a token's secret is stored (`token_hash`, unique). The link carries
 *   `<id>.<secret>`, so a token is found by primary key and its hash compared in constant time.
 * - `user_id … ON DELETE CASCADE`: an account's tokens go with it (GDPR, step 22).
 * - The `(user_id, purpose)` index serves "invalidate the older tokens" and the cascade.
 * - Nothing references `email_tokens`.
 */
export class AddEmailTokens1798278396322 implements MigrationInterface {
  readonly name = 'AddEmailTokens1798278396322';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
            CREATE TYPE "public"."email_token_purpose" AS ENUM('verify_email', 'reset_password')
        `);
    await queryRunner.query(`
            CREATE TABLE "email_tokens" (
                "id" uuid NOT NULL,
                "user_id" uuid NOT NULL,
                "purpose" "public"."email_token_purpose" NOT NULL,
                "token_hash" text NOT NULL,
                "expires_at" TIMESTAMP WITH TIME ZONE NOT NULL,
                "used_at" TIMESTAMP WITH TIME ZONE,
                "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                CONSTRAINT "UQ_8acb431edfc9f9d0e77741468ed" UNIQUE ("token_hash"),
                CONSTRAINT "PK_08abb3fa348e894c274a6730d35" PRIMARY KEY ("id")
            )
        `);
    await queryRunner.query(`
            CREATE INDEX "IDX_521a04356be22826b6d5013cb2" ON "email_tokens" ("user_id", "purpose")
        `);
    await queryRunner.query(`
            ALTER TABLE "email_tokens"
            ADD CONSTRAINT "FK_018295f41628791c301bfe8b625" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION
        `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
            ALTER TABLE "email_tokens" DROP CONSTRAINT "FK_018295f41628791c301bfe8b625"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."IDX_521a04356be22826b6d5013cb2"
        `);
    await queryRunner.query(`
            DROP TABLE "email_tokens"
        `);
    await queryRunner.query(`
            DROP TYPE "public"."email_token_purpose"
        `);
  }
}

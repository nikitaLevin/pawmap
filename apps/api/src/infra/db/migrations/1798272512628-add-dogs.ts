import { type MigrationInterface, type QueryRunner } from 'typeorm';

/**
 * 0004 (PLAN §4, step 8): `dogs`, many per owner, with the `dog_size` and `dog_sociability`
 * enums. Generated from `DogEntity` and reviewed by hand.
 *
 * Deletes, decided explicitly:
 * - `owner_id … ON DELETE CASCADE`: deleting an account hard-deletes its dogs in the same
 *   statement (GDPR, PLAN §4 and step 22), so no dog outlives its owner.
 * - Nothing references `dogs` yet, so deleting a dog removes exactly its row. The photo object
 *   in storage (`photo_key`, step 11) is not a row; step 11 deletes it with the dog.
 * - `ON UPDATE NO ACTION`: user ids never change.
 * The index on `owner_id` serves both the cascade and the DataLoader's `owner_id IN (…)`.
 */
export class AddDogs1798272512628 implements MigrationInterface {
  readonly name = 'AddDogs1798272512628';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
            CREATE TYPE "public"."dog_size" AS ENUM('small', 'medium', 'large', 'giant')
        `);
    await queryRunner.query(`
            CREATE TYPE "public"."dog_sociability" AS ENUM('friendly', 'selective', 'not_friendly')
        `);
    await queryRunner.query(`
            CREATE TABLE "dogs" (
                "id" uuid NOT NULL,
                "owner_id" uuid NOT NULL,
                "name" character varying(40) NOT NULL,
                "breed" character varying(60) NOT NULL,
                "birth_date" date,
                "size" "public"."dog_size" NOT NULL,
                "temperament" text array NOT NULL DEFAULT '{}',
                "sociability" "public"."dog_sociability" NOT NULL,
                "photo_key" text,
                "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                CONSTRAINT "PK_c0911b1d44db6cdd303c6d6afc9" PRIMARY KEY ("id")
            )
        `);
    await queryRunner.query(`
            CREATE INDEX "IDX_466d39d780bc03d47ba6c8916a" ON "dogs" ("owner_id")
        `);
    await queryRunner.query(`
            ALTER TABLE "dogs"
            ADD CONSTRAINT "FK_466d39d780bc03d47ba6c8916a7" FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION
        `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
            ALTER TABLE "dogs" DROP CONSTRAINT "FK_466d39d780bc03d47ba6c8916a7"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."IDX_466d39d780bc03d47ba6c8916a"
        `);
    await queryRunner.query(`
            DROP TABLE "dogs"
        `);
    await queryRunner.query(`
            DROP TYPE "public"."dog_sociability"
        `);
    await queryRunner.query(`
            DROP TYPE "public"."dog_size"
        `);
  }
}

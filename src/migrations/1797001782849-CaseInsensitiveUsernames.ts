import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Makes usernames case-insensitive: existing usernames are trimmed and
 * lowercased, and a check constraint keeps them that way.
 *
 * If two accounts differ only by case ("John" and "john"), the migration
 * stops and lists them: rename or delete one of each pair, then run it again.
 */
export class CaseInsensitiveUsernames1797001782849 implements MigrationInterface {
  name = 'CaseInsensitiveUsernames1797001782849';

  public async up(queryRunner: QueryRunner): Promise<void> {
    const clashes: { normalized: string; usernames: string }[] =
      await queryRunner.query(
        `SELECT LOWER(TRIM("username")) AS normalized,
                STRING_AGG("username", ', ' ORDER BY "username") AS usernames
           FROM "user"
          GROUP BY LOWER(TRIM("username"))
         HAVING COUNT(*) > 1`,
      );
    if (clashes.length > 0) {
      const list = clashes
        .map((c) => `${c.normalized}: ${c.usernames}`)
        .join('; ');
      throw new Error(
        `Cannot make usernames case-insensitive: these accounts differ only by case (soft-deleted ones included). ` +
          `Rename or delete one of each group, then run the migration again. ${list}`,
      );
    }

    await queryRunner.query(
      `UPDATE "user" SET "username" = LOWER(TRIM("username")) WHERE "username" <> LOWER(TRIM("username"))`,
    );
    await queryRunner.query(
      `ALTER TABLE "user" ADD CONSTRAINT "CHK_user_username_lowercase" CHECK ("username" = LOWER("username"))`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    // The original casing is not restored: it is not stored anywhere.
    await queryRunner.query(
      `ALTER TABLE "user" DROP CONSTRAINT "CHK_user_username_lowercase"`,
    );
  }
}

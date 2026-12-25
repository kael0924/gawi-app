import { createDb, runMigrations, sql } from "@gawi/db";

export default async function setup() {
  const db = createDb(process.env.TEST_DATABASE_URL ?? "postgres://localhost:5432/gawi_test");
  await db.execute(
    sql`drop schema if exists public cascade; drop schema if exists drizzle cascade; create schema public;`,
  );
  await runMigrations(db);
  await db.$pool.end();
}

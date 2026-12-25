import { createDb, sql } from "@gawi/db";
// A subpath of its own: it points at the migrations folder, which the web build must not try to bundle.
import { runMigrations } from "@gawi/db/migrate";

export default async function setup() {
  const db = createDb(process.env.TEST_DATABASE_URL ?? "postgres://localhost:5432/gawi_test");
  await db.execute(
    sql`drop schema if exists public cascade; drop schema if exists drizzle cascade; create schema public;`,
  );
  await runMigrations(db);
  await db.$pool.end();
}

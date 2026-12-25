import { fileURLToPath } from "node:url";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import type { Db } from "./index.ts";

export function runMigrations(db: Db) {
  return migrate(db, { migrationsFolder: fileURLToPath(new URL("../migrations", import.meta.url)) });
}

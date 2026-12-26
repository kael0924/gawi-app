import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema/index.ts";

export function createDb(url = process.env.DATABASE_URL) {
  if (!url) throw new Error("DATABASE_URL is not set");
  // pg already treats sslmode=require (Neon's default) as verify-full and warns about it; ask for it by name.
  const pool = new Pool({
    connectionString: url.replace(/([?&])sslmode=(require|prefer|verify-ca)\b/, "$1sslmode=verify-full"),
  });
  return Object.assign(drizzle(pool, { schema, casing: "snake_case" }), { $pool: pool });
}

export type Db = ReturnType<typeof createDb>;
export {
  and,
  asc,
  count,
  desc,
  eq,
  getTableName,
  gt,
  gte,
  ilike,
  inArray,
  isNotNull,
  isNull,
  isTable,
  lt,
  lte,
  ne,
  not,
  or,
  sql,
  sum,
} from "drizzle-orm";
export type { AnyPgColumn, PgTable } from "drizzle-orm/pg-core";
export { schema };

import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema/index.ts";

export function createDb(url = process.env.DATABASE_URL) {
  if (!url) throw new Error("DATABASE_URL is not set");
  const pool = new Pool({ connectionString: url });
  return Object.assign(drizzle(pool, { schema, casing: "snake_case" }), { $pool: pool });
}

export type Db = ReturnType<typeof createDb>;
export {
  and,
  asc,
  count,
  desc,
  eq,
  gt,
  gte,
  ilike,
  inArray,
  isNotNull,
  isNull,
  lt,
  lte,
  ne,
  not,
  or,
  sql,
  sum,
} from "drizzle-orm";
export { runMigrations } from "./migrate.ts";
export { schema };

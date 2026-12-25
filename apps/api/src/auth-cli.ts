// Used only by the Better Auth CLI (pnpm auth:generate) to generate the Drizzle schema. Kept out of auth.ts so
// importing auth.ts never opens a database connection or checks production secrets.
import { createDb } from "@gawi/db";
import { createAuth } from "./auth.ts";

export const auth = createAuth(createDb(process.env.DATABASE_URL ?? "postgres://localhost:5432/gawi_dev"));

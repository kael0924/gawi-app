// Seeds LOCAL demo accounts through Better Auth so password hashes are real. Safe to re-run.
// Refuses to run against anything but a local database, and never changes an existing account.
import { randomBytes } from "node:crypto";
import { createDb, eq, schema } from "@gawi/db";
import { createAuth } from "./auth.ts";
import { seedDemo } from "./seed-demo.ts";

const url = new URL(process.env.DATABASE_URL ?? "");
if (!["localhost", "127.0.0.1", "::1", "[::1]"].includes(url.hostname)) {
  console.error(`Refusing to seed: ${url.hostname} is not a local database.`);
  process.exit(1);
}
// The demo seed drives the app in-process with thousands of writes; per-user rate limits are for real traffic.
// Local databases only (checked above), and only inside this short-lived process.
process.env.NODE_ENV = "test";

const adminPassword = process.env.SEED_ADMIN_PASSWORD || randomBytes(12).toString("base64url");
const accounts = [
  { email: "mika@example.com", name: "Mika Santos", password: "gawi-demo-2026", role: "user", show: false },
  { email: "paolo@example.com", name: "Paolo Santos", password: "gawi-demo-2026", role: "user", show: false },
  { email: "admin@example.com", name: "Gawi Admin", password: adminPassword, role: "admin", show: true },
] as const;

const db = createDb();
const auth = createAuth(db);

for (const a of accounts) {
  const [existing] = await db.select({ id: schema.user.id }).from(schema.user).where(eq(schema.user.email, a.email));
  if (existing) {
    console.info(`kept ${a.email} (unchanged)`);
    continue;
  }
  await auth.api.signUpEmail({ body: { email: a.email, password: a.password, name: a.name } });
  await db.update(schema.user).set({ role: a.role, emailVerified: true }).where(eq(schema.user.email, a.email));
  console.info(`created ${a.email} (${a.role})${a.show ? ` password: ${a.password}` : ""}`);
}
// Demo content for Mika (idempotent; `--reset` rebuilds it). Only the demo accounts' data is touched.
await seedDemo({
  db,
  auth,
  mika: { email: accounts[0].email, password: accounts[0].password },
  paolo: { email: accounts[1].email, password: accounts[1].password },
  reset: process.argv.includes("--reset"),
});
await db.$pool.end();

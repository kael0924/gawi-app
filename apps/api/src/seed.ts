// Seeds local demo accounts through Better Auth so password hashes are real. Safe to re-run.
import { createDb, eq, schema } from "@gawi/db";
import { createAuth } from "./auth.ts";

const accounts = [
  { email: "mika@example.com", name: "Mika Santos", password: "gawi-demo-2026", role: "user" },
  { email: "admin@example.com", name: "Gawi Admin", password: "gawi-admin-2026", role: "admin" },
] as const;

const db = createDb();
const auth = createAuth(db);

for (const a of accounts) {
  const [existing] = await db.select({ id: schema.user.id }).from(schema.user).where(eq(schema.user.email, a.email));
  if (!existing) await auth.api.signUpEmail({ body: { email: a.email, password: a.password, name: a.name } });
  await db.update(schema.user).set({ role: a.role, emailVerified: true }).where(eq(schema.user.email, a.email));
  console.info(`${existing ? "kept" : "created"} ${a.email} (${a.role})`);
}
await db.$pool.end();

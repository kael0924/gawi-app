import { createDb } from "@gawi/db";
import { createApp } from "../src/app.ts";
import { createAuth } from "../src/auth.ts";

export function setupApp() {
  const db = createDb();
  const app = createApp({ db, auth: createAuth(db) });
  return { db, app };
}

const origin = "http://localhost:3000";

export async function signUp(app: ReturnType<typeof setupApp>["app"], email: string, name = "Test User") {
  const res = await app.request("/api/auth/sign-up/email", {
    method: "POST",
    headers: { "content-type": "application/json", origin },
    body: JSON.stringify({ email, password: "correct-horse-1", name }),
  });
  if (res.status !== 200) throw new Error(`sign-up failed ${res.status}: ${await res.text()}`);
  const cookie = res.headers
    .getSetCookie()
    .map((c) => c.split(";")[0])
    .join("; ");
  return { cookie, headers: { cookie, origin } };
}

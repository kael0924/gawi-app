import { createDb } from "@gawi/db";
import { createApp } from "../src/app.ts";
import { createAuth } from "../src/auth.ts";

export function setupApp() {
  const db = createDb();
  const app = createApp({ db, auth: createAuth(db), push: null });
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

type App = ReturnType<typeof setupApp>["app"];
type H = Record<string, string>;
export const req = (app: App, method: string, path: string, headers: H, body?: unknown) =>
  app.request(path, {
    method,
    headers: { ...headers, ...(body === undefined ? {} : { "content-type": "application/json" }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

/** Signs up and returns headers plus the personal workspace id. */
export async function signUpWithWorkspace(app: App, email: string) {
  const u = await signUp(app, email);
  const me = (await (await app.request("/api/me", { headers: u.headers })).json()) as {
    user: { id: string };
    workspaces: { id: string; kind: string }[];
  };
  return { ...u, userId: me.user.id, personalId: me.workspaces.find((w) => w.kind === "personal")!.id };
}

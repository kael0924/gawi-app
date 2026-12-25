import { createDb } from "@gawi/db";
import { serve } from "@hono/node-server";
import { createApp } from "./app.ts";
import { createAuth } from "./auth.ts";
import { webPushSender } from "./modules/reminders/push.ts";
import { runDue } from "./modules/reminders/run.ts";

const db = createDb();
const push = webPushSender();
const app = createApp({ db, auth: createAuth(db), push });
const port = Number(process.env.API_PORT ?? 3001);
// Only the web app (same machine) should reach the API; it's never exposed directly.
const hostname = process.env.API_HOST ?? "127.0.0.1";
const server = serve({ fetch: app.fetch, port, hostname }, () =>
  console.info(`Gawi API on http://${hostname}:${port}`),
);
// Keep idle connections open longer than the web app's proxy does. With Node's 5 s default the proxy now and
// then reuses a connection just as it closes, and the request fails with ECONNRESET (a 500 for the user).
if ("keepAliveTimeout" in server) {
  server.keepAliveTimeout = 65_000;
  server.headersTimeout = 66_000;
}

// Reminders tick once a minute while this process runs. A host without a long-lived process can set
// REMINDERS_TICK=off and call POST /api/internal/reminders/run from a scheduler instead.
if (process.env.REMINDERS_TICK !== "off") {
  if (!push) console.info("Web push is off (no VAPID keys); reminders stay in the app.");
  let running = false;
  setInterval(async () => {
    if (running) return;
    running = true;
    try {
      await runDue(db, new Date(), push);
    } catch (e) {
      console.error("Reminders tick failed", e);
    } finally {
      running = false;
    }
  }, 60_000).unref();
}

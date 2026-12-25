// The API as one fetch handler for Vercel, where the web app mounts it at /api (apps/web/src/app/api).
// Built on the first request, not at import, so `next build` never needs a database or production secrets.
// Reminders don't tick here: a Vercel schedule calls POST /api/internal/reminders/run (see vercel.json).
import { createDb } from "@gawi/db";
import { attachDatabasePool } from "@vercel/functions";
import { createApp } from "./app.ts";
import { createAuth } from "./auth.ts";
import { webPushSender } from "./modules/reminders/push.ts";

let app: ReturnType<typeof createApp> | undefined;

export function handleApiRequest(request: Request): Response | Promise<Response> {
  if (!app) {
    const db = createDb();
    // Lets the pool close idle connections before Vercel suspends the instance, so they don't pile up in Neon.
    attachDatabasePool(db.$pool);
    app = createApp({ db, auth: createAuth(db), push: webPushSender() });
  }
  return app.fetch(request);
}

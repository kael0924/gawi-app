import { createDb } from "@gawi/db";
import { serve } from "@hono/node-server";
import { createApp } from "./app.ts";
import { createAuth } from "./auth.ts";

const db = createDb();
const app = createApp({ db, auth: createAuth(db) });
const port = Number(process.env.API_PORT ?? 3001);
// Only the web app (same machine) should reach the API; it's never exposed directly.
const hostname = process.env.API_HOST ?? "127.0.0.1";
serve({ fetch: app.fetch, port, hostname }, () => console.info(`Gawi API on http://${hostname}:${port}`));

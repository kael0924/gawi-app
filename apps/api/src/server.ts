import { createDb } from "@gawi/db";
import { serve } from "@hono/node-server";
import { createApp } from "./app.ts";
import { createAuth } from "./auth.ts";

const db = createDb();
const app = createApp({ db, auth: createAuth(db) });
const port = Number(process.env.API_PORT ?? 3001);
serve({ fetch: app.fetch, port }, () => console.info(`Gawi API on http://localhost:${port}`));

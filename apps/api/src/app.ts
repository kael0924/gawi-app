import type { Db } from "@gawi/db";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { secureHeaders } from "hono/secure-headers";
import type { Auth } from "./auth.ts";
import { sessionMiddleware } from "./middleware/auth.ts";
import { taskListRoutes, taskRoutes } from "./modules/tasks/routes.ts";
import { trackerRoutes } from "./modules/trackers/routes.ts";
import { meRoutes } from "./routes/me.ts";
import { progressRoutes } from "./routes/progress.ts";
import { workspaceRoutes } from "./routes/workspace.ts";
import type { AppEnv } from "./types.ts";

export function createApp(deps: { db: Db; auth: Auth }) {
  const app = new Hono<AppEnv>()
    .use(secureHeaders())
    .use(async (c, next) => {
      c.set("db", deps.db);
      c.set("auth", deps.auth);
      await next();
    })
    // The web app proxies /api/* here, so requests are same-origin and need no CORS.
    .on(["GET", "POST"], "/api/auth/*", (c) => deps.auth.handler(c.req.raw))
    .get("/api/health", (c) => c.json({ ok: true }))
    .use("/api/*", sessionMiddleware)
    .route("/api/me", meRoutes)
    .route("/api/progress", progressRoutes)
    .route("/api/w/:workspaceId", workspaceRoutes)
    .route("/api/w/:workspaceId/trackers", trackerRoutes)
    .route("/api/w/:workspaceId/task-lists", taskListRoutes)
    .route("/api/w/:workspaceId/tasks", taskRoutes);

  app.onError((err, c) => {
    if (err instanceof HTTPException) return c.json({ error: err.message }, err.status);
    console.error(err);
    return c.json({ error: "Something went wrong" }, 500);
  });
  return app;
}

export type AppType = ReturnType<typeof createApp>;

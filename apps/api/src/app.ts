import type { Db } from "@gawi/db";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { secureHeaders } from "hono/secure-headers";
import { type Auth, CLIENT_IP_HEADER } from "./auth.ts";
import { sessionMiddleware } from "./middleware/auth.ts";
import {
  clientIp,
  limitBody,
  logError,
  readLimit,
  requireJsonSignIn,
  sameOrigin,
  signInBodyLimit,
  signInPerAccount,
  signInPerAccountAndIp,
  signInPerIp,
  writeLimit,
} from "./middleware/security.ts";
import { calendarRoutes } from "./modules/calendar/routes.ts";
import { diaryRoutes } from "./modules/diary/routes.ts";
import { foodRoutes } from "./modules/food/routes.ts";
import { goalRoutes } from "./modules/goals/routes.ts";
import { moneyRoutes } from "./modules/money/routes.ts";
import { noteRoutes, noteTagRoutes } from "./modules/notes/routes.ts";
import { reviewRoutes } from "./modules/review/routes.ts";
import { taskListRoutes, taskRoutes } from "./modules/tasks/routes.ts";
import { todayRoutes } from "./modules/today/routes.ts";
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
    .use("/api/*", limitBody)
    .use("/api/auth/sign-in/email", signInBodyLimit)
    .use("/api/auth/sign-in/email", requireJsonSignIn)
    .use("/api/auth/sign-in/email", signInPerIp)
    .use("/api/auth/sign-in/email", signInPerAccountAndIp)
    .use("/api/auth/sign-in/email", signInPerAccount)
    // The web app proxies /api/* here, so requests are same-origin and need no CORS.
    // Better Auth reads the client IP (for its rate limits) only from a header this server sets.
    .on(["GET", "POST"], "/api/auth/*", (c) => {
      const headers = new Headers(c.req.raw.headers);
      headers.set(CLIENT_IP_HEADER, clientIp(c));
      return deps.auth.handler(new Request(c.req.raw, { headers }));
    })
    .get("/api/health", (c) => c.json({ ok: true }))
    .use("/api/*", sameOrigin([process.env.BETTER_AUTH_URL ?? "http://localhost:3000"]))
    .use("/api/*", sessionMiddleware)
    .use("/api/*", readLimit)
    .use("/api/*", writeLimit)
    .route("/api/me", meRoutes)
    .route("/api/progress", progressRoutes)
    .route("/api/w/:workspaceId", workspaceRoutes)
    .route("/api/w/:workspaceId/trackers", trackerRoutes)
    .route("/api/w/:workspaceId/task-lists", taskListRoutes)
    .route("/api/w/:workspaceId/tasks", taskRoutes)
    .route("/api/w/:workspaceId/notes", noteRoutes)
    .route("/api/w/:workspaceId/note-tags", noteTagRoutes)
    .route("/api/w/:workspaceId/diary", diaryRoutes)
    .route("/api/w/:workspaceId/money", moneyRoutes)
    .route("/api/w/:workspaceId/food", foodRoutes)
    .route("/api/w/:workspaceId/goals", goalRoutes)
    .route("/api/w/:workspaceId/calendar", calendarRoutes)
    .route("/api/w/:workspaceId/today", todayRoutes)
    .route("/api/w/:workspaceId/review", reviewRoutes);

  app.onError((err, c) => {
    if (err instanceof HTTPException) return c.json({ error: err.message }, err.status);
    logError(err);
    return c.json({ error: "Something went wrong" }, 500);
  });
  return app;
}

export type AppType = ReturnType<typeof createApp>;

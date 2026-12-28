import { timingSafeEqual } from "node:crypto";
import type { Db } from "@gawi/db";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { secureHeaders } from "hono/secure-headers";
import { type Auth, CLIENT_IP_HEADER } from "./auth.ts";
import { sessionMiddleware } from "./middleware/auth.ts";
import {
  clientIp,
  inviteLimit,
  limitBody,
  logError,
  otpOwnEmail,
  otpSendPerAccount,
  otpVerifyPerAccount,
  passwordEndpointLimit,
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
import { avatarRoutes, fileRoutes, serveRoutes } from "./modules/files/routes.ts";
import { foodRoutes } from "./modules/food/routes.ts";
import { goalRoutes } from "./modules/goals/routes.ts";
import { moneyRoutes } from "./modules/money/routes.ts";
import { noteVaultRoutes } from "./modules/note-vault/routes.ts";
import { noteRoutes, noteTagRoutes } from "./modules/notes/routes.ts";
import { type Sender, webPushSender } from "./modules/reminders/push.ts";
import { notificationRoutes, reminderRoutes } from "./modules/reminders/routes.ts";
import { runDue } from "./modules/reminders/run.ts";
import { reviewRoutes } from "./modules/review/routes.ts";
import { searchRoutes } from "./modules/search/routes.ts";
import { taskListRoutes, taskRoutes } from "./modules/tasks/routes.ts";
import { todayRoutes } from "./modules/today/routes.ts";
import { trackerRoutes } from "./modules/trackers/routes.ts";
import { adminRoutes } from "./routes/admin.ts";
import { aiRoutes } from "./routes/ai.ts";
import { meRoutes } from "./routes/me.ts";
import { progressRoutes } from "./routes/progress.ts";
import { workspaceRoutes } from "./routes/workspace.ts";
import type { AppEnv } from "./types.ts";

export function createApp(deps: { db: Db; auth: Auth; push?: Sender | null }) {
  const push = deps.push === undefined ? webPushSender() : deps.push;
  const pwLimit = passwordEndpointLimit(deps.auth);
  const invLimit = inviteLimit(deps.auth);
  const app = new Hono<AppEnv>()
    .use(secureHeaders())
    .use(async (c, next) => {
      c.set("db", deps.db);
      c.set("auth", deps.auth);
      c.set("push", push);
      await next();
    })
    .use("/api/*", limitBody)
    .use("/api/auth/sign-in/email", signInBodyLimit)
    .use("/api/auth/sign-in/email", requireJsonSignIn)
    .use("/api/auth/sign-in/email", signInPerIp)
    .use("/api/auth/sign-in/email", signInPerAccountAndIp)
    .use("/api/auth/sign-in/email", signInPerAccount)
    .use("/api/auth/email-otp/verify-email", otpOwnEmail)
    .use("/api/auth/email-otp/verify-email", otpVerifyPerAccount)
    .use("/api/auth/email-otp/send-verification-otp", otpOwnEmail)
    .use("/api/auth/email-otp/send-verification-otp", otpSendPerAccount)
    .use("/api/auth/organization/invite-member", invLimit)
    .use("/api/auth/change-password", pwLimit)
    .use("/api/auth/two-factor/enable", pwLimit)
    .use("/api/auth/two-factor/disable", pwLimit)
    .use("/api/auth/two-factor/generate-backup-codes", pwLimit)
    .use("/api/auth/two-factor/get-totp-uri", pwLimit)
    // The web app proxies /api/* here, so requests are same-origin and need no CORS.
    // Better Auth reads the client IP (for its rate limits) only from a header this server sets.
    .on(["GET", "POST"], "/api/auth/*", (c) => {
      const headers = new Headers(c.req.raw.headers);
      headers.set(CLIENT_IP_HEADER, clientIp(c));
      return deps.auth.handler(new Request(c.req.raw, { headers }));
    })
    .get("/api/health", (c) => c.json({ ok: true }))
    // For a hosted scheduler (e.g. a cron job). Off unless CRON_SECRET is set; it bypasses sessions.
    .post("/api/internal/reminders/run", async (c) => {
      const secret = process.env.CRON_SECRET;
      if (!secret || !bearerMatches(c.req.header("authorization"), secret)) return c.json({ error: "Not found" }, 404);
      return c.json(await runDue(deps.db, new Date(), push));
    })
    .use("/api/*", sameOrigin([process.env.BETTER_AUTH_URL ?? "http://localhost:3000"]))
    .use("/api/*", sessionMiddleware)
    .use("/api/*", readLimit)
    .use("/api/*", writeLimit)
    .route("/api/admin", adminRoutes)
    .route("/api/me/avatar", avatarRoutes)
    .route("/api/me/note-vault", noteVaultRoutes)
    .route("/api/me", meRoutes)
    .route("/api/ai", aiRoutes)
    .route("/api/files", serveRoutes)
    .route("/api/progress", progressRoutes)
    .route("/api/notifications", notificationRoutes)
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
    .route("/api/w/:workspaceId/review", reviewRoutes)
    .route("/api/w/:workspaceId/reminders", reminderRoutes)
    .route("/api/w/:workspaceId/files", fileRoutes)
    .route("/api/w/:workspaceId/search", searchRoutes);

  app.onError((err, c) => {
    // An exception that brings its own response (a 409 with extra fields) is sent as built.
    if (err instanceof HTTPException) return err.res ? err.getResponse() : c.json({ error: err.message }, err.status);
    logError(err);
    return c.json({ error: "Something went wrong" }, 500);
  });
  return app;
}

export type AppType = ReturnType<typeof createApp>;

function bearerMatches(header: string | undefined, secret: string) {
  const got = Buffer.from(header ?? "");
  const want = Buffer.from(`Bearer ${secret}`);
  return got.length === want.length && timingSafeEqual(got, want);
}

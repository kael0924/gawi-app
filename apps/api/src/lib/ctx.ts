import type { Context } from "hono";
import { HTTPException } from "hono/http-exception";
import type { AppEnv } from "../types.ts";
import { safeTimeZone, todayIn } from "./dates.ts";

/** Per-request context for services: workspace + user + the user's own "today". */
export function ctxOf(c: Context<AppEnv>) {
  const user = c.var.user!;
  const tz = safeTimeZone((user as { timezone?: string | null }).timezone);
  return { db: c.var.db, workspaceId: c.var.workspace.id, userId: user.id, tz, today: todayIn(tz) };
}

export const notFound = (what = "Not found") => new HTTPException(404, { message: what });

export type Ctx = ReturnType<typeof ctxOf>;

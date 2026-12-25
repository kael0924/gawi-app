import { Hono } from "hono";
import { ctxOf } from "../../lib/ctx.ts";
import { requireWorkspace } from "../../middleware/auth.ts";
import type { AppEnv } from "../../types.ts";
import { todayView } from "./service.ts";

export const todayRoutes = new Hono<AppEnv>().get("/", requireWorkspace(), async (c) => {
  const w = c.var.workspace;
  // Health, food and diary only in the owner's personal workspace (same rule as personalOnly routes).
  const personal = w.kind === "personal" && w.role.trim() === "owner";
  return c.json(await todayView(ctxOf(c), personal));
});

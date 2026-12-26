import { Hono } from "hono";
import { z } from "zod";
import { ctxOf } from "../../lib/ctx.ts";
import { v } from "../../lib/validate.ts";
import { requireWorkspace } from "../../middleware/auth.ts";
import type { AppEnv } from "../../types.ts";
import * as svc from "./service.ts";

const searchQuery = z.object({ q: z.string().trim().min(1).max(100) });

export const searchRoutes = new Hono<AppEnv>().get("/", requireWorkspace(), v("query", searchQuery), async (c) => {
  const w = c.var.workspace;
  // Same rule as the diary and tracker routes: only the owner of a personal workspace sees those results.
  const personal = w.kind === "personal" && w.role.trim() === "owner";
  return c.json(await svc.search(ctxOf(c), c.req.valid("query").q, { personal }));
});

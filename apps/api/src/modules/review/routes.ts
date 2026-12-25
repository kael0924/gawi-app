import { compareQuery, reviewQuery } from "@gawi/validation";
import { Hono } from "hono";
import { ctxOf } from "../../lib/ctx.ts";
import { v } from "../../lib/validate.ts";
import { requireWorkspace } from "../../middleware/auth.ts";
import type { AppEnv } from "../../types.ts";
import { compare, review } from "./service.ts";

const isPersonal = (w: { kind: string; role: string }) => w.kind === "personal" && w.role.trim() === "owner";

export const reviewRoutes = new Hono<AppEnv>()
  .get("/", requireWorkspace(), v("query", reviewQuery), async (c) => {
    const q = c.req.valid("query");
    return c.json(await review(ctxOf(c), isPersonal(c.var.workspace), q.from, q.to));
  })
  .get("/compare", requireWorkspace(), v("query", compareQuery), async (c) => {
    const q = c.req.valid("query");
    return c.json(await compare(ctxOf(c), isPersonal(c.var.workspace), q.a, q.b));
  });

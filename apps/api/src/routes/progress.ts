import { Hono } from "hono";
import { z } from "zod";
import { safeTimeZone, todayIn } from "../lib/dates.ts";
import { v } from "../lib/validate.ts";
import { getProgress } from "../lib/xp.ts";
import { requireUser } from "../middleware/auth.ts";
import { progressPage } from "../modules/progress/service.ts";
import type { AppEnv } from "../types.ts";

const todayOf = (user: { timezone?: string | null }) => todayIn(safeTimeZone(user.timezone));

/** XP, level, streak and badges belong to the user, not a workspace. */
export const progressRoutes = new Hono<AppEnv>()
  .use(requireUser)
  .get("/", async (c) => {
    const today = todayOf(c.var.user as { timezone?: string | null });
    return c.json({ today, ...(await getProgress(c.var.db, c.var.user!.id, today)) });
  })
  .get("/page", v("query", z.object({ year: z.coerce.number().int().min(2000).max(2200).optional() })), async (c) => {
    const today = todayOf(c.var.user as { timezone?: string | null });
    return c.json(await progressPage(c.var.db, c.var.user!.id, today, c.req.valid("query").year));
  });

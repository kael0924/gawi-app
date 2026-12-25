import { Hono } from "hono";
import { safeTimeZone, todayIn } from "../lib/dates.ts";
import { getProgress } from "../lib/xp.ts";
import { requireUser } from "../middleware/auth.ts";
import type { AppEnv } from "../types.ts";

/** XP, level and streak belong to the user, not a workspace. */
export const progressRoutes = new Hono<AppEnv>().use(requireUser).get("/", async (c) => {
  const user = c.var.user!;
  const today = todayIn(safeTimeZone((user as { timezone?: string | null }).timezone));
  return c.json({ today, ...(await getProgress(c.var.db, user.id, today)) });
});

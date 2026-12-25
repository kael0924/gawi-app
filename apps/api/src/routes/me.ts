import type { Db } from "@gawi/db";
import { eq, schema } from "@gawi/db";
import { preferencesInput, profileInput } from "@gawi/validation";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { isTimeZone, safeTimeZone, timeZones } from "../lib/dates.ts";
import { v } from "../lib/validate.ts";
import { listWorkspaces } from "../lib/workspaces.ts";
import { requireUser } from "../middleware/auth.ts";
import type { AppEnv } from "../types.ts";

const P = schema.userPreferences;
const DEFAULTS = { theme: "system" as "light" | "dark" | "system", showXp: true, celebrations: true };

async function preferences(db: Db, userId: string) {
  const [p] = await db.select().from(P).where(eq(P.userId, userId));
  return p
    ? { theme: p.theme as typeof DEFAULTS.theme, showXp: p.showXp, celebrations: p.celebrations }
    : { ...DEFAULTS };
}

export const meRoutes = new Hono<AppEnv>()
  .use(requireUser)
  .get("/", async (c) => {
    const user = c.var.user!;
    const [workspaces, prefs] = await Promise.all([listWorkspaces(c.var.db, user.id), preferences(c.var.db, user.id)]);
    return c.json({
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role ?? "user",
        timezone: safeTimeZone(user.timezone),
        createdAt: user.createdAt,
      },
      preferences: prefs,
      workspaces,
    });
  })
  /** Name and timezone. Validated here (Better Auth's update-user is limited in its hook as well). */
  .patch("/", v("json", profileInput), async (c) => {
    const input = c.req.valid("json");
    if (input.timezone !== undefined && !isTimeZone(input.timezone))
      throw new HTTPException(400, { message: "Pick a timezone from the list" });
    const [u] = await c.var.db
      .update(schema.user)
      .set({ ...input, updatedAt: new Date() })
      .where(eq(schema.user.id, c.var.user!.id))
      .returning({ name: schema.user.name, timezone: schema.user.timezone });
    return c.json(u!);
  })
  .patch("/preferences", v("json", preferencesInput), async (c) => {
    const input = c.req.valid("json");
    const userId = c.var.user!.id;
    await c.var.db
      .insert(P)
      .values({ userId, ...DEFAULTS, ...input })
      .onConflictDoUpdate({ target: P.userId, set: input });
    return c.json(await preferences(c.var.db, userId));
  })
  .get("/timezones", (c) => c.json(timeZones()));

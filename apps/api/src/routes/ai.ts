import { eq, schema } from "@gawi/db";
import { AI_DEFAULT_DAILY_PER_USER, aiQuickLogInput } from "@gawi/validation";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { safeTimeZone, todayIn } from "../lib/dates.ts";
import { askGemini, GeminiError, geminiKey } from "../lib/gemini.ts";
import { dailyCounter } from "../lib/rate-store.ts";
import { v } from "../lib/validate.ts";
import { requireUser } from "../middleware/auth.ts";
import { aiBurstLimit } from "../middleware/security.ts";
import type { AppEnv } from "../types.ts";

/** Whole numbers from env, with a floor of 0 (0 turns the helper off for everyone). */
const envInt = (name: string, fallback: number) => {
  const n = Number(process.env[name]);
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : fallback;
};
export const perUserLimit = () => envInt("AI_DAILY_PER_USER", AI_DEFAULT_DAILY_PER_USER);
/** Everyone together, kept under the Google project's own daily limit (which resets at midnight Pacific). */
export const totalLimit = () => envInt("AI_DAILY_TOTAL", 400);

const perUser = dailyCounter("ai-day");
const total = dailyCounter("ai-total");
const pacificDay = () => todayIn("America/Los_Angeles");

async function aiAssistOf(c: { var: AppEnv["Variables"] }) {
  const P = schema.userPreferences;
  const [p] = await c.var.db.select({ on: P.aiAssist }).from(P).where(eq(P.userId, c.var.user!.id));
  return p?.on ?? false;
}

export const aiRoutes = new Hono<AppEnv>()
  .use(requireUser)
  /** Whether the helper can be used, and how many lookups are left today (the person's own day). */
  .get("/quick-log", async (c) => {
    const user = c.var.user!;
    const limit = perUserLimit();
    const used = Math.min(await perUser.peek(`${user.id}:${todayIn(safeTimeZone(user.timezone))}`), limit);
    return c.json({
      available: Boolean(geminiKey()) && limit > 0,
      on: await aiAssistOf(c),
      used,
      limit,
      left: limit - used,
    });
  })
  .post("/quick-log", aiBurstLimit, v("json", aiQuickLogInput), async (c) => {
    const user = c.var.user!;
    if (!geminiKey() || perUserLimit() === 0)
      throw new HTTPException(503, { message: "The Quick log helper isn't set up on this server yet" });
    if (!(await aiAssistOf(c)))
      throw new HTTPException(403, { message: "Turn on the Quick log helper in Settings first" });

    const limit = perUserLimit();
    const mine = `${user.id}:${todayIn(safeTimeZone(user.timezone))}`;
    const all = `all:${pacificDay()}`;
    const used = await perUser.hit(mine);
    if (used > limit) {
      await perUser.undo(mine);
      throw new HTTPException(429, {
        message: `You've used today's ${limit} helper lookups. They come back at midnight; short lines still work without it.`,
      });
    }
    if ((await total.hit(all)) > totalLimit()) {
      await Promise.all([perUser.undo(mine), total.undo(all)]);
      throw new HTTPException(429, {
        message: "Gawi's shared helper allowance is used up for today. Short lines still work without it.",
      });
    }
    try {
      const result = await askGemini(c.req.valid("json"));
      return c.json({ result, used, limit, left: limit - used });
    } catch (e) {
      // A failed lookup doesn't count against anyone.
      await Promise.all([perUser.undo(mine), total.undo(all)]);
      if (e instanceof GeminiError) throw new HTTPException(e.reason === "busy" ? 429 : 503, { message: e.message });
      throw e;
    }
  });

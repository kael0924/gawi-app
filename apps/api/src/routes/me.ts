import type { Db } from "@gawi/db";
import { eq, schema } from "@gawi/db";
import { deleteAccountInput, type HideableModule, preferencesInput, profileInput } from "@gawi/validation";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { accountDeletedMail } from "../emails/mails.tsx";
import { isTimeZone, safeTimeZone, timeZones } from "../lib/dates.ts";
import { sendMailInBackground } from "../lib/mailer.ts";
import { v } from "../lib/validate.ts";
import { listWorkspaces } from "../lib/workspaces.ts";
import { requireUser } from "../middleware/auth.ts";
import { exportLimit, passwordCheckLimit } from "../middleware/security.ts";
import { deleteAccount, exportData } from "../modules/account/service.ts";
import type { AppEnv } from "../types.ts";

const P = schema.userPreferences;
const DEFAULTS = {
  theme: "system" as "light" | "dark" | "system",
  showXp: true,
  celebrations: true,
  notesAutoLock: "5m" as "1m" | "5m" | "15m" | "blur",
  diaryLock: false,
};

async function preferences(db: Db, userId: string) {
  const [p] = await db.select().from(P).where(eq(P.userId, userId));
  return {
    theme: (p?.theme ?? DEFAULTS.theme) as typeof DEFAULTS.theme,
    showXp: p?.showXp ?? DEFAULTS.showXp,
    celebrations: p?.celebrations ?? DEFAULTS.celebrations,
    /** When locked notes close themselves again. */
    notesAutoLock: (p?.notesAutoLock ?? DEFAULTS.notesAutoLock) as typeof DEFAULTS.notesAutoLock,
    diaryLock: p?.diaryLock ?? DEFAULTS.diaryLock,
    hiddenModules: (p?.hiddenModules ?? []) as HideableModule[],
    /** True while this person has their own Gemini key connected (they accepted Google's terms to do so). */
    aiAssist: p?.aiAssist ?? false,
    /** No row yet means a brand-new account: onboarding comes first. */
    onboarded: Boolean(p?.onboardedAt),
  };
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
        image: user.image ?? null,
        role: user.role ?? "user",
        timezone: safeTimeZone(user.timezone),
        createdAt: user.createdAt,
        twoFactorEnabled: Boolean(user.twoFactorEnabled),
        emailVerified: user.emailVerified,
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
    const { onboarded, hiddenModules, ...rest } = c.req.valid("json");
    const userId = c.var.user!.id;
    const set = {
      ...rest,
      ...(hiddenModules ? { hiddenModules: [...new Set(hiddenModules)] } : {}),
      ...(onboarded ? { onboardedAt: new Date() } : {}),
    };
    await c.var.db
      .insert(P)
      .values({ userId, ...DEFAULTS, ...set })
      .onConflictDoUpdate({ target: P.userId, set });
    return c.json(await preferences(c.var.db, userId));
  })
  .get("/timezones", (c) => c.json(timeZones()))
  .get("/export", exportLimit, async (c) => {
    const data = await exportData(c.var.db, c.var.user!.id);
    const day = new Date().toISOString().slice(0, 10);
    c.header("content-disposition", `attachment; filename="gawi-export-${day}.json"`);
    c.header("cache-control", "no-store");
    return c.body(JSON.stringify(data, null, 2), 200, { "content-type": "application/json; charset=utf-8" });
  })
  .post("/delete", passwordCheckLimit, v("json", deleteAccountInput), async (c) => {
    try {
      await c.var.auth.api.verifyPassword({
        body: { password: c.req.valid("json").password },
        headers: c.req.raw.headers,
      });
    } catch {
      throw new HTTPException(400, { message: "That password isn't right." });
    }
    const { id, email } = c.var.user!;
    await deleteAccount(c.var.db, id);
    // After the delete, so a failed delete never says goodbye. The address came from the session, not the form.
    sendMailInBackground(accountDeletedMail(email));
    return c.json({ ok: true });
  });

import { eq, schema } from "@gawi/db";
import { aiKeyInput, aiQuickLogInput } from "@gawi/validation";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { askGemini, checkGeminiKey, GeminiError } from "../lib/gemini.ts";
import { boxReady, open, seal } from "../lib/secret-box.ts";
import { v } from "../lib/validate.ts";
import { requireUser } from "../middleware/auth.ts";
import { aiBurstLimit, aiKeyLimit } from "../middleware/security.ts";
import type { AppEnv } from "../types.ts";

/**
 * Quick log helper with the person's own Gemini key. The key is checked with Google, stored encrypted
 * (lib/secret-box), used only on the server for that person's own requests, and never sent back: the app only
 * ever sees its last four characters.
 */
const K = schema.userAiKeys;
const P = schema.userPreferences;
type Vars = { var: AppEnv["Variables"] };

async function keyRow(c: Vars) {
  const [row] = await c.var.db.select().from(K).where(eq(K.userId, c.var.user!.id));
  return row ?? null;
}

/** "AIza••••••••a1B2": enough for the person to recognise their key, never enough to use it. */
function masked(row: typeof K.$inferSelect): string {
  const key = open(row.secret, row.userId);
  return `${key ? key.slice(0, 4) : ""}${"•".repeat(8)}${row.last4}`;
}

const view = (row: typeof K.$inferSelect | null) => ({
  available: boxReady(),
  connected: Boolean(row),
  status: (row?.status ?? null) as "ok" | "invalid" | null,
  last4: row?.last4 ?? null,
  masked: row ? masked(row) : null,
  verifiedAt: row?.verifiedAt ?? null,
});

async function setConsent(c: Vars, on: boolean) {
  const userId = c.var.user!.id;
  const set = on ? { aiAssist: true, aiAssistOn: new Date() } : { aiAssist: false };
  await c.var.db
    .insert(P)
    .values({ userId, ...set })
    .onConflictDoUpdate({ target: P.userId, set });
}

export const aiRoutes = new Hono<AppEnv>()
  .use(requireUser)
  /** Whether a key is connected and still accepted. Never the key itself. */
  .get("/quick-log", async (c) => c.json(view(await keyRow(c))))
  /** Connect or replace a key: Google checks it first, then it's stored encrypted. */
  .put("/key", aiKeyLimit, v("json", aiKeyInput), async (c) => {
    if (!boxReady()) throw new HTTPException(503, { message: "Connecting keys isn't set up on this server yet" });
    const { key } = c.req.valid("json");
    const check = await checkGeminiKey(key);
    if (check === "invalid")
      throw new HTTPException(400, {
        message: "Google didn't accept that key. Copy the whole key again from AI Studio",
      });
    if (check === "new")
      throw new HTTPException(400, {
        message: "Google hasn't switched that key on yet. New keys take about a minute; try again shortly",
      });
    if (check === "type")
      throw new HTTPException(400, {
        message:
          "Google refused this kind of key for Gemini. In AI Studio, create a new key in a new project and try that one",
      });
    if (check !== "ok") throw new HTTPException(503, { message: "Couldn't check the key with Google. Try again" });
    const userId = c.var.user!.id;
    const values = { secret: seal(key, userId), last4: key.slice(-4), status: "ok", verifiedAt: new Date() };
    await c.var.db
      .insert(K)
      .values({ userId, ...values })
      .onConflictDoUpdate({ target: K.userId, set: values });
    await setConsent(c, true);
    return c.json(view(await keyRow(c)));
  })
  /** Disconnect: the stored key is deleted at once. */
  .delete("/key", async (c) => {
    await c.var.db.delete(K).where(eq(K.userId, c.var.user!.id));
    await setConsent(c, false);
    return c.json(view(null));
  })
  .post("/quick-log", aiBurstLimit, v("json", aiQuickLogInput), async (c) => {
    const row = await keyRow(c);
    if (!row) throw new HTTPException(403, { message: "Connect your Gemini key in Settings → Quick log first" });
    if (row.status !== "ok")
      throw new HTTPException(403, { message: "Google no longer accepts your Gemini key. Add a new one in Settings" });
    const key = open(row.secret, row.userId);
    if (!key) {
      // The server secret changed or the row was altered: the stored key can't be used again.
      await c.var.db.update(K).set({ status: "invalid" }).where(eq(K.userId, row.userId));
      throw new HTTPException(403, { message: "Your Gemini key needs to be added again in Settings" });
    }
    try {
      return c.json({ result: await askGemini(key, c.req.valid("json")) });
    } catch (e) {
      if (!(e instanceof GeminiError)) throw e;
      if (e.reason === "key") await c.var.db.update(K).set({ status: "invalid" }).where(eq(K.userId, row.userId));
      throw new HTTPException(e.reason === "busy" ? 429 : e.reason === "key" ? 403 : 503, { message: e.message });
    }
  });

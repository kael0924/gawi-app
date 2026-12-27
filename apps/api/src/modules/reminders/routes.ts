import {
  notificationSettingsInput,
  pushSubscriptionInput,
  pushUnsubscribeInput,
  reminderInput,
  reminderListQuery,
} from "@gawi/validation";
import { Hono } from "hono";
import { z } from "zod";
import { ctxOf } from "../../lib/ctx.ts";
import { v } from "../../lib/validate.ts";
import { requireUser, requireWorkspace } from "../../middleware/auth.ts";
import type { AppEnv } from "../../types.ts";
import { desktopCheck, desktopUpcoming } from "./desktop.ts";
import { vapidPublicKey } from "./push.ts";
import {
  createReminder,
  deleteReminder,
  getSettings,
  inbox,
  listReminders,
  listSubscriptions,
  markRead,
  saveSettings,
  sendTest,
  subscribe,
  unsubscribe,
} from "./service.ts";

const idParam = z.object({ id: z.uuid() });

/** Reminders on a task or tracker. Anyone who can see the item may remind themselves about it. */
export const reminderRoutes = new Hono<AppEnv>()
  .get("/", requireWorkspace(), v("query", reminderListQuery), async (c) => {
    const q = c.req.valid("query");
    return c.json(await listReminders(ctxOf(c), q.kind, q.targetId));
  })
  .post("/", requireWorkspace(), v("json", reminderInput), async (c) => {
    const w = c.var.workspace;
    const personal = w.kind === "personal" && w.role.trim() === "owner";
    return c.json(await createReminder(ctxOf(c), personal, c.req.valid("json")), 201);
  })
  .delete("/:id", requireWorkspace(), v("param", idParam), async (c) => {
    const ok = await deleteReminder(ctxOf(c), c.req.valid("param").id);
    return ok ? c.body(null, 204) : c.json({ error: "Reminder not found" }, 404);
  });

/** The bell, settings and browsers belong to the person, across workspaces. */
export const notificationRoutes = new Hono<AppEnv>()
  .use(requireUser)
  .get("/", async (c) => c.json(await inbox(c.var.db, c.var.user!.id)))
  // The Mac app: what's coming up, and a last check just before it shows one.
  .get("/desktop", async (c) => c.json(await desktopUpcoming(c.var.db, c.var.user!.id)))
  .get("/desktop/check", v("query", z.object({ key: z.string().min(1).max(300) })), async (c) =>
    c.json(await desktopCheck(c.var.db, c.var.user!.id, c.req.valid("query").key)),
  )
  .post("/read", v("json", z.object({ ids: z.array(z.uuid()).max(100).optional() })), async (c) => {
    await markRead(c.var.db, c.var.user!.id, c.req.valid("json").ids);
    return c.body(null, 204);
  })
  .get("/settings", async (c) => c.json(await getSettings(c.var.db, c.var.user!.id)))
  .put("/settings", v("json", notificationSettingsInput), async (c) =>
    c.json(await saveSettings(c.var.db, c.var.user!.id, c.req.valid("json"))),
  )
  .get("/push", async (c) =>
    c.json({ publicKey: vapidPublicKey(), browsers: await listSubscriptions(c.var.db, c.var.user!.id) }),
  )
  .post("/push/subscribe", v("json", pushSubscriptionInput), async (c) =>
    c.json(await subscribe(c.var.db, c.var.user!.id, c.var.session!.id, c.req.valid("json")), 201),
  )
  .post("/push/unsubscribe", v("json", pushUnsubscribeInput), async (c) => {
    await unsubscribe(c.var.db, c.var.user!.id, c.req.valid("json").endpoint);
    return c.body(null, 204);
  })
  .post("/push/test", async (c) => c.json(await sendTest(c.var.db, c.var.user!.id, c.var.push)));

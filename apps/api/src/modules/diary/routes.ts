import {
  diaryDateParam,
  diaryEntryInput,
  diaryMonthQuery,
  diaryOnThisDayQuery,
  diarySearchQuery,
} from "@gawi/validation";
import { Hono } from "hono";
import { ctxOf, notFound } from "../../lib/ctx.ts";
import { v } from "../../lib/validate.ts";
import { requireWorkspace } from "../../middleware/auth.ts";
import type { AppEnv } from "../../types.ts";
import { dropAttachments } from "../files/service.ts";
import * as svc from "./service.ts";

// Diary is personal-only: shared workspaces get 403 (PLAN §5).
const own = requireWorkspace({ personalOnly: true });

export const diaryRoutes = new Hono<AppEnv>()
  .get("/", own, v("query", diaryMonthQuery), async (c) =>
    c.json(await svc.month(ctxOf(c), c.req.valid("query").month)),
  )
  .get("/search", own, v("query", diarySearchQuery), async (c) =>
    c.json(await svc.search(ctxOf(c), c.req.valid("query").q)),
  )
  .get("/on-this-day", own, v("query", diaryOnThisDayQuery), async (c) =>
    c.json(await svc.onThisDay(ctxOf(c), c.req.valid("query").date)),
  )
  .get("/:date", own, v("param", diaryDateParam), async (c) =>
    c.json(await svc.getDay(ctxOf(c), c.req.valid("param").date)),
  )
  .put("/:date", own, v("param", diaryDateParam), v("json", diaryEntryInput), async (c) =>
    c.json(await svc.saveDay(ctxOf(c), c.req.valid("param").date, c.req.valid("json"))),
  )
  .delete("/:date", own, v("param", diaryDateParam), async (c) => {
    const gone = await svc.deleteDay(ctxOf(c), c.req.valid("param").date);
    if (!gone) throw notFound("No entry for that day");
    await dropAttachments(c.var.db, c.var.workspace.id, "diary", [gone]);
    return c.body(null, 204);
  });

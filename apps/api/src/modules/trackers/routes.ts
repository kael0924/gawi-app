import {
  entryInput,
  entryUpdate,
  idParam,
  PRESETS,
  trackerDetailQuery,
  trackerInput,
  trackerUpdate,
} from "@gawi/validation";
import { Hono } from "hono";
import { z } from "zod";
import { ctxOf, notFound } from "../../lib/ctx.ts";
import { v } from "../../lib/validate.ts";
import { requireWorkspace } from "../../middleware/auth.ts";
import type { AppEnv } from "../../types.ts";
import * as svc from "./service.ts";

// Health trackers live only in the personal workspace (PLAN §5).
const read = requireWorkspace({ personalOnly: true });
const write = requireWorkspace({ personalOnly: true, minRole: "member" });

export const trackerRoutes = new Hono<AppEnv>()
  .get("/presets", read, (c) => c.json(PRESETS))
  .get("/", read, v("query", z.object({ archived: z.enum(["0", "1"]).optional() })), async (c) =>
    c.json(await svc.listTrackers(ctxOf(c), { includeArchived: c.req.valid("query").archived === "1" })),
  )
  .post("/", write, v("json", trackerInput), async (c) =>
    c.json(await svc.createTracker(ctxOf(c), c.req.valid("json")), 201),
  )
  .get("/:id", read, v("param", idParam), v("query", trackerDetailQuery), async (c) => {
    const ctx = ctxOf(c);
    const def = await svc.getDefinition(ctx, c.req.valid("param").id);
    if (!def) throw notFound("Tracker not found");
    return c.json(await svc.trackerDetail(ctx, def, c.req.valid("query")));
  })
  .patch("/:id", write, v("param", idParam), v("json", trackerUpdate), async (c) => {
    const row = await svc.updateTracker(ctxOf(c), c.req.valid("param").id, c.req.valid("json"));
    if (!row) throw notFound("Tracker not found");
    return c.json(row);
  })
  .delete("/:id", write, v("param", idParam), async (c) => {
    if (!(await svc.deleteTracker(ctxOf(c), c.req.valid("param").id))) throw notFound("Tracker not found");
    return c.body(null, 204);
  })
  .post("/:id/entries", write, v("param", idParam), v("json", entryInput), async (c) => {
    const ctx = ctxOf(c);
    const def = await svc.getDefinition(ctx, c.req.valid("param").id);
    if (!def) throw notFound("Tracker not found");
    return c.json(await svc.addEntry(ctx, def, c.req.valid("json")), 201);
  })
  .patch("/entries/:id", write, v("param", idParam), v("json", entryUpdate), async (c) => {
    const r = await svc.updateEntry(ctxOf(c), c.req.valid("param").id, c.req.valid("json"));
    if (!r) throw notFound("Entry not found");
    return c.json(r);
  })
  .delete("/entries/:id", write, v("param", idParam), async (c) => {
    const r = await svc.deleteEntry(ctxOf(c), c.req.valid("param").id);
    if (!r) throw notFound("Entry not found");
    return c.json(r);
  });

import { calendarQuery, eventDeleteQuery, eventInput, eventUpdate, idParam } from "@gawi/validation";
import { Hono } from "hono";
import { ctxOf, notFound } from "../../lib/ctx.ts";
import { v } from "../../lib/validate.ts";
import { requireWorkspace } from "../../middleware/auth.ts";
import type { AppEnv } from "../../types.ts";
import * as svc from "./service.ts";

// The calendar works in personal and shared workspaces; viewers read, members and up write.
const read = requireWorkspace();
const write = requireWorkspace({ minRole: "member" });

export const calendarRoutes = new Hono<AppEnv>()
  .get("/", read, v("query", calendarQuery), async (c) =>
    c.json(await svc.listCalendar(ctxOf(c), c.req.valid("query"))),
  )
  .post("/events", write, v("json", eventInput), async (c) =>
    c.json(await svc.createEvent(ctxOf(c), c.req.valid("json")), 201),
  )
  .get("/events/:id", read, v("param", idParam), async (c) => {
    const e = await svc.getEvent(ctxOf(c), c.req.valid("param").id);
    if (!e) throw notFound("Event not found");
    return c.json(e);
  })
  .patch("/events/:id", write, v("param", idParam), v("query", eventDeleteQuery), v("json", eventUpdate), async (c) => {
    const e = await svc.updateEvent(ctxOf(c), c.req.valid("param").id, c.req.valid("json"), c.req.valid("query").on);
    if (!e) throw notFound("Event not found");
    return c.json(e);
  })
  .delete("/events/:id", write, v("param", idParam), v("query", eventDeleteQuery), async (c) => {
    if (!(await svc.deleteEvent(ctxOf(c), c.req.valid("param").id, c.req.valid("query").on)))
      throw notFound("Event not found");
    return c.body(null, 204);
  });

import {
  customFoodInput,
  customFoodUpdate,
  foodCopyInput,
  foodDayQuery,
  foodLogInput,
  foodLogUpdate,
  foodSearchQuery,
  foodSettingsInput,
  idParam,
} from "@gawi/validation";
import { Hono } from "hono";
import { z } from "zod";
import { ctxOf, notFound } from "../../lib/ctx.ts";
import { v } from "../../lib/validate.ts";
import { requireWorkspace } from "../../middleware/auth.ts";
import type { AppEnv } from "../../types.ts";
import * as svc from "./service.ts";

// Food is personal-only: shared workspaces get 403 (PLAN §5).
const read = requireWorkspace({ personalOnly: true });
const write = requireWorkspace({ personalOnly: true, minRole: "member" });

export const foodRoutes = new Hono<AppEnv>()
  .get("/day", read, v("query", foodDayQuery), async (c) => c.json(await svc.day(ctxOf(c), c.req.valid("query").date)))
  .get("/search", read, v("query", foodSearchQuery), async (c) =>
    c.json(await svc.searchFoods(ctxOf(c), c.req.valid("query").q)),
  )
  .get("/settings", read, async (c) => c.json(await svc.getSettings(ctxOf(c))))
  .put("/settings", write, v("json", foodSettingsInput), async (c) =>
    c.json(await svc.saveSettings(ctxOf(c), c.req.valid("json"))),
  )
  /* foods */
  .get("/foods", read, async (c) => c.json(await svc.listMyFoods(ctxOf(c))))
  .get("/foods/:id", read, v("param", idParam), async (c) => {
    const f = await svc.getFood(ctxOf(c), c.req.valid("param").id);
    if (!f) throw notFound("Food not found");
    return c.json(f);
  })
  .post("/foods", write, v("json", customFoodInput), async (c) =>
    c.json(await svc.createFood(ctxOf(c), c.req.valid("json")), 201),
  )
  .patch("/foods/:id", write, v("param", idParam), v("json", customFoodUpdate), async (c) => {
    const f = await svc.updateFood(ctxOf(c), c.req.valid("param").id, c.req.valid("json"));
    if (!f) throw notFound("Only your own foods can be changed");
    return c.json(f);
  })
  .delete("/foods/:id", write, v("param", idParam), async (c) => {
    if (!(await svc.archiveFood(ctxOf(c), c.req.valid("param").id)))
      throw notFound("Only your own foods can be removed");
    return c.body(null, 204);
  })
  /* log */
  .post("/logs", write, v("json", foodLogInput), async (c) =>
    c.json(await svc.addLog(ctxOf(c), c.req.valid("json")), 201),
  )
  .patch("/logs/:id", write, v("param", idParam), v("json", foodLogUpdate), async (c) => {
    const r = await svc.updateLog(ctxOf(c), c.req.valid("param").id, c.req.valid("json"));
    if (!r) throw notFound("Entry not found");
    return c.json(r);
  })
  .delete("/logs/:id", write, v("param", idParam), async (c) => {
    if (!(await svc.deleteLog(ctxOf(c), c.req.valid("param").id))) throw notFound("Entry not found");
    return c.body(null, 204);
  })
  .post("/logs/:id/restore", write, v("param", idParam), async (c) => {
    const r = await svc.restoreLog(ctxOf(c), c.req.valid("param").id);
    if (!r) throw notFound("Entry not found");
    return c.json(r);
  })
  .post("/copy", write, v("json", foodCopyInput), async (c) => {
    const { from, to } = c.req.valid("json");
    return c.json(await svc.copyDay(ctxOf(c), from, to));
  })
  .post("/logs/remove", write, v("json", z.object({ ids: z.array(z.uuid()).max(200) })), async (c) =>
    c.json({ removed: await svc.removeLogs(ctxOf(c), c.req.valid("json").ids) }),
  );

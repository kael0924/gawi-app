import {
  barcodeParam,
  customFoodInput,
  customFoodUpdate,
  foodBalanceQuery,
  foodCopyInput,
  foodDayQuery,
  foodLogInput,
  foodLogUpdate,
  foodSearchQuery,
  foodSettingsInput,
  foodWeekQuery,
  idParam,
  repeatLogInput,
  savedMealInput,
  savedMealLog,
} from "@gawi/validation";
import { Hono } from "hono";
import { z } from "zod";
import { ctxOf, notFound } from "../../lib/ctx.ts";
import { v } from "../../lib/validate.ts";
import { requireWorkspace } from "../../middleware/auth.ts";
import { barcodeLimit } from "../../middleware/security.ts";
import type { AppEnv } from "../../types.ts";
import * as extra from "./extras.ts";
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
  .post("/logs/:id/repeat", write, v("param", idParam), v("json", repeatLogInput), async (c) => {
    const { date, meal } = c.req.valid("json");
    const r = await extra.repeatLog(ctxOf(c), c.req.valid("param").id, date, meal);
    if (!r) throw notFound("Entry not found");
    return c.json(r, 201);
  })
  .get("/balance", read, v("query", foodBalanceQuery), async (c) =>
    c.json(await extra.balance(ctxOf(c), c.req.valid("query").end)),
  )
  .get("/week", read, v("query", foodWeekQuery), async (c) =>
    c.json(await extra.week(ctxOf(c), c.req.valid("query").end)),
  )
  .get("/barcode/:code", read, barcodeLimit, v("param", barcodeParam), async (c) =>
    c.json(await extra.lookupBarcode(ctxOf(c), c.req.valid("param").code)),
  )
  .get("/meals", read, async (c) => c.json(await extra.listSavedMeals(ctxOf(c))))
  .post("/meals", write, v("json", savedMealInput), async (c) =>
    c.json(await extra.createSavedMeal(ctxOf(c), c.req.valid("json")), 201),
  )
  .delete("/meals/:id", write, v("param", idParam), async (c) => {
    if (!(await extra.deleteSavedMeal(ctxOf(c), c.req.valid("param").id))) throw notFound("Saved meal not found");
    return c.body(null, 204);
  })
  .post("/meals/:id/log", write, v("param", idParam), v("json", savedMealLog), async (c) => {
    const { date, meal } = c.req.valid("json");
    const r = await extra.logSavedMeal(ctxOf(c), c.req.valid("param").id, date, meal);
    if (!r) throw notFound("Saved meal not found");
    return c.json(r, 201);
  })
  .post("/logs/remove", write, v("json", z.object({ ids: z.array(z.uuid()).max(200) })), async (c) =>
    c.json({ removed: await svc.removeLogs(ctxOf(c), c.req.valid("json").ids) }),
  );

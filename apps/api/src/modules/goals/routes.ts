import {
  goalInput,
  goalListQuery,
  goalStepInput,
  goalStepParam,
  goalStepsOrder,
  goalStepUpdate,
  goalUpdate,
  idParam,
} from "@gawi/validation";
import { Hono } from "hono";
import { ctxOf, notFound } from "../../lib/ctx.ts";
import { v } from "../../lib/validate.ts";
import { requireWorkspace } from "../../middleware/auth.ts";
import type { AppEnv } from "../../types.ts";
import * as svc from "./service.ts";

// Goals work in personal and shared workspaces (a Household savings goal). Viewers read; members write.
// Deleting a goal in a shared workspace is for its creator or an admin.
const read = requireWorkspace();
const write = requireWorkspace({ minRole: "member" });
const nf = () => notFound("Goal not found");

export const goalRoutes = new Hono<AppEnv>()
  .get("/", read, v("query", goalListQuery), async (c) =>
    c.json(await svc.listGoals(ctxOf(c), c.req.valid("query").year)),
  )
  .get("/links", read, async (c) => c.json(await svc.linkOptions(ctxOf(c))))
  .post("/", write, v("json", goalInput), async (c) => c.json(await svc.createGoal(ctxOf(c), c.req.valid("json")), 201))
  .get("/:id", read, v("param", idParam), async (c) => {
    const g = await svc.goalDetail(ctxOf(c), c.req.valid("param").id);
    if (!g) throw nf();
    return c.json(g);
  })
  .patch("/:id", write, v("param", idParam), v("json", goalUpdate), async (c) => {
    const r = await svc.updateGoal(ctxOf(c), c.req.valid("param").id, c.req.valid("json"));
    if (!r) throw nf();
    return c.json(r);
  })
  .delete("/:id", write, v("param", idParam), async (c) => {
    const r = await svc.deleteGoal(ctxOf(c), c.req.valid("param").id);
    if (!r) throw nf();
    return c.json(r);
  })
  .post("/:id/steps", write, v("param", idParam), v("json", goalStepInput), async (c) => {
    const r = await svc.addStep(ctxOf(c), c.req.valid("param").id, c.req.valid("json"));
    if (!r) throw nf();
    return c.json(r, 201);
  })
  .put("/:id/steps/order", write, v("param", idParam), v("json", goalStepsOrder), async (c) => {
    const r = await svc.reorderSteps(ctxOf(c), c.req.valid("param").id, c.req.valid("json").ids);
    if (!r) throw nf();
    return c.json(r);
  })
  .patch("/:id/steps/:stepId", write, v("param", goalStepParam), v("json", goalStepUpdate), async (c) => {
    const { id, stepId } = c.req.valid("param");
    const r = await svc.updateStep(ctxOf(c), id, stepId, c.req.valid("json"));
    if (!r) throw notFound("Step not found");
    return c.json(r);
  })
  .delete("/:id/steps/:stepId", write, v("param", goalStepParam), async (c) => {
    const { id, stepId } = c.req.valid("param");
    const r = await svc.deleteStep(ctxOf(c), id, stepId);
    if (!r) throw notFound("Step not found");
    return c.json(r);
  });

import { idParam, taskInput, taskListInput, taskQuery, taskUpdate } from "@gawi/validation";
import { Hono } from "hono";
import { ctxOf, notFound } from "../../lib/ctx.ts";
import { v } from "../../lib/validate.ts";
import { requireWorkspace } from "../../middleware/auth.ts";
import type { AppEnv } from "../../types.ts";
import { dropAttachments, sweepTaskFiles } from "../files/service.ts";
import * as svc from "./service.ts";

// Tasks work in personal and shared workspaces; viewers can read, members and up can write.
const read = requireWorkspace();
const write = requireWorkspace({ minRole: "member" });

export const taskListRoutes = new Hono<AppEnv>()
  .get("/", read, async (c) => c.json(await svc.listLists(ctxOf(c))))
  .post("/", write, v("json", taskListInput), async (c) =>
    c.json(await svc.createList(ctxOf(c), c.req.valid("json")), 201),
  )
  .patch("/:id", write, v("param", idParam), v("json", taskListInput.partial()), async (c) => {
    const row = await svc.updateList(ctxOf(c), c.req.valid("param").id, c.req.valid("json"));
    if (!row) throw notFound("List not found");
    return c.json(row);
  })
  .delete("/:id", write, v("param", idParam), async (c) => {
    if (!(await svc.deleteList(ctxOf(c), c.req.valid("param").id))) throw notFound("List not found");
    return c.body(null, 204);
  });

export const taskRoutes = new Hono<AppEnv>()
  .get("/", read, v("query", taskQuery), async (c) => c.json(await svc.listTasks(ctxOf(c), c.req.valid("query"))))
  .post("/", write, v("json", taskInput), async (c) => c.json(await svc.createTask(ctxOf(c), c.req.valid("json")), 201))
  .patch("/:id", write, v("param", idParam), v("json", taskUpdate), async (c) => {
    const ctx = ctxOf(c);
    const task = await svc.getTask(ctx, c.req.valid("param").id);
    if (!task) throw notFound("Task not found");
    const out = await svc.updateTask(ctx, task, c.req.valid("json"));
    if (task.spawnedTaskId) await sweepTaskFiles(c.var.db, ctx.workspaceId);
    return c.json(out);
  })
  .delete("/:id", write, v("param", idParam), async (c) => {
    const { id } = c.req.valid("param");
    if (!(await svc.deleteTask(ctxOf(c), id))) throw notFound("Task not found");
    await dropAttachments(c.var.db, c.var.workspace.id, "task", [id]);
    return c.body(null, 204);
  });

import { Hono } from "hono";
import { listMembers } from "../lib/workspaces.ts";
import { requireWorkspace } from "../middleware/auth.ts";
import type { AppEnv } from "../types.ts";

export const workspaceRoutes = new Hono<AppEnv>().get("/members", requireWorkspace(), async (c) =>
  c.json(await listMembers(c.var.db, c.var.workspace.id)),
);

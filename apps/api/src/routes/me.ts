import { Hono } from "hono";
import { listWorkspaces } from "../lib/workspaces.ts";
import { requireUser } from "../middleware/auth.ts";
import type { AppEnv } from "../types.ts";

export const meRoutes = new Hono<AppEnv>().use(requireUser).get("/", async (c) => {
  const user = c.var.user!;
  const workspaces = await listWorkspaces(c.var.db, user.id);
  return c.json({
    user: { id: user.id, name: user.name, email: user.email, role: user.role ?? "user", timezone: user.timezone },
    workspaces,
  });
});

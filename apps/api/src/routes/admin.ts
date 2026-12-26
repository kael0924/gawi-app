import { idParam } from "@gawi/validation";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { v } from "../lib/validate.ts";
import { requireUser } from "../middleware/auth.ts";
import { deleteAccount } from "../modules/account/service.ts";
import type { AppEnv } from "../types.ts";

/**
 * App-admin actions that need Gawi's own rules, not Better Auth's defaults. Removing someone goes through the same
 * deleteAccount as deleting your own account: one transaction (sole-owner check, shared content handed to each
 * workspace's owner, personal workspace and avatar removed), then their stored files.
 */
export const adminRoutes = new Hono<AppEnv>()
  .use(requireUser)
  .use(async (c, next) => {
    const role = (c.var.user as { role?: string | null }).role ?? "user";
    if (!role.split(",").some((r) => r.trim() === "admin")) throw new HTTPException(404, { message: "Not found" });
    await next();
  })
  .delete("/users/:id", v("param", idParam), async (c) => {
    const { id } = c.req.valid("param");
    if (id === c.var.user!.id) throw new HTTPException(400, { message: "Delete your own account from Settings" });
    await deleteAccount(c.var.db, id);
    return c.body(null, 204);
  });

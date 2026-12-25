import { asc, eq, schema } from "@gawi/db";
import { Hono } from "hono";
import { requireWorkspace } from "../middleware/auth.ts";
import type { AppEnv } from "../types.ts";

export const workspaceRoutes = new Hono<AppEnv>().get("/members", requireWorkspace(), async (c) => {
  // Owners and admins manage members, so they see addresses; everyone else sees names only.
  const manager = ["owner", "admin"].includes(c.var.workspace.role.trim());
  const rows = await c.var.db
    .select({
      id: schema.user.id,
      memberId: schema.member.id,
      name: schema.user.name,
      email: schema.user.email,
      image: schema.user.image,
      role: schema.member.role,
      joinedAt: schema.member.createdAt,
    })
    .from(schema.member)
    .innerJoin(schema.user, eq(schema.member.userId, schema.user.id))
    .where(eq(schema.member.organizationId, c.var.workspace.id))
    .orderBy(asc(schema.member.createdAt));
  return c.json(rows.map((r) => ({ ...r, role: r.role.trim(), email: manager ? r.email : null })));
});

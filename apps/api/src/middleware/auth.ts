import { createMiddleware } from "hono/factory";
import { HTTPException } from "hono/http-exception";
import { getMembership, type WorkspaceRole } from "../lib/workspaces.ts";
import type { AppEnv } from "../types.ts";

/** Loads the session (if any) onto the context. */
export const sessionMiddleware = createMiddleware<AppEnv>(async (c, next) => {
  const s = await c.var.auth.api.getSession({ headers: c.req.raw.headers });
  c.set("user", s?.user ?? null);
  c.set("session", s?.session ?? null);
  await next();
});

export const requireUser = createMiddleware<AppEnv>(async (c, next) => {
  if (!c.var.user) throw new HTTPException(401, { message: "Sign in to continue" });
  await next();
});

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const rank: Record<WorkspaceRole, number> = { viewer: 0, member: 1, admin: 2, owner: 3 };

/**
 * Resolves the workspace from the :workspaceId route param and checks membership.
 * `personalOnly` enforces PLAN §5: health, nutrition and diary live only in personal workspaces.
 */
export function requireWorkspace(opts: { minRole?: WorkspaceRole; personalOnly?: boolean } = {}) {
  return createMiddleware<AppEnv>(async (c, next) => {
    const user = c.var.user;
    if (!user) throw new HTTPException(401, { message: "Sign in to continue" });
    const workspaceId = c.req.param("workspaceId");
    if (!workspaceId) throw new HTTPException(400, { message: "Workspace is required" });
    // Malformed ids can't match a workspace; checking here keeps real database errors as 500s.
    const m = UUID.test(workspaceId) ? await getMembership(c.var.db, user.id, workspaceId) : null;
    if (!m) throw new HTTPException(404, { message: "Workspace not found" });
    // Unknown or comma-joined roles get the highest known role among them; nothing known means no access.
    const level = Math.max(
      -1,
      ...m.role.split(",").map((r) => (Object.hasOwn(rank, r.trim()) ? rank[r.trim() as WorkspaceRole] : -1)),
    );
    if (level < rank[opts.minRole ?? "viewer"]) throw new HTTPException(403, { message: "You can't do that here" });
    if (opts.personalOnly && (m.kind !== "personal" || m.role.trim() !== "owner"))
      throw new HTTPException(403, { message: "This is only available in your personal workspace" });
    // Defence in depth: an impersonated session (admin acting as a user) never reaches user content.
    if ((c.var.session as { impersonatedBy?: string | null } | null)?.impersonatedBy)
      throw new HTTPException(403, { message: "Not available while acting as another user" });
    c.set("workspace", { id: workspaceId, ...m });
    await next();
  });
}

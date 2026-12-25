import { createAccessControl } from "better-auth/plugins/access";
import { adminAc, defaultStatements, memberAc, ownerAc } from "better-auth/plugins/organization/access";

// Workspace roles (PLAN §5): owner, admin, member, viewer. "content" covers notes, tasks and finance.
const statement = { ...defaultStatements, content: ["read", "write"] } as const;
export const ac = createAccessControl(statement);

export const roles = {
  owner: ac.newRole({ ...ownerAc.statements, content: ["read", "write"] }),
  admin: ac.newRole({ ...adminAc.statements, content: ["read", "write"] }),
  member: ac.newRole({ ...memberAc.statements, content: ["read", "write"] }),
  viewer: ac.newRole({ content: ["read"] }),
};

/**
 * App-admin powers (Better Auth admin plugin). Admins manage accounts but never see content (PLAN §5-6),
 * so they get no impersonation and cannot change another user's password or email (both allow account takeover).
 */
const adminStatement = {
  user: ["list", "get", "ban", "delete", "set-role"],
  session: ["list", "revoke", "delete"],
} as const;
export const adminAccess = createAccessControl(adminStatement);
export const adminRoles = {
  admin: adminAccess.newRole({
    user: ["list", "get", "ban", "delete", "set-role"],
    session: ["list", "revoke", "delete"],
  }),
  user: adminAccess.newRole({ user: [], session: [] }),
};

import { and, type Db, eq, schema } from "@gawi/db";

/** Every user gets one private personal workspace at signup (PLAN §5). */
export async function createPersonalWorkspace(db: Db, user: { id: string }) {
  await db.transaction(async (tx) => {
    const [ws] = await tx
      .insert(schema.organization)
      .values({ name: "Personal", slug: `personal-${user.id}`, kind: "personal", createdAt: new Date() })
      .returning({ id: schema.organization.id });
    if (!ws) throw new Error("Could not create personal workspace");
    await tx
      .insert(schema.member)
      .values({ organizationId: ws.id, userId: user.id, role: "owner", createdAt: new Date() });
  });
}

export type WorkspaceRole = "owner" | "admin" | "member" | "viewer";

export async function getMembership(db: Db, userId: string, workspaceId: string) {
  const [row] = await db
    .select({ role: schema.member.role, kind: schema.organization.kind })
    .from(schema.member)
    .innerJoin(schema.organization, eq(schema.organization.id, schema.member.organizationId))
    .where(and(eq(schema.member.userId, userId), eq(schema.member.organizationId, workspaceId)))
    .limit(1);
  return row ? { role: row.role as WorkspaceRole, kind: (row.kind ?? "shared") as "personal" | "shared" } : null;
}

export async function listWorkspaces(db: Db, userId: string) {
  return db
    .select({
      id: schema.organization.id,
      name: schema.organization.name,
      kind: schema.organization.kind,
      logo: schema.organization.logo,
      role: schema.member.role,
    })
    .from(schema.member)
    .innerJoin(schema.organization, eq(schema.organization.id, schema.member.organizationId))
    .where(eq(schema.member.userId, userId))
    .orderBy(schema.organization.createdAt);
}

export async function listMembers(db: Db, workspaceId: string) {
  return db
    .select({ id: schema.user.id, name: schema.user.name, image: schema.user.image, role: schema.member.role })
    .from(schema.member)
    .innerJoin(schema.user, eq(schema.member.userId, schema.user.id))
    .where(eq(schema.member.organizationId, workspaceId))
    .orderBy(schema.user.name);
}

export async function isMember(db: Db, workspaceId: string, userId: string) {
  const [m] = await db
    .select({ id: schema.member.id })
    .from(schema.member)
    .where(and(eq(schema.member.organizationId, workspaceId), eq(schema.member.userId, userId)));
  return !!m;
}

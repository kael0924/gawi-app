import {
  type AnyPgColumn,
  and,
  type Db,
  eq,
  getTableName,
  inArray,
  isTable,
  ne,
  or,
  type PgTable,
  schema,
} from "@gawi/db";
import { HTTPException } from "hono/http-exception";
import { removeFiles } from "../../lib/files.ts";
import { avatarPathnames, pathnamesIn } from "../files/service.ts";

type ContentTable = PgTable & { workspaceId: AnyPgColumn; createdBy?: AnyPgColumn };

/** Per-person rows that hold nothing secret. Auth tables, push keys and the bell are deliberately not here. */
const PERSONAL = [schema.userPreferences, schema.notificationSettings, schema.xpEvents, schema.userBadges] as const;
/** Workspace tables that are not "your data": transient delivery rows. */
const SKIP = new Set(["notifications"]);

/** Every workspace content table, found from the schema so new modules are included without a list to update. */
const CONTENT = (Object.values(schema) as unknown[]).filter(
  (t): t is ContentTable => isTable(t) && "workspaceId" in t && !SKIP.has(getTableName(t)),
);

type Membership = { id: string; name: string; kind: string | null; role: string };

async function memberships(db: Pick<Db, "select">, userId: string): Promise<Membership[]> {
  const o = schema.organization;
  const m = schema.member;
  return db
    .select({ id: o.id, name: o.name, kind: o.kind, role: m.role })
    .from(m)
    .innerJoin(o, eq(o.id, m.organizationId))
    .where(eq(m.userId, userId));
}
const isPersonal = (w: Membership) => w.kind === "personal" && w.role.trim() === "owner";

/**
 * Your data as JSON: everything in your personal workspace, what you made in shared ones, and your settings
 * and progress. Other members' rows, passwords, sessions and push keys are never included.
 */
export async function exportData(db: Db, userId: string) {
  const ws = await memberships(db, userId);
  const personal = ws.filter(isPersonal).map((w) => w.id);
  const shared = ws.filter((w) => !isPersonal(w)).map((w) => w.id);
  const [u] = await db
    .select({
      id: schema.user.id,
      name: schema.user.name,
      email: schema.user.email,
      timezone: schema.user.timezone,
      createdAt: schema.user.createdAt,
    })
    .from(schema.user)
    .where(eq(schema.user.id, userId));

  const workspaceData: Record<string, unknown[]> = {};
  for (const t of CONTENT) {
    const where = or(
      personal.length ? inArray(t.workspaceId, personal) : undefined,
      shared.length && t.createdBy ? and(inArray(t.workspaceId, shared), eq(t.createdBy, userId)) : undefined,
    );
    if (!where) continue;
    const rows = await db.select().from(t).where(where);
    if (rows.length) workspaceData[getTableName(t)] = rows;
  }
  const personalData: Record<string, unknown[]> = {};
  for (const t of PERSONAL) {
    const rows = await db.select().from(t).where(eq(t.userId, userId));
    if (rows.length) personalData[getTableName(t)] = rows;
  }
  // Wrapped keys only: useless without the passphrase or recovery phrase, which never reach the server.
  const V = schema.noteVaults;
  const [noteVault] = await db
    .select({
      kdf: V.kdf,
      kdfParams: V.kdfParams,
      salt: V.salt,
      wrappedByPassphrase: V.wrappedByPassphrase,
      recoverySalt: V.recoverySalt,
      wrappedByRecovery: V.wrappedByRecovery,
      keyVersion: V.keyVersion,
      recoveryCreatedAt: V.recoveryCreatedAt,
      createdAt: V.createdAt,
      updatedAt: V.updatedAt,
    })
    .from(V)
    .where(eq(V.userId, userId));
  return {
    format: "gawi-export-1",
    exportedAt: new Date().toISOString(),
    account: u,
    workspaces: ws.map((w) => ({ id: w.id, name: w.name, kind: w.kind ?? "shared", role: w.role.trim() })),
    personal: personalData,
    data: workspaceData,
    noteVault: noteVault ?? null,
    lockedNotesNote: "Locked notes need your passphrase or recovery phrase to read.",
  };
}

/**
 * Deletes the account for good. Personal data goes with it. In shared workspaces that stay, what you made is
 * handed to the workspace owner so the others don't lose shared money or tasks. You can't delete while you own
 * a shared workspace that has other members: hand it over or delete it first.
 */
export async function deleteAccount(db: Db, userId: string) {
  // Stored files of what's deleted below, removed from storage only once the database change has committed.
  let filesGone: string[] = [];
  await db.transaction(async (tx) => {
    const ws = await memberships(tx, userId);
    const m = schema.member;
    const gone: string[] = [];
    for (const w of ws) {
      if (isPersonal(w)) {
        gone.push(w.id);
        continue;
      }
      const others = await tx
        .select({ userId: m.userId, role: m.role })
        .from(m)
        .where(and(eq(m.organizationId, w.id), ne(m.userId, userId)));
      if (others.length === 0) gone.push(w.id);
      else if (w.role.trim() === "owner" && !others.some((o) => o.role.trim() === "owner"))
        throw new HTTPException(409, { message: `You own ${w.name}. Hand it to someone else or delete it first.` });
    }
    // Reminders are yours alone, even in shared workspaces.
    await tx.delete(schema.reminders).where(eq(schema.reminders.createdBy, userId));
    filesGone = [...(await pathnamesIn(tx, gone)), ...(await avatarPathnames(tx, userId))];
    if (gone.length) await tx.delete(schema.organization).where(inArray(schema.organization.id, gone));
    // Hand what you made in shared workspaces to each one's owner. Goes by authorship, not membership: you may
    // have left (or been removed from) a workspace that still holds rows you created.
    const owners = new Map<string, string>();
    for (const t of CONTENT) {
      if (!t.createdBy) continue;
      const spots = await tx.selectDistinct({ ws: t.workspaceId }).from(t).where(eq(t.createdBy, userId));
      for (const { ws } of spots as { ws: string | null }[]) {
        if (!ws) continue; // catalogue rows (food items) without a workspace: their FK sets null
        let owner = owners.get(ws);
        if (!owner) {
          const [o] = await tx
            .select({ userId: m.userId })
            .from(m)
            .where(and(eq(m.organizationId, ws), eq(m.role, "owner"), ne(m.userId, userId)))
            .limit(1);
          if (!o) throw new HTTPException(409, { message: "A workspace with things you added has no other owner." });
          owner = o.userId;
          owners.set(ws, owner);
        }
        await tx
          .update(t)
          .set({ createdBy: owner } as never)
          .where(and(eq(t.workspaceId, ws), eq(t.createdBy, userId)));
      }
    }
    // Sessions, push subscriptions, memberships, XP and settings go with the user row (ON DELETE CASCADE).
    await tx.delete(schema.user).where(eq(schema.user.id, userId));
  });
  await removeFiles(filesGone);
}

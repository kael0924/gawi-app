import { and, count, type Db, eq, inArray, isNull, schema, sql, sum } from "@gawi/db";
import {
  type AttachTarget,
  IMAGE_TYPES,
  MAX_FILE_BYTES,
  MAX_FILES_PER_ITEM,
  MAX_STORAGE_BYTES,
} from "@gawi/validation";
import { HTTPException } from "hono/http-exception";
import { cleanFileName, removeFiles, sniff, storeFile } from "../../lib/files.ts";

const F = schema.files;
type Purpose = "attachment" | "avatar" | "workspace_image";
const EXT: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "application/pdf": "pdf",
};

/** The fields a client sees. The storage pathname never leaves the server. */
export const fileView = (f: typeof F.$inferSelect) => ({
  id: f.id,
  name: f.name,
  contentType: f.contentType,
  size: f.size,
  createdAt: f.createdAt,
  createdBy: f.createdBy,
  url: `/api/files/${f.id}`,
});

/** Checks, stores and records one upload. Throws 400/413 with a message a person can act on. */
export async function saveUpload(
  db: Db,
  opts: {
    userId: string;
    workspaceId: string | null;
    purpose: Purpose;
    target?: { type: AttachTarget; id: string };
    file: unknown;
  },
) {
  const file = opts.file;
  if (!(file instanceof File) || file.size === 0) throw new HTTPException(400, { message: "Choose a file to upload" });
  if (file.size > MAX_FILE_BYTES) throw new HTTPException(413, { message: "That file is over 4 MB" });
  const bytes = new Uint8Array(await file.arrayBuffer());
  const type = sniff(bytes);
  const imagesOnly = opts.purpose !== "attachment";
  if (!type || (imagesOnly && !(IMAGE_TYPES as readonly string[]).includes(type)))
    throw new HTTPException(400, {
      message: imagesOnly ? "Use a JPG, PNG or WebP picture" : "Add a photo (JPG, PNG, WebP) or a PDF",
    });

  const [used] = await db
    .select({ total: sum(F.size) })
    .from(F)
    .where(eq(F.createdBy, opts.userId));
  if (Number(used?.total ?? 0) + bytes.length > MAX_STORAGE_BYTES)
    throw new HTTPException(413, { message: "You've used your 200 MB of space. Remove some files first." });
  if (opts.target) {
    const [n] = await db
      .select({ n: count() })
      .from(F)
      .where(and(eq(F.targetType, opts.target.type), eq(F.targetId, opts.target.id)));
    if ((n?.n ?? 0) >= MAX_FILES_PER_ITEM)
      throw new HTTPException(400, { message: `Up to ${MAX_FILES_PER_ITEM} files each` });
  }

  const id = crypto.randomUUID();
  const pathname = `${opts.workspaceId ? `w/${opts.workspaceId}` : `u/${opts.userId}`}/${id}.${EXT[type]}`;
  await storeFile(pathname, bytes, type);
  try {
    return await db.transaction(async (tx) => {
      // The route checks for a locked note first, but a lock can land while the bytes upload. lockNote holds the
      // note FOR UPDATE while it counts files, so reading the flag FOR SHARE here means one of the two waits and
      // sees the other: a locked note never ends up holding an unencrypted file.
      if (opts.target?.type === "note") {
        const N = schema.notes;
        const [note] = await tx.select({ locked: N.locked }).from(N).where(eq(N.id, opts.target.id)).for("share");
        if (note?.locked) throw new HTTPException(409, { message: LOCKED_NOTE_FILES });
      }
      const [row] = await tx
        .insert(F)
        .values({
          id,
          workspaceId: opts.workspaceId,
          createdBy: opts.userId,
          purpose: opts.purpose,
          targetType: opts.target?.type ?? null,
          targetId: opts.target?.id ?? null,
          pathname,
          contentType: type,
          size: bytes.length,
          name: cleanFileName(file.name, type),
        })
        .returning();
      return row!;
    });
  } catch (e) {
    await removeFiles([pathname]);
    throw e;
  }
}

/** Does the note, diary day or task exist in this workspace? (Diary days only exist in personal workspaces.) */
export async function targetExists(db: Db, workspaceId: string, type: AttachTarget, id: string) {
  const table = { note: schema.notes, diary: schema.diaryEntries, task: schema.tasks }[type];
  const [row] = await db
    .select({ id: table.id })
    .from(table)
    .where(and(eq(table.id, id), eq(table.workspaceId, workspaceId)));
  return Boolean(row);
}

export const LOCKED_NOTE_FILES = "Locked notes can't have photos or files yet.";

/** Locked notes can't hold files yet: the server can't encrypt them for the note's key. */
export async function isLockedNote(db: Db, workspaceId: string, noteId: string) {
  const N = schema.notes;
  const [row] = await db
    .select({ locked: N.locked })
    .from(N)
    .where(and(eq(N.id, noteId), eq(N.workspaceId, workspaceId)));
  return row?.locked === true;
}

export async function listAttachments(db: Db, workspaceId: string, type: AttachTarget, id: string) {
  const rows = await db
    .select()
    .from(F)
    .where(and(eq(F.workspaceId, workspaceId), eq(F.targetType, type), eq(F.targetId, id)))
    .orderBy(F.createdAt);
  return rows.map(fileView);
}

export async function deleteAttachment(db: Db, workspaceId: string, id: string) {
  const [row] = await db
    .delete(F)
    .where(and(eq(F.id, id), eq(F.workspaceId, workspaceId), eq(F.purpose, "attachment")))
    .returning({ pathname: F.pathname });
  if (row) await removeFiles([row.pathname]);
  return Boolean(row);
}

/** After a note, diary day or task is deleted: its files go too. */
export async function dropAttachments(db: Db, workspaceId: string, type: AttachTarget, ids: string[]) {
  if (!ids.length) return;
  const rows = await db
    .delete(F)
    .where(and(eq(F.workspaceId, workspaceId), eq(F.targetType, type), inArray(F.targetId, ids)))
    .returning({ pathname: F.pathname });
  await removeFiles(rows.map((r) => r.pathname));
}

/**
 * Files whose task no longer exists in this workspace (reopening a repeating task removes its next copy, for
 * example). Run after task changes so no path can leave stored files behind.
 */
export async function sweepTaskFiles(db: Db, workspaceId: string) {
  const T = schema.tasks;
  const rows = await db
    .delete(F)
    .where(
      and(
        eq(F.workspaceId, workspaceId),
        eq(F.targetType, "task"),
        sql`not exists (select 1 from ${T} where ${T.id} = ${F.targetId})`,
      ),
    )
    .returning({ pathname: F.pathname });
  await removeFiles(rows.map((r) => r.pathname));
}

/** Storage pathnames for every file in these workspaces (before they're deleted; the rows go by cascade). */
export async function pathnamesIn(db: Pick<Db, "select">, workspaceIds: string[]) {
  if (!workspaceIds.length) return [];
  const rows = await db.select({ p: F.pathname }).from(F).where(inArray(F.workspaceId, workspaceIds));
  return rows.map((r) => r.p);
}

/** A person's own avatar files (no workspace). */
export async function avatarPathnames(db: Pick<Db, "select">, userId: string) {
  const rows = await db
    .select({ p: F.pathname })
    .from(F)
    .where(and(eq(F.createdBy, userId), isNull(F.workspaceId)));
  return rows.map((r) => r.p);
}

/** Replaces the person's avatar (or clears it with file = null). The old file is deleted. */
export async function setAvatar(db: Db, userId: string, file: unknown | null) {
  const next = file === null ? null : await saveUpload(db, { userId, workspaceId: null, purpose: "avatar", file });
  const old = await db
    .delete(F)
    .where(and(eq(F.createdBy, userId), eq(F.purpose, "avatar"), next ? sql`${F.id} <> ${next.id}` : undefined))
    .returning({ pathname: F.pathname });
  await db
    .update(schema.user)
    .set({ image: next ? `/api/files/${next.id}` : null, updatedAt: new Date() })
    .where(eq(schema.user.id, userId));
  await removeFiles(old.map((o) => o.pathname));
  return next ? `/api/files/${next.id}` : null;
}

/** Replaces a workspace's picture (or clears it). Admins and owners only (checked by the route). */
export async function setWorkspaceImage(db: Db, userId: string, workspaceId: string, file: unknown | null) {
  const next = file === null ? null : await saveUpload(db, { userId, workspaceId, purpose: "workspace_image", file });
  const old = await db
    .delete(F)
    .where(
      and(
        eq(F.workspaceId, workspaceId),
        eq(F.purpose, "workspace_image"),
        next ? sql`${F.id} <> ${next.id}` : undefined,
      ),
    )
    .returning({ pathname: F.pathname });
  await db
    .update(schema.organization)
    .set({ logo: next ? `/api/files/${next.id}` : null })
    .where(eq(schema.organization.id, workspaceId));
  await removeFiles(old.map((o) => o.pathname));
  return next ? `/api/files/${next.id}` : null;
}

/**
 * May this person see this file? Workspace files: members of that workspace. Avatars: the person themselves and
 * anyone who shares a workspace with them.
 */
export async function findReadable(db: Db, userId: string, fileId: string) {
  const [f] = await db.select().from(F).where(eq(F.id, fileId));
  if (!f) return null;
  const m = schema.member;
  if (f.workspaceId) {
    const [hit] = await db
      .select({ id: m.id })
      .from(m)
      .where(and(eq(m.organizationId, f.workspaceId), eq(m.userId, userId)));
    return hit ? f : null;
  }
  if (f.createdBy === userId) return f;
  const them = db.select({ org: m.organizationId }).from(m).where(eq(m.userId, f.createdBy));
  const [shared] = await db
    .select({ id: m.id })
    .from(m)
    .where(and(eq(m.userId, userId), inArray(m.organizationId, them)))
    .limit(1);
  return shared ? f : null;
}

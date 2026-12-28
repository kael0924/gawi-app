import { and, asc, count, desc, eq, inArray, schema, sql } from "@gawi/db";
import {
  type lockInput,
  NOTE_TEMPLATES,
  type noteInput,
  type noteQuery,
  type noteUnlock,
  type noteUpdate,
} from "@gawi/validation";
import { HTTPException } from "hono/http-exception";
import type { z } from "zod";
import type { Ctx } from "../../lib/ctx.ts";
import { docMarkdown, docText, sanitizeDoc } from "../../lib/tiptap.ts";

const N = schema.notes;
const G = schema.noteTags;
const L = schema.noteTagLinks;
type NoteInput = z.infer<typeof noteInput>;
type NoteUpdate = z.infer<typeof noteUpdate>;
type NoteQuery = z.infer<typeof noteQuery>;
type LockInput = z.infer<typeof lockInput>;
type UnlockInput = z.infer<typeof noteUnlock>;
type Db = Ctx["db"];

const words = (t: string) => (t.match(/\S+/g) ?? []).length;
/** What a locked note keeps in `content`: nothing. The body lives only in `cipher`. */
const emptyDoc = () => ({ type: "doc" as const, content: [] as unknown[] });

const NO_VAULT = "Set up locked notes first.";

/**
 * 409 for a stale save. Thrown (not returned) so the typed client still sees a Note as PATCH's result; the body
 * carries the current updatedAt for the "This note changed somewhere else" bar.
 */
function conflict(updatedAt: Date) {
  const error = "This note changed somewhere else";
  return new HTTPException(409, { message: error, res: Response.json({ error, updatedAt }) });
}

/** True when the row's updatedAt is the one the client last saw (same millisecond rounding as updateNote). */
const sameUpdatedAt = (expected: string) =>
  sql<boolean>`date_trunc('milliseconds', ${N.updatedAt}) = date_trunc('milliseconds', ${expected}::timestamptz)`;

/** The vault's key version, or null when locked notes aren't set up. */
async function vaultKeyVersion(db: Db, userId: string) {
  const [v] = await db
    .select({ keyVersion: schema.noteVaults.keyVersion })
    .from(schema.noteVaults)
    .where(eq(schema.noteVaults.userId, userId));
  return v ? v.keyVersion : null;
}

/** 409 when there's no vault; 400 when the body was sealed with a key the vault doesn't hold. */
async function checkVault(db: Db, userId: string, keyVersion: number) {
  const current = await vaultKeyVersion(db, userId);
  if (current === null) throw new HTTPException(409, { message: NO_VAULT });
  if (current !== keyVersion) throw new HTTPException(400, { message: "This note was sealed with an old key." });
}

/** Prefix full-text query from user input: letters and digits only, so nothing reaches tsquery syntax. */
function tsQuery(q: string) {
  const terms = q.match(/[\p{L}\p{N}]+/gu)?.slice(0, 8) ?? [];
  return terms.length ? terms.map((t) => `${t.toLowerCase()}:*`).join(" & ") : null;
}

async function tagsFor(db: Db, noteIds: string[]) {
  if (noteIds.length === 0) return new Map<string, { id: string; name: string }[]>();
  const rows = await db
    .select({ noteId: L.noteId, id: G.id, name: G.name })
    .from(L)
    .innerJoin(G, eq(G.id, L.tagId))
    .where(inArray(L.noteId, noteIds))
    .orderBy(asc(sql`lower(${G.name})`));
  const map = new Map<string, { id: string; name: string }[]>();
  for (const r of rows) map.set(r.noteId, [...(map.get(r.noteId) ?? []), { id: r.id, name: r.name }]);
  return map;
}

/** Replaces a note's tags with these names, creating tags that don't exist yet (names are case-insensitive). */
async function setTags(db: Db, ctx: Ctx, noteId: string, names: string[]) {
  const unique = [...new Map(names.map((n) => [n.trim().toLowerCase(), n.trim()])).values()].filter(Boolean);
  await db.delete(L).where(eq(L.noteId, noteId));
  if (unique.length === 0) return;
  await db
    .insert(G)
    .values(unique.map((name) => ({ workspaceId: ctx.workspaceId, createdBy: ctx.userId, name })))
    .onConflictDoNothing();
  const tags = await db
    .select({ id: G.id })
    .from(G)
    .where(
      and(
        eq(G.workspaceId, ctx.workspaceId),
        inArray(
          sql`lower(${G.name})`,
          unique.map((n) => n.toLowerCase()),
        ),
      ),
    );
  if (tags.length)
    await db
      .insert(L)
      .values(tags.map((t) => ({ noteId, tagId: t.id })))
      .onConflictDoNothing();
}

const summaryCols = {
  id: N.id,
  title: N.title,
  // bodyText is already '' for a locked note; the case keeps a preview empty even if that ever slipped.
  preview: sql<string>`case when ${N.locked} then '' else left(${N.bodyText}, 200) end`,
  pinned: N.pinned,
  locked: N.locked,
  createdAt: N.createdAt,
  updatedAt: N.updatedAt,
  lastEditedBy: N.lastEditedBy,
  lastEditedByName: schema.user.name,
};

export async function listNotes(ctx: Ctx, q: NoteQuery) {
  const conds = [eq(N.workspaceId, ctx.workspaceId)];
  const ts = q.q ? tsQuery(q.q) : null;
  if (ts) conds.push(sql`to_tsvector('simple', ${N.title} || ' ' || ${N.bodyText}) @@ to_tsquery('simple', ${ts})`);
  if (q.tag) conds.push(sql`exists (select 1 from ${L} where ${L.noteId} = ${N.id} and ${L.tagId} = ${q.tag})`);
  const order =
    q.sort === "title"
      ? [asc(sql`lower(${N.title})`)]
      : q.sort === "created"
        ? [desc(N.createdAt)]
        : [desc(N.updatedAt)];
  const rows = await ctx.db
    .select(summaryCols)
    .from(N)
    .leftJoin(schema.user, eq(schema.user.id, N.lastEditedBy))
    .where(and(...conds))
    .orderBy(desc(N.pinned), ...order)
    .limit(500);
  const tags = await tagsFor(
    ctx.db,
    rows.map((r) => r.id),
  );
  return rows.map((r) => ({ ...r, tags: tags.get(r.id) ?? [] }));
}

export async function getNote(ctx: Ctx, id: string) {
  const [row] = await ctx.db
    .select({
      ...summaryCols,
      content: N.content,
      bodyText: N.bodyText,
      cipher: N.cipher,
      iv: N.iv,
      keyVersion: N.keyVersion,
    })
    .from(N)
    .leftJoin(schema.user, eq(schema.user.id, N.lastEditedBy))
    .where(and(eq(N.id, id), eq(N.workspaceId, ctx.workspaceId)));
  if (!row) return null;
  const tags = await tagsFor(ctx.db, [id]);
  const { bodyText, ...rest } = row;
  return { ...rest, tags: tags.get(id) ?? [], words: row.locked ? 0 : words(bodyText) };
}

export async function createNote(ctx: Ctx, input: NoteInput) {
  if (input.locked) return createLockedNote(ctx, input);
  const tpl = input.templateId ? NOTE_TEMPLATES[input.templateId] : null;
  const content = sanitizeDoc(input.content ?? tpl?.content ?? NOTE_TEMPLATES.blank.content);
  const id = await ctx.db.transaction(async (tx) => {
    const [row] = await tx
      .insert(N)
      .values({
        workspaceId: ctx.workspaceId,
        createdBy: ctx.userId,
        lastEditedBy: ctx.userId,
        title: input.title ?? tpl?.title ?? "",
        content,
        bodyText: docText(content),
      })
      .returning({ id: N.id });
    if (input.tags) await setTags(tx as unknown as Db, ctx, row!.id, input.tags);
    return row!.id;
  });
  return (await getNote(ctx, id))!;
}

/** A new locked note. The client picks the id because it's bound into the ciphertext. */
async function createLockedNote(ctx: Ctx, input: NoteInput) {
  const id = await ctx.db.transaction(async (tx) => {
    const db = tx as unknown as Db;
    await checkVault(db, ctx.userId, input.keyVersion!);
    const [row] = await tx
      .insert(N)
      .values({
        id: input.id!,
        workspaceId: ctx.workspaceId,
        createdBy: ctx.userId,
        lastEditedBy: ctx.userId,
        title: input.title ?? "",
        content: emptyDoc(),
        bodyText: "",
        locked: true,
        cipher: input.cipher!,
        iv: input.iv!,
        keyVersion: input.keyVersion!,
      })
      .onConflictDoNothing()
      .returning({ id: N.id });
    if (!row) throw new HTTPException(409, { message: "That note already exists" });
    if (input.tags) await setTags(db, ctx, row.id, input.tags);
    return row.id;
  });
  return (await getNote(ctx, id))!;
}

/**
 * Null when the note isn't here. On a locked note, `content` is refused and a cipher save is checked against
 * `expectedUpdatedAt` (ciphertext can't be merged); a stale one throws a 409 with the current updatedAt.
 */
export async function updateNote(ctx: Ctx, id: string, patch: NoteUpdate) {
  const ok = await ctx.db.transaction(async (tx) => {
    const where = and(eq(N.id, id), eq(N.workspaceId, ctx.workspaceId));
    const [cur] = await tx.select({ locked: N.locked }).from(N).where(where).for("update");
    if (!cur) return false;
    if (cur.locked && patch.content !== undefined)
      throw new HTTPException(400, { message: "This note is locked. Open it to edit." });
    if (!cur.locked && patch.cipher !== undefined)
      throw new HTTPException(400, { message: "Lock this note before saving it encrypted." });

    const set: Partial<typeof N.$inferInsert> = { lastEditedBy: ctx.userId };
    if (patch.title !== undefined) set.title = patch.title;
    if (patch.pinned !== undefined) set.pinned = patch.pinned;
    if (patch.content !== undefined) {
      const content = sanitizeDoc(patch.content);
      set.content = content;
      set.bodyText = docText(content);
    }
    if (patch.cipher !== undefined) {
      set.cipher = patch.cipher;
      set.iv = patch.iv;
    }
    const rows = await tx
      .update(N)
      .set(set)
      .where(and(where, patch.expectedUpdatedAt === undefined ? undefined : sameUpdatedAt(patch.expectedUpdatedAt)))
      .returning({ id: N.id });
    if (rows.length === 0) {
      // The row is held FOR UPDATE above, so zero rows here can only mean the timestamp didn't match.
      const [now] = await tx.select({ updatedAt: N.updatedAt }).from(N).where(where);
      throw conflict(now!.updatedAt);
    }
    if (patch.tags !== undefined) await setTags(tx as unknown as Db, ctx, id, patch.tags);
    return true;
  });
  return ok ? getNote(ctx, id) : null;
}

/**
 * Seals a note: stores the ciphertext and wipes the plain body in one transaction, so a failure leaves the note
 * as it was. Null when the note isn't here. The body is wiped, so a lock from a device that holds an older copy
 * (stale `expectedUpdatedAt`) throws a 409 with the current updatedAt instead of sealing that copy over newer text.
 */
export async function lockNote(ctx: Ctx, id: string, sealed: LockInput) {
  const ok = await ctx.db.transaction(async (tx) => {
    const db = tx as unknown as Db;
    const where = and(eq(N.id, id), eq(N.workspaceId, ctx.workspaceId));
    const [cur] = await tx
      .select({ locked: N.locked, updatedAt: N.updatedAt, fresh: sameUpdatedAt(sealed.expectedUpdatedAt) })
      .from(N)
      .where(where)
      .for("update");
    // A missing note is a 404 before anything about the vault, so a probe learns nothing more.
    if (!cur) return false;
    await checkVault(db, ctx.userId, sealed.keyVersion);
    if (cur.locked) throw new HTTPException(409, { message: "This note is already locked." });
    if (!cur.fresh) throw conflict(cur.updatedAt);
    const F = schema.files;
    const [files] = await tx
      .select({ n: count() })
      .from(F)
      .where(and(eq(F.workspaceId, ctx.workspaceId), eq(F.targetType, "note"), eq(F.targetId, id)));
    if ((files?.n ?? 0) > 0)
      throw new HTTPException(409, { message: "Remove the photos and files first. Locked notes can't have them yet." });
    await tx
      .update(N)
      .set({
        locked: true,
        cipher: sealed.cipher,
        iv: sealed.iv,
        keyVersion: sealed.keyVersion,
        content: emptyDoc(),
        bodyText: "",
        lastEditedBy: ctx.userId,
      })
      .where(where);
    return true;
  });
  return ok ? getNote(ctx, id) : null;
}

/**
 * Removes the lock for good: the browser decrypted the body and sends it back as plain content. A stale
 * `expectedUpdatedAt` (the note was saved somewhere else since it was decrypted) throws a 409 with the current
 * updatedAt, so an old copy never replaces newer encrypted text.
 */
export async function unlockNote(ctx: Ctx, id: string, input: UnlockInput) {
  const content = sanitizeDoc(input.content);
  const ok = await ctx.db.transaction(async (tx) => {
    const where = and(eq(N.id, id), eq(N.workspaceId, ctx.workspaceId));
    const [cur] = await tx
      .select({ locked: N.locked, updatedAt: N.updatedAt, fresh: sameUpdatedAt(input.expectedUpdatedAt) })
      .from(N)
      .where(where)
      .for("update");
    if (!cur) return false;
    if (!cur.locked) throw new HTTPException(409, { message: "This note isn't locked." });
    if (!cur.fresh) throw conflict(cur.updatedAt);
    await tx
      .update(N)
      .set({
        locked: false,
        cipher: null,
        iv: null,
        keyVersion: null,
        content,
        bodyText: docText(content),
        lastEditedBy: ctx.userId,
      })
      .where(where);
    return true;
  });
  return ok ? getNote(ctx, id) : null;
}

export async function deleteNote(ctx: Ctx, id: string) {
  const rows = await ctx.db
    .delete(N)
    .where(and(eq(N.id, id), eq(N.workspaceId, ctx.workspaceId)))
    .returning({ id: N.id });
  return rows.length > 0;
}

export async function exportMarkdown(ctx: Ctx, id: string) {
  const [row] = await ctx.db
    .select({ title: N.title, content: N.content, locked: N.locked })
    .from(N)
    .where(and(eq(N.id, id), eq(N.workspaceId, ctx.workspaceId)));
  // The server can't read a locked body; the browser builds that export while the note is open.
  if (row?.locked)
    throw new HTTPException(409, { message: "Export locked notes from the note itself while it's open." });
  return row ? { title: row.title, markdown: docMarkdown(row.title, row.content) } : null;
}

/* ---------- Tags ---------- */
export async function listTags(ctx: Ctx) {
  return ctx.db
    .select({ id: G.id, name: G.name, notes: count(L.noteId) })
    .from(G)
    .leftJoin(L, eq(L.tagId, G.id))
    .where(eq(G.workspaceId, ctx.workspaceId))
    .groupBy(G.id)
    .orderBy(asc(sql`lower(${G.name})`));
}

async function tagInWorkspace(db: Db, ctx: Ctx, id: string) {
  const [t] = await db
    .select({ id: G.id })
    .from(G)
    .where(and(eq(G.id, id), eq(G.workspaceId, ctx.workspaceId)));
  return !!t;
}

export async function renameTag(ctx: Ctx, id: string, name: string) {
  if (!(await tagInWorkspace(ctx.db, ctx, id))) return null;
  const [clash] = await ctx.db
    .select({ id: G.id })
    .from(G)
    .where(and(eq(G.workspaceId, ctx.workspaceId), eq(sql`lower(${G.name})`, name.toLowerCase())));
  if (clash && clash.id !== id)
    throw new HTTPException(409, { message: `There's already a tag called ${name}. Merge them instead.` });
  const [row] = await ctx.db.update(G).set({ name }).where(eq(G.id, id)).returning({ id: G.id, name: G.name });
  return row ?? null;
}

/** Moves every note from one tag to another, then removes the first tag. */
export async function mergeTag(ctx: Ctx, id: string, into: string) {
  if (id === into) throw new HTTPException(400, { message: "Pick a different tag to merge into" });
  return ctx.db.transaction(async (tx) => {
    const db = tx as unknown as Db;
    if (!(await tagInWorkspace(db, ctx, id)) || !(await tagInWorkspace(db, ctx, into))) return false;
    await tx.execute(
      sql`insert into ${L} (note_id, tag_id) select note_id, ${into} from ${L} where tag_id = ${id} on conflict do nothing`,
    );
    await tx.delete(G).where(eq(G.id, id));
    return true;
  });
}

export async function deleteTag(ctx: Ctx, id: string) {
  const rows = await ctx.db
    .delete(G)
    .where(and(eq(G.id, id), eq(G.workspaceId, ctx.workspaceId)))
    .returning({ id: G.id });
  return rows.length > 0;
}

import { and, asc, count, desc, eq, inArray, schema, sql } from "@gawi/db";
import { NOTE_TEMPLATES, type noteInput, type noteQuery, type noteUpdate } from "@gawi/validation";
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
type Db = Ctx["db"];

const words = (t: string) => (t.match(/\S+/g) ?? []).length;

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
  preview: sql<string>`left(${N.bodyText}, 200)`,
  pinned: N.pinned,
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
    .select({ ...summaryCols, content: N.content, bodyText: N.bodyText })
    .from(N)
    .leftJoin(schema.user, eq(schema.user.id, N.lastEditedBy))
    .where(and(eq(N.id, id), eq(N.workspaceId, ctx.workspaceId)));
  if (!row) return null;
  const tags = await tagsFor(ctx.db, [id]);
  const { bodyText, ...rest } = row;
  return { ...rest, tags: tags.get(id) ?? [], words: words(bodyText) };
}

export async function createNote(ctx: Ctx, input: NoteInput) {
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

export async function updateNote(ctx: Ctx, id: string, patch: NoteUpdate) {
  const ok = await ctx.db.transaction(async (tx) => {
    const set: Partial<typeof N.$inferInsert> = { lastEditedBy: ctx.userId };
    if (patch.title !== undefined) set.title = patch.title;
    if (patch.pinned !== undefined) set.pinned = patch.pinned;
    if (patch.content !== undefined) {
      const content = sanitizeDoc(patch.content);
      set.content = content;
      set.bodyText = docText(content);
    }
    const rows = await tx
      .update(N)
      .set(set)
      .where(and(eq(N.id, id), eq(N.workspaceId, ctx.workspaceId)))
      .returning({ id: N.id });
    if (rows.length === 0) return false;
    if (patch.tags !== undefined) await setTags(tx as unknown as Db, ctx, id, patch.tags);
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
    .select({ title: N.title, content: N.content })
    .from(N)
    .where(and(eq(N.id, id), eq(N.workspaceId, ctx.workspaceId)));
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

import { and, count, desc, eq, ilike, isNull, or, schema, sql } from "@gawi/db";
import type { Ctx } from "../../lib/ctx.ts";

const T = schema.tasks;
const N = schema.notes;
const D = schema.diaryEntries;
const X = schema.moneyTransactions;
const E = schema.calendarEvents;
const G = schema.goals;
const K = schema.trackerDefinitions;

/** How many of each kind the search box shows; the rest are behind "See all". */
const PER_GROUP = 4;

/** Words for full-text search: letters and digits only, so nothing reaches tsquery syntax. */
function tsQuery(q: string) {
  const terms = q.match(/[\p{L}\p{N}]+/gu)?.slice(0, 8) ?? [];
  return terms.length ? terms.map((t) => `${t.toLowerCase()}:*`).join(" & ") : null;
}

const likeOf = (q: string) => `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;

/** A line of text around the first word that matched, so a result shows why it matched. */
export function snippet(text: string, q: string, width = 90) {
  const flat = text.replace(/\s+/g, " ").trim();
  if (!flat) return "";
  const words = q.match(/[\p{L}\p{N}]+/gu) ?? [];
  const lower = flat.toLowerCase();
  const at = Math.min(
    ...words.map((w) => lower.indexOf(w.toLowerCase())).filter((i) => i >= 0),
    Number.POSITIVE_INFINITY,
  );
  if (!Number.isFinite(at) || flat.length <= width) return flat.slice(0, width) + (flat.length > width ? "…" : "");
  const start = Math.max(0, at - Math.floor(width / 3));
  const end = Math.min(flat.length, start + width);
  return `${start > 0 ? "…" : ""}${flat.slice(start, end).trim()}${end < flat.length ? "…" : ""}`;
}

async function tasks(ctx: Ctx, q: string) {
  const like = likeOf(q);
  const where = and(eq(T.workspaceId, ctx.workspaceId), or(ilike(T.title, like), ilike(T.notes, like)));
  const [rows, [total]] = await Promise.all([
    ctx.db
      .select({
        id: T.id,
        title: T.title,
        dueDate: T.dueDate,
        dueTime: T.dueTime,
        done: sql<boolean>`${T.status} = 'done'`,
      })
      .from(T)
      .where(where)
      // Open tasks first, soonest due first; finished ones last.
      .orderBy(sql`${T.status} = 'done'`, sql`${T.dueDate} asc nulls last`, desc(T.updatedAt))
      .limit(PER_GROUP),
    ctx.db.select({ n: count() }).from(T).where(where),
  ]);
  return { items: rows, total: total?.n ?? 0 };
}

async function notes(ctx: Ctx, q: string) {
  const ts = tsQuery(q);
  if (!ts) return { items: [], total: 0 };
  const where = and(
    eq(N.workspaceId, ctx.workspaceId),
    sql`to_tsvector('simple', ${N.title} || ' ' || ${N.bodyText}) @@ to_tsquery('simple', ${ts})`,
  );
  const [rows, [total]] = await Promise.all([
    ctx.db
      .select({ id: N.id, title: N.title, bodyText: N.bodyText, updatedAt: N.updatedAt, locked: N.locked })
      .from(N)
      .where(where)
      .orderBy(desc(N.pinned), desc(N.updatedAt))
      .limit(PER_GROUP),
    ctx.db.select({ n: count() }).from(N).where(where),
  ]);
  return {
    items: rows.map(({ bodyText, ...r }) => ({ ...r, snippet: snippet(bodyText, q) })),
    total: total?.n ?? 0,
  };
}

async function diary(ctx: Ctx, q: string) {
  const ts = tsQuery(q);
  if (!ts) return { items: [], total: 0 };
  const where = and(
    eq(D.workspaceId, ctx.workspaceId),
    sql`to_tsvector('simple', ${D.bodyText}) @@ to_tsquery('simple', ${ts})`,
  );
  const [rows, [total]] = await Promise.all([
    ctx.db
      .select({ date: D.localDate, mood: D.mood, bodyText: D.bodyText })
      .from(D)
      .where(where)
      .orderBy(desc(D.localDate))
      .limit(PER_GROUP),
    ctx.db.select({ n: count() }).from(D).where(where),
  ]);
  return {
    items: rows.map(({ bodyText, ...r }) => ({ ...r, snippet: snippet(bodyText, q) })),
    total: total?.n ?? 0,
  };
}

async function money(ctx: Ctx, q: string) {
  const like = likeOf(q);
  const where = and(
    eq(X.workspaceId, ctx.workspaceId),
    isNull(X.deletedAt),
    or(ilike(X.payee, like), ilike(X.note, like)),
  );
  const [rows, [total]] = await Promise.all([
    ctx.db
      .select({ id: X.id, type: X.type, amount: X.amount, payee: X.payee, note: X.note, occurredOn: X.occurredOn })
      .from(X)
      .where(where)
      .orderBy(desc(X.occurredOn), desc(X.createdAt))
      .limit(PER_GROUP),
    ctx.db.select({ n: count() }).from(X).where(where),
  ]);
  return { items: rows, total: total?.n ?? 0 };
}

async function events(ctx: Ctx, q: string) {
  const like = likeOf(q);
  const where = and(
    eq(E.workspaceId, ctx.workspaceId),
    or(ilike(E.title, like), ilike(E.notes, like), ilike(E.location, like)),
  );
  const [rows, [total]] = await Promise.all([
    ctx.db
      .select({
        id: E.id,
        title: E.title,
        startDate: E.startDate,
        startTime: E.startTime,
        allDay: E.allDay,
        repeats: sql<boolean>`${E.recurrence} is not null`,
      })
      .from(E)
      .where(where)
      // Upcoming first (soonest), then past ones (latest first).
      .orderBy(
        sql`${E.startDate} < ${ctx.today}`,
        sql`case when ${E.startDate} >= ${ctx.today} then ${E.startDate} end asc`,
        desc(E.startDate),
      )
      .limit(PER_GROUP),
    ctx.db.select({ n: count() }).from(E).where(where),
  ]);
  return { items: rows, total: total?.n ?? 0 };
}

async function goals(ctx: Ctx, q: string) {
  const like = likeOf(q);
  const where = and(eq(G.workspaceId, ctx.workspaceId), or(ilike(G.title, like), ilike(G.why, like)));
  const [rows, [total]] = await Promise.all([
    ctx.db
      .select({ id: G.id, title: G.title, status: G.status, dueDate: G.dueDate })
      .from(G)
      .where(where)
      .orderBy(sql`${G.status} <> 'active'`, G.dueDate)
      .limit(PER_GROUP),
    ctx.db.select({ n: count() }).from(G).where(where),
  ]);
  return { items: rows, total: total?.n ?? 0 };
}

async function trackers(ctx: Ctx, q: string) {
  const where = and(eq(K.workspaceId, ctx.workspaceId), isNull(K.archivedAt), ilike(K.name, likeOf(q)));
  const [rows, [total]] = await Promise.all([
    ctx.db
      .select({ id: K.id, name: K.name, unit: K.unit, goalValue: K.goalValue, type: K.type })
      .from(K)
      .where(where)
      .orderBy(K.sortOrder, K.name)
      .limit(PER_GROUP),
    ctx.db.select({ n: count() }).from(K).where(where),
  ]);
  return { items: rows, total: total?.n ?? 0 };
}

/** Search the workspace. Diary and trackers are left out unless this is the caller's own personal workspace. */
export async function search(ctx: Ctx, q: string, opts: { personal: boolean }) {
  const [t, e, g, n, d, k, m] = await Promise.all([
    tasks(ctx, q),
    events(ctx, q),
    goals(ctx, q),
    notes(ctx, q),
    opts.personal ? diary(ctx, q) : null,
    opts.personal ? trackers(ctx, q) : null,
    money(ctx, q),
  ]);
  return { tasks: t, events: e, goals: g, notes: n, diary: d, trackers: k, money: m };
}

import { and, asc, desc, eq, gte, ilike, isNotNull, isNull, lte, ne, or, schema, sql } from "@gawi/db";
import type { TaskInput, TaskUpdate } from "@gawi/validation";
import { HTTPException } from "hono/http-exception";
import type { Ctx } from "../../lib/ctx.ts";
import { addDays } from "../../lib/dates.ts";
import { describeRule, isValidRule, nextOccurrence } from "../../lib/recurrence.ts";
import { isMember } from "../../lib/workspaces.ts";
import { awardXp, getProgress, revokeTodayXp, revokeXp, XP } from "../../lib/xp.ts";
import { deleteRemindersFor, moveTaskReminders } from "../reminders/service.ts";

const T = schema.tasks;
const L = schema.taskLists;

/* ---------- lists ---------- */
export async function listLists(ctx: Ctx) {
  const rows = await ctx.db
    .select({
      id: L.id,
      name: L.name,
      color: L.color,
      sortOrder: L.sortOrder,
      open: sql<number>`count(${T.id})::int`,
    })
    .from(L)
    .leftJoin(T, and(eq(T.listId, L.id), ne(T.status, "done")))
    .where(eq(L.workspaceId, ctx.workspaceId))
    .groupBy(L.id)
    .orderBy(asc(L.sortOrder), asc(L.createdAt));
  const [inbox] = await ctx.db
    .select({ n: sql<number>`count(*)::int` })
    .from(T)
    .where(and(eq(T.workspaceId, ctx.workspaceId), isNull(T.listId), ne(T.status, "done")));
  return { lists: rows, inboxOpen: inbox?.n ?? 0 };
}

export async function createList(ctx: Ctx, input: { name: string; color?: string }) {
  const [row] = await ctx.db
    .insert(L)
    .values({ ...input, workspaceId: ctx.workspaceId, createdBy: ctx.userId })
    .returning();
  return row!;
}

export async function updateList(ctx: Ctx, id: string, input: { name?: string; color?: string }) {
  const [row] = await ctx.db
    .update(L)
    .set(input)
    .where(and(eq(L.id, id), eq(L.workspaceId, ctx.workspaceId)))
    .returning();
  return row ?? null;
}

/** Deleting a list moves its tasks to the Inbox (FK on delete set null). */
export async function deleteList(ctx: Ctx, id: string) {
  const rows = await ctx.db
    .delete(L)
    .where(and(eq(L.id, id), eq(L.workspaceId, ctx.workspaceId)))
    .returning({ id: L.id });
  return rows.length > 0;
}

/* ---------- tasks ---------- */
async function checkRefs(ctx: Ctx, input: Pick<TaskInput, "listId" | "assigneeId" | "recurrence">) {
  if (input.listId) {
    const [l] = await ctx.db
      .select({ id: L.id })
      .from(L)
      .where(and(eq(L.id, input.listId), eq(L.workspaceId, ctx.workspaceId)));
    if (!l) throw new HTTPException(400, { message: "That list isn't in this workspace" });
  }
  if (input.assigneeId && !(await isMember(ctx.db, ctx.workspaceId, input.assigneeId)))
    throw new HTTPException(400, { message: "You can only assign tasks to members of this workspace" });
  if (input.recurrence && !isValidRule(input.recurrence))
    throw new HTTPException(400, { message: "That repeat rule isn't valid" });
}

const withRepeatText = <R extends { recurrence: string | null }>(r: R) => ({
  ...r,
  repeatText: r.recurrence ? describeRule(r.recurrence) : null,
});

export async function listTasks(ctx: Ctx, q: { view: string; list?: string; q?: string }) {
  const conds = [eq(T.workspaceId, ctx.workspaceId)];
  const open = ne(T.status, "done");
  if (q.view === "today") conds.push(open, isNotNull(T.dueDate), lte(T.dueDate, ctx.today));
  else if (q.view === "upcoming") conds.push(open, isNotNull(T.dueDate), gte(T.dueDate, addDays(ctx.today, 1)));
  else if (q.view === "inbox") conds.push(open, isNull(T.listId));
  else if (q.view === "completed") conds.push(eq(T.status, "done"));
  if (q.list) conds.push(eq(T.listId, q.list));
  if (q.q) {
    const like = `%${q.q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
    conds.push(or(ilike(T.title, like), ilike(T.notes, like))!);
  }
  const rows = await ctx.db
    .select()
    .from(T)
    .where(and(...conds))
    .orderBy(
      ...(q.view === "completed"
        ? [desc(T.completedAt)]
        : [
            sql`${T.dueDate} asc nulls last`,
            sql`${T.dueTime} asc nulls last`,
            sql`case when ${T.priority} = 0 then 9 else ${T.priority} end`,
            asc(T.createdAt),
          ]),
    )
    .limit(q.view === "completed" ? 200 : 500);
  return rows.map(withRepeatText);
}

export async function getTask(ctx: Ctx, id: string) {
  const [row] = await ctx.db
    .select()
    .from(T)
    .where(and(eq(T.id, id), eq(T.workspaceId, ctx.workspaceId)));
  return row ?? null;
}

export async function createTask(ctx: Ctx, input: TaskInput) {
  await checkRefs(ctx, input);
  const [row] = await ctx.db
    .insert(T)
    .values({
      ...input,
      // A repeating task needs a first date.
      dueDate: input.dueDate ?? (input.recurrence ? ctx.today : null),
      workspaceId: ctx.workspaceId,
      createdBy: ctx.userId,
    })
    .returning();
  return withRepeatText(row!);
}

type TaskRow = NonNullable<Awaited<ReturnType<typeof getTask>>>;

export async function updateTask(ctx: Ctx, task: TaskRow, patch: TaskUpdate) {
  await checkRefs(ctx, patch);
  const { status, ...rest } = patch;
  return ctx.db.transaction(async (tx) => {
    const tctx = { ...ctx, db: tx as unknown as Ctx["db"] };
    const set: Partial<typeof T.$inferInsert> = { ...rest };
    let xp = 0;
    let next: TaskRow | null = null;
    if (status && status !== task.status) {
      set.status = status;
      if (status === "done") {
        set.completedAt = new Date();
        set.completedBy = ctx.userId;
        const rule0 = rest.recurrence !== undefined ? rest.recurrence : task.recurrence;
        const due0 = rest.dueDate !== undefined ? rest.dueDate : task.dueDate;
        // Ticking off future repeats ahead of time would be endless XP; those count when they're due.
        const earns = !(rule0 && due0 && due0 > ctx.today);
        if (
          earns &&
          (await awardXp(tx, {
            userId: ctx.userId,
            amount: XP.task,
            sourceType: "task_done",
            sourceId: task.id,
            localDate: ctx.today,
          }))
        )
          xp += XP.task;
        const rule = rest.recurrence !== undefined ? rest.recurrence : task.recurrence;
        if (rule) {
          const from = (rest.dueDate !== undefined ? rest.dueDate : task.dueDate) ?? ctx.today;
          // biome-ignore lint/complexity/useMathMinMax: these are ISO date strings, not numbers
          const nextDue = nextOccurrence(rule, from < ctx.today ? ctx.today : from);
          if (nextDue) {
            const [n] = await tx
              .insert(T)
              .values({
                workspaceId: task.workspaceId,
                createdBy: ctx.userId,
                listId: rest.listId !== undefined ? rest.listId : task.listId,
                title: rest.title ?? task.title,
                notes: rest.notes !== undefined ? rest.notes : task.notes,
                dueDate: nextDue,
                dueTime: rest.dueTime !== undefined ? rest.dueTime : task.dueTime,
                priority: rest.priority ?? task.priority,
                assigneeId: rest.assigneeId !== undefined ? rest.assigneeId : task.assigneeId,
                recurrence: rule,
                subtasks: (rest.subtasks ?? task.subtasks).map((s) => ({ ...s, done: false })),
              })
              .returning();
            next = n!;
            set.spawnedTaskId = n!.id;
            await moveTaskReminders(tx, [task.id], n!.id);
          }
        }
      } else if (task.status === "done") {
        if (task.completedBy && task.completedBy !== ctx.userId && !ctx.isAdmin)
          throw new HTTPException(403, { message: "Only the person who finished this task can reopen it" });
        // Undo: take the XP back and remove the next occurrence if it hasn't been touched.
        set.completedAt = null;
        set.completedBy = null;
        set.spawnedTaskId = null;
        xp -= await revokeXp(tx, task.completedBy ?? ctx.userId, "task_done", task.id);
        if (task.spawnedTaskId) {
          const gone = await tx
            .delete(T)
            .where(and(eq(T.id, task.spawnedTaskId), eq(T.workspaceId, ctx.workspaceId), ne(T.status, "done")))
            .returning({ id: T.id });
          await moveTaskReminders(
            tx,
            gone.map((g) => g.id),
            task.id,
          );
        }
      }
    }
    const [row] = await tx
      .update(T)
      .set(set)
      .where(and(eq(T.id, task.id), eq(T.workspaceId, ctx.workspaceId)))
      .returning();
    const progress = xp !== 0 ? await getProgress(tctx.db, ctx.userId, ctx.today) : null;
    return { task: withRepeatText(row!), next: next ? withRepeatText(next) : null, xp, progress };
  });
}

export async function deleteTask(ctx: Ctx, id: string) {
  return ctx.db.transaction(async (tx) => {
    const [task] = await tx
      .select({ status: T.status, completedBy: T.completedBy })
      .from(T)
      .where(and(eq(T.id, id), eq(T.workspaceId, ctx.workspaceId)));
    if (!task) return false;
    // Same rule as reopening: someone else's finished task (and its XP) is theirs or an admin's to remove.
    if (task.status === "done" && task.completedBy && task.completedBy !== ctx.userId && !ctx.isAdmin)
      throw new HTTPException(403, { message: "Only the person who finished this task can delete it" });
    const rows = await tx
      .delete(T)
      .where(and(eq(T.id, id), eq(T.workspaceId, ctx.workspaceId)))
      .returning({ id: T.id });
    if (rows.length > 0) {
      await revokeTodayXp(tx, "task_done", [id], ctx.today);
      await deleteRemindersFor(tx, "task", [id]);
    }
    return rows.length > 0;
  });
}

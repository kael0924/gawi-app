// Year goals (PLAN §7): a goal is a checklist of steps. Manual steps are ticked by hand; linked steps follow a
// tracker or a savings goal and tick themselves once the number is reached, then stay ticked (a milestone reached
// is reached). Whether a goal is done is always derived from its steps by `reconcile`, so the finishing bonus is
// awarded and taken back in one place.
import { and, asc, desc, eq, gte, inArray, isNull, or, schema, sql } from "@gawi/db";
import {
  bonusSize,
  GOAL_BONUS,
  GOAL_BONUS_WAIT_DAYS,
  GOAL_MAX_PER_YEAR,
  GOAL_MAX_STEPS,
  GOAL_STEP_XP,
  type GoalInput,
  type GoalLinkType,
  type GoalSize,
  type GoalStepInput,
} from "@gawi/validation";
import { HTTPException } from "hono/http-exception";
import type { Ctx } from "../../lib/ctx.ts";
import { addDays, localDateOf } from "../../lib/dates.ts";
import { awardXp, getProgress, revokeXp } from "../../lib/xp.ts";
import { listDebts, listLoans, listSavings } from "../money/plans.ts";
import { assertCanChange } from "../money/service.ts";
import { dayValue } from "../trackers/logic.ts";

const G = schema.goals;
const S = schema.goalSteps;
const TD = schema.trackerDefinitions;
const TE = schema.trackerEntries;
const U = schema.user;
const X = schema.xpEvents;

type Goal = typeof G.$inferSelect;
type Step = typeof S.$inferSelect;
type Link = {
  kind: "tracker" | "savings" | "loan" | "debt";
  name: string;
  /** Tracker unit; "PHP" for savings (values in centavos). */
  unit: string;
  /** "sum" trackers count the total since the goal started; others compare the latest value. */
  /** payoff: `current` is what's left, and the step ticks when it reaches zero. */
  mode: "latest" | "total" | "saved" | "payoff";
  direction: "increase" | "decrease";
  current: number | null;
};

const bad = (message: string) => new HTTPException(400, { message });

/** How a debt reads in a goal: "Mommy (you owe)" / "Ate (owes you)". */
const debtName = (d: { person: string; direction: "they_owe" | "i_owe" }) =>
  `${d.person} (${d.direction === "i_owe" ? "you owe" : "owes you"})`;

/* ---------- links ---------- */

/** Things a step can follow in this workspace. Trackers only exist in personal workspaces. */
export async function linkOptions(ctx: Ctx) {
  const [trackers, savings] = await Promise.all([
    ctx.db
      .select({
        id: TD.id,
        name: TD.name,
        unit: TD.unit,
        type: TD.type,
        aggregation: TD.aggregation,
        direction: TD.direction,
      })
      .from(TD)
      .where(and(eq(TD.workspaceId, ctx.workspaceId), isNull(TD.archivedAt)))
      .orderBy(asc(TD.sortOrder), asc(TD.createdAt)),
    listSavings(ctx),
  ]);
  const [loans, debts] = await Promise.all([listLoans(ctx), listDebts(ctx)]);
  return {
    trackers: trackers.map((t) => ({
      id: t.id,
      name: t.name,
      unit: t.unit,
      type: t.type,
      mode: t.aggregation === "sum" ? ("total" as const) : ("latest" as const),
      direction: t.aggregation === "sum" ? "increase" : t.direction,
    })),
    savings: savings.map((s) => ({ id: s.id, name: s.name, saved: s.saved, target: s.target })),
    loans: loans.filter((l) => l.next).map((l) => ({ id: l.id, name: l.name, left: l.remaining })),
    debts: debts.filter((d) => !d.settled).map((d) => ({ id: d.id, name: debtName(d), left: d.left })),
  };
}

/** Checks a link points at something in this workspace and converts the target to stored units. */
async function checkLink(ctx: Ctx, link: GoalStepInput["link"]) {
  if (!link) return { linkType: null, linkId: null, targetValue: null };
  if (link.type === "tracker") {
    const [t] = await ctx.db
      .select({ type: TD.type })
      .from(TD)
      .where(and(eq(TD.id, link.id), eq(TD.workspaceId, ctx.workspaceId), isNull(TD.archivedAt)));
    if (!t) throw bad("That tracker isn't in this workspace");
    if (t.type === "rating" && (link.target < 1 || link.target > 10)) throw bad("A skill target is from 1 to 10");
    return { linkType: "tracker", linkId: link.id, targetValue: link.target };
  }
  if (link.type === "loan" || link.type === "debt") {
    const list = link.type === "loan" ? await listLoans(ctx, link.id) : await listDebts(ctx);
    if (!list.some((x) => x.id === link.id)) throw bad(`That ${link.type} isn't in this workspace`);
    // It ticks when nothing is left, so the target is always zero.
    return { linkType: link.type, linkId: link.id, targetValue: 0 };
  }
  const [s] = await ctx.db
    .select({ id: schema.moneySavingsGoals.id })
    .from(schema.moneySavingsGoals)
    .where(
      and(
        eq(schema.moneySavingsGoals.id, link.id),
        eq(schema.moneySavingsGoals.workspaceId, ctx.workspaceId),
        isNull(schema.moneySavingsGoals.archivedAt),
      ),
    );
  if (!s) throw bad("That savings goal isn't in this workspace");
  if (link.target <= 0) throw bad("Set an amount above zero");
  return { linkType: "savings", linkId: link.id, targetValue: Math.round(link.target * 100) };
}

/** Current values for linked steps, keyed by step id. Missing link (deleted tracker) → no entry. */
async function linkValues(ctx: Ctx, goals: Pick<Goal, "id" | "startDate">[], steps: Step[]) {
  const out = new Map<string, Link>();
  const start = new Map(goals.map((g) => [g.id, g.startDate]));
  const trackerIds = [...new Set(steps.filter((s) => s.linkType === "tracker").map((s) => s.linkId!))];
  const hasSavings = steps.some((s) => s.linkType === "savings");
  const [loans, debts] = await Promise.all([
    steps.some((s) => s.linkType === "loan") ? listLoans(ctx) : Promise.resolve([]),
    steps.some((s) => s.linkType === "debt") ? listDebts(ctx) : Promise.resolve([]),
  ]);
  const [defs, savings] = await Promise.all([
    trackerIds.length
      ? ctx.db
          .select()
          .from(TD)
          .where(and(inArray(TD.id, trackerIds), eq(TD.workspaceId, ctx.workspaceId)))
      : Promise.resolve([]),
    hasSavings ? listSavings(ctx) : Promise.resolve([]),
  ]);
  const defMap = new Map(defs.map((d) => [d.id, d]));
  const latestCache = new Map<string, number | null>();
  const totalCache = new Map<string, number>();
  for (const s of steps) {
    if (s.linkType === "savings") {
      const sg = savings.find((x) => x.id === s.linkId);
      if (sg)
        out.set(s.id, {
          kind: "savings",
          name: sg.name,
          unit: "PHP",
          mode: "saved",
          direction: "increase",
          current: sg.saved,
        });
      continue;
    }
    if (s.linkType === "loan" || s.linkType === "debt") {
      const x = s.linkType === "loan" ? loans.find((l) => l.id === s.linkId) : debts.find((d) => d.id === s.linkId);
      if (x)
        out.set(s.id, {
          kind: s.linkType,
          name: "remaining" in x ? x.name : debtName(x),
          unit: "PHP",
          mode: "payoff",
          direction: "decrease",
          current: "remaining" in x ? x.remaining : x.left,
        });
      continue;
    }
    if (s.linkType !== "tracker") continue;
    const d = defMap.get(s.linkId!);
    if (!d) continue;
    let current: number | null;
    if (d.aggregation === "sum") {
      const from = start.get(s.goalId)!;
      const key = `${d.id}:${from}`;
      if (!totalCache.has(key)) {
        const [r] = await ctx.db
          .select({ total: sql<number>`coalesce(sum(${TE.value}), 0)::float8` })
          .from(TE)
          .where(and(eq(TE.trackerId, d.id), gte(TE.localDate, from)));
        totalCache.set(key, r?.total ?? 0);
      }
      current = totalCache.get(key)!;
    } else {
      if (!latestCache.has(d.id)) {
        const [last] = await ctx.db
          .select({ day: TE.localDate })
          .from(TE)
          .where(eq(TE.trackerId, d.id))
          .orderBy(desc(TE.localDate))
          .limit(1);
        const entries = last
          ? await ctx.db
              .select({ value: TE.value, occurredAt: TE.occurredAt, localDate: TE.localDate })
              .from(TE)
              .where(and(eq(TE.trackerId, d.id), eq(TE.localDate, last.day)))
          : [];
        latestCache.set(d.id, dayValue(d, entries));
      }
      current = latestCache.get(d.id)!;
    }
    out.set(s.id, {
      kind: "tracker",
      name: d.name,
      unit: d.unit,
      mode: d.aggregation === "sum" ? "total" : "latest",
      direction: d.aggregation === "sum" ? "increase" : (d.direction as Link["direction"]),
      current,
    });
  }
  return out;
}

const met = (l: Link | undefined, target: number | null) =>
  !!l &&
  l.current !== null &&
  target !== null &&
  (l.direction === "decrease" ? l.current <= target : l.current >= target);

/* ---------- reconcile: done-ness and the finishing bonus ---------- */

const createdOn = (ctx: Ctx, g: Goal) => localDateOf(g.createdAt, ctx.tz);
const bonusDay = (ctx: Ctx, g: Goal) => addDays(createdOn(ctx, g), GOAL_BONUS_WAIT_DAYS);

/** Returns the XP change for the current user. Paused and dropped goals are left alone. */
async function reconcile(ctx: Ctx, goalId: string) {
  const [g] = await ctx.db.select().from(G).where(eq(G.id, goalId)).for("update");
  if (!g || g.status === "paused" || g.status === "dropped") return 0;
  const steps = await ctx.db.select().from(S).where(eq(S.goalId, g.id));
  const allDone = steps.length > 0 && steps.every((s) => s.doneAt);
  let xp = 0;
  if (allDone && g.status !== "done") {
    const last = steps.reduce((a, b) => (a.doneAt! > b.doneAt! ? a : b));
    await ctx.db.update(G).set({ status: "done", statusOn: last.doneOn, doneBy: last.doneBy }).where(eq(G.id, g.id));
    g.status = "done";
    g.doneBy = last.doneBy;
  } else if (!allDone && g.status === "done") {
    if (g.doneBy) {
      const back = await revokeXp(ctx.db, g.doneBy, "goal_done", g.id);
      if (g.doneBy === ctx.userId) xp -= back;
    }
    await ctx.db.update(G).set({ status: "active", statusOn: null, doneBy: null }).where(eq(G.id, g.id));
    return xp;
  }
  // The bonus waits until the goal is a week old, so it's paid on a later visit if it finished sooner.
  if (g.status === "done" && g.doneBy && ctx.today >= bonusDay(ctx, g)) {
    const amount = GOAL_BONUS[bonusSize(g.size as GoalSize, steps.length)];
    if (
      await awardXp(ctx.db, { userId: g.doneBy, amount, sourceType: "goal_done", sourceId: g.id, localDate: ctx.today })
    )
      if (g.doneBy === ctx.userId) xp += amount;
  }
  return xp;
}

/**
 * Ticks linked steps whose number is reached, on active goals, then reconciles the goals it touched and any
 * finished goal whose bonus has come due. Idempotent: safe to call on every read and after every log.
 */
export async function syncGoals(ctx: Ctx, opts: { goalIds?: string[] } = {}) {
  return ctx.db.transaction(async (tx) => {
    const t = { ...ctx, db: tx as unknown as Ctx["db"] };
    const goals = await t.db
      .select()
      .from(G)
      .where(
        and(
          eq(G.workspaceId, ctx.workspaceId),
          inArray(G.status, ["active", "done"]),
          opts.goalIds ? inArray(G.id, opts.goalIds) : undefined,
        ),
      );
    if (!goals.length) return 0;
    const activeIds = goals.filter((g) => g.status === "active").map((g) => g.id);
    const open = activeIds.length
      ? await t.db
          .select()
          .from(S)
          .where(and(inArray(S.goalId, activeIds), isNull(S.doneAt), sql`${S.linkType} is not null`))
      : [];
    const values = open.length ? await linkValues(t, goals, open) : new Map<string, Link>();
    const byId = new Map(goals.map((g) => [g.id, g]));
    const touched = new Set<string>();
    let xp = 0;
    for (const s of open) {
      if (!met(values.get(s.id), s.targetValue)) continue;
      const owner = byId.get(s.goalId)!.createdBy;
      const [row] = await t.db
        .update(S)
        .set({ doneAt: new Date(), doneOn: ctx.today, doneBy: owner, auto: true })
        .where(and(eq(S.id, s.id), isNull(S.doneAt)))
        .returning({ id: S.id });
      if (!row) continue;
      touched.add(s.goalId);
      if (
        await awardXp(t.db, {
          userId: owner,
          amount: GOAL_STEP_XP,
          sourceType: "goal_step",
          sourceId: s.id,
          localDate: ctx.today,
        })
      )
        if (owner === ctx.userId) xp += GOAL_STEP_XP;
    }
    for (const g of goals) if (g.status === "done" && ctx.today >= bonusDay(ctx, g)) touched.add(g.id);
    for (const id of touched) xp += await reconcile(t, id);
    return xp;
  });
}

/* ---------- views ---------- */

async function view(ctx: Ctx, goals: Goal[]) {
  if (!goals.length) return [];
  const steps = await ctx.db
    .select()
    .from(S)
    .where(
      inArray(
        S.goalId,
        goals.map((g) => g.id),
      ),
    )
    .orderBy(asc(S.sortOrder), asc(S.createdAt));
  const [values, xpRows, people] = await Promise.all([
    linkValues(
      ctx,
      goals,
      steps.filter((s) => s.linkType),
    ),
    ctx.db
      .select({ sourceType: X.sourceType, sourceId: X.sourceId, amount: X.amount, localDate: X.localDate })
      .from(X)
      .where(
        or(
          and(
            eq(X.sourceType, "goal_done"),
            inArray(
              X.sourceId,
              goals.map((g) => g.id),
            ),
          ),
          steps.length
            ? and(
                eq(X.sourceType, "goal_step"),
                inArray(
                  X.sourceId,
                  steps.map((s) => s.id),
                ),
              )
            : undefined,
        ),
      ),
    ctx.db
      .select({ id: U.id, name: U.name })
      .from(U)
      .where(
        inArray(U.id, [...new Set(steps.map((s) => s.doneBy).filter((x): x is string => !!x))].concat(ctx.userId)),
      ),
  ]);
  const name = new Map(people.map((p) => [p.id, p.name]));
  const xpBy = new Map(xpRows.map((r) => [`${r.sourceType}:${r.sourceId}`, r]));
  return goals.map((g) => {
    const own = steps.filter((s) => s.goalId === g.id);
    const done = own.filter((s) => s.doneAt).length;
    const paid = xpBy.get(`goal_done:${g.id}`);
    const pays = bonusSize(g.size as GoalSize, own.length);
    const earned = own.reduce((n, s) => n + (xpBy.get(`goal_step:${s.id}`)?.amount ?? 0), 0) + (paid?.amount ?? 0);
    return {
      id: g.id,
      title: g.title,
      why: g.why,
      size: g.size as GoalSize,
      startDate: g.startDate,
      dueDate: g.dueDate,
      status: g.status as "active" | "done" | "paused" | "dropped",
      statusOn: g.statusOn,
      createdOn: createdOn(ctx, g),
      createdBy: g.createdBy,
      mine: g.createdBy === ctx.userId,
      done,
      total: own.length,
      xpEarned: earned,
      bonus: {
        size: pays,
        amount: GOAL_BONUS[pays],
        paidOn: paid?.localDate ?? null,
        /** Set while a finished goal waits out its first week. */
        dueOn: g.status === "done" && !paid ? bonusDay(ctx, g) : null,
      },
      steps: own.map((s) => {
        const l = s.linkType ? values.get(s.id) : undefined;
        return {
          id: s.id,
          title: s.title,
          dueDate: s.dueDate,
          doneOn: s.doneOn,
          done: !!s.doneAt,
          auto: s.auto,
          doneBy: s.doneBy ? { id: s.doneBy, name: name.get(s.doneBy) ?? "Someone" } : null,
          xp: xpBy.get(`goal_step:${s.id}`)?.amount ?? 0,
          link: s.linkType
            ? l
              ? {
                  type: s.linkType as GoalLinkType,
                  id: s.linkId!,
                  target: s.targetValue!,
                  ...l,
                  met: met(l, s.targetValue),
                }
              : {
                  type: s.linkType as GoalLinkType,
                  id: s.linkId!,
                  target: s.targetValue!,
                  missing: true as const,
                }
            : null,
        };
      }),
    };
  });
}
export type GoalView = Awaited<ReturnType<typeof view>>[number];

const yearOf = (d: string) => Number(d.slice(0, 4));

export async function listGoals(ctx: Ctx, year?: number) {
  await syncGoals(ctx);
  const y = year ?? yearOf(ctx.today);
  const [years, goals] = await Promise.all([
    ctx.db
      .selectDistinct({ y: sql<number>`extract(year from ${G.dueDate})::int` })
      .from(G)
      .where(eq(G.workspaceId, ctx.workspaceId)),
    ctx.db
      .select()
      .from(G)
      .where(and(eq(G.workspaceId, ctx.workspaceId), sql`extract(year from ${G.dueDate}) = ${y}`))
      .orderBy(asc(G.dueDate), asc(G.createdAt)),
  ]);
  const all = [...new Set([...years.map((r) => r.y), yearOf(ctx.today), y])].sort();
  return { year: y, years: all, goals: await view(ctx, goals) };
}

async function getGoal(ctx: Ctx, id: string) {
  const [g] = await ctx.db
    .select()
    .from(G)
    .where(and(eq(G.id, id), eq(G.workspaceId, ctx.workspaceId)));
  return g ?? null;
}

export async function goalDetail(ctx: Ctx, id: string) {
  if (!(await getGoal(ctx, id))) return null;
  await syncGoals(ctx, { goalIds: [id] });
  const g = (await getGoal(ctx, id))!;
  const [v] = await view(ctx, [g]);
  // History is derived from the rows: created, each step done, finished, bonus.
  const activity = [
    { on: v!.createdOn, text: `Goal created, size ${v!.size[0]!.toUpperCase()}${v!.size.slice(1)}` },
    ...v!.steps
      .filter((s) => s.done && s.doneOn)
      .map((s) => ({
        on: s.doneOn!,
        text: `${s.title} ${s.auto ? "ticked itself" : s.doneBy && s.doneBy.id !== ctx.userId ? `ticked by ${s.doneBy.name}` : "ticked"}${s.xp ? ` · +${s.xp} XP` : ""}`,
      })),
    ...(v!.status === "done" && v!.statusOn ? [{ on: v!.statusOn, text: "Goal finished" }] : []),
    ...(v!.bonus.paidOn ? [{ on: v!.bonus.paidOn, text: `Finishing bonus · +${v!.bonus.amount} XP` }] : []),
    ...((v!.status === "paused" || v!.status === "dropped") && v!.statusOn
      ? [{ on: v!.statusOn, text: v!.status === "paused" ? "Paused" : "Dropped" }]
      : []),
  ].sort((a, b) => (a.on < b.on ? 1 : a.on > b.on ? -1 : 0));
  return { ...v!, activity };
}

/* ---------- writes ---------- */

const withProgress = async (ctx: Ctx, xp: number) => ({
  xp,
  progress: xp !== 0 ? await getProgress(ctx.db, ctx.userId, ctx.today) : null,
});

export async function createGoal(ctx: Ctx, input: GoalInput) {
  const startDate = input.startDate ?? ctx.today;
  if (input.dueDate < startDate) throw bad("The due date is before the start");
  const [n] = await ctx.db
    .select({ n: sql<number>`count(*)::int` })
    .from(G)
    .where(and(eq(G.workspaceId, ctx.workspaceId), sql`extract(year from ${G.dueDate}) = ${yearOf(input.dueDate)}`));
  if ((n?.n ?? 0) >= GOAL_MAX_PER_YEAR) throw bad(`Up to ${GOAL_MAX_PER_YEAR} goals a year. Drop or delete one first.`);
  const links = await Promise.all(input.steps.map((s) => checkLink(ctx, s.link)));
  const id = await ctx.db.transaction(async (tx) => {
    const [g] = await tx
      .insert(G)
      .values({
        workspaceId: ctx.workspaceId,
        createdBy: ctx.userId,
        title: input.title,
        why: input.why || null,
        size: input.size,
        startDate,
        dueDate: input.dueDate,
      })
      .returning({ id: G.id });
    await tx.insert(S).values(
      input.steps.map((s, i) => ({
        workspaceId: ctx.workspaceId,
        goalId: g!.id,
        title: s.title,
        dueDate: s.dueDate ?? null,
        sortOrder: i,
        ...links[i]!,
      })),
    );
    return g!.id;
  });
  const xp = await syncGoals(ctx, { goalIds: [id] });
  return { goal: (await goalDetail(ctx, id))!, ...(await withProgress(ctx, xp)) };
}

export async function updateGoal(
  ctx: Ctx,
  id: string,
  patch: Partial<{
    title: string;
    why: string | null;
    size: GoalSize;
    dueDate: string;
    status: "active" | "paused" | "dropped";
  }>,
) {
  const g = await getGoal(ctx, id);
  if (!g) return null;
  if (patch.status && g.status === "done") throw bad("This goal is finished. Untick a step to reopen it.");
  if (patch.dueDate && patch.dueDate < g.startDate) throw bad("The due date is before the start");
  const xp = await ctx.db.transaction(async (tx) => {
    const t = { ...ctx, db: tx as unknown as Ctx["db"] };
    const set: Partial<typeof G.$inferInsert> = {};
    if (patch.title !== undefined) set.title = patch.title;
    if (patch.why !== undefined) set.why = patch.why || null;
    if (patch.dueDate !== undefined) set.dueDate = patch.dueDate;
    let delta = 0;
    if (patch.size !== undefined && patch.size !== g.size) {
      // A new size re-pays the bonus; taking back another person's bonus needs them, the creator or an admin.
      const [locked] = await t.db.select().from(G).where(eq(G.id, id)).for("update");
      assertCanReopen(ctx, locked!);
      g.status = locked!.status;
      g.doneBy = locked!.doneBy;
      set.size = patch.size;
      // The bonus follows the size: take the old one back; reconcile pays the new one.
      if (g.status === "done" && g.doneBy) {
        const back = await revokeXp(t.db, g.doneBy, "goal_done", g.id);
        if (g.doneBy === ctx.userId) delta -= back;
      }
    }
    if (patch.status !== undefined && patch.status !== g.status) {
      set.status = patch.status;
      set.statusOn = patch.status === "active" ? null : ctx.today;
    }
    if (Object.keys(set).length) await t.db.update(G).set(set).where(eq(G.id, id));
    return delta + (await reconcile(t, id));
  });
  const more = await syncGoals(ctx, { goalIds: [id] });
  return { goal: (await goalDetail(ctx, id))!, ...(await withProgress(ctx, xp + more)) };
}

/** Deleting takes back the XP the goal earned, so make → tick → delete can't be repeated. */
export async function deleteGoal(ctx: Ctx, id: string) {
  const g = await getGoal(ctx, id);
  if (!g) return null;
  assertCanChange(ctx, g.createdBy);
  const xp = await ctx.db.transaction(async (tx) => {
    const db = tx as unknown as Ctx["db"];
    const steps = await db.select({ id: S.id, doneBy: S.doneBy }).from(S).where(eq(S.goalId, id));
    let delta = 0;
    for (const s of steps)
      if (s.doneBy) {
        const back = await revokeXp(db, s.doneBy, "goal_step", s.id);
        if (s.doneBy === ctx.userId) delta -= back;
      }
    if (g.doneBy) {
      const back = await revokeXp(db, g.doneBy, "goal_done", g.id);
      if (g.doneBy === ctx.userId) delta -= back;
    }
    await db.delete(G).where(eq(G.id, id));
    return delta;
  });
  return withProgress(ctx, xp);
}

/**
 * Reopening a finished goal takes the finishing bonus from whoever finished it. In a shared workspace only they,
 * the goal's creator or an admin may do that. Run on the goal row locked FOR UPDATE.
 */
function assertCanReopen(ctx: Ctx, g: Pick<Goal, "status" | "doneBy" | "createdBy">) {
  if (g.status === "done" && g.doneBy && g.doneBy !== ctx.userId && g.createdBy !== ctx.userId && !ctx.isAdmin)
    throw new HTTPException(403, {
      message: "Someone else finished this goal. Only they, its creator or an admin can reopen it.",
    });
}

async function editable(ctx: Ctx, goalId: string) {
  const g = await getGoal(ctx, goalId);
  if (!g) return null;
  if (g.status === "paused" || g.status === "dropped")
    throw new HTTPException(409, { message: "Resume the goal first" });
  return g;
}

export async function addStep(ctx: Ctx, goalId: string, input: GoalStepInput) {
  const g = await editable(ctx, goalId);
  if (!g) return null;
  const link = await checkLink(ctx, input.link);
  const xp = await ctx.db.transaction(async (tx) => {
    const t = { ...ctx, db: tx as unknown as Ctx["db"] };
    const [locked] = await t.db.select().from(G).where(eq(G.id, goalId)).for("update");
    assertCanReopen(ctx, locked!);
    const [n] = await t.db
      .select({ n: sql<number>`count(*)::int`, max: sql<number>`coalesce(max(${S.sortOrder}), -1)::int` })
      .from(S)
      .where(eq(S.goalId, goalId));
    if ((n?.n ?? 0) >= GOAL_MAX_STEPS) throw bad(`A goal can have up to ${GOAL_MAX_STEPS} steps`);
    await t.db.insert(S).values({
      workspaceId: ctx.workspaceId,
      goalId,
      title: input.title,
      dueDate: input.dueDate ?? null,
      sortOrder: (n?.max ?? -1) + 1,
      ...link,
    });
    return reconcile(t, goalId);
  });
  const more = await syncGoals(ctx, { goalIds: [goalId] });
  return { goal: (await goalDetail(ctx, goalId))!, ...(await withProgress(ctx, xp + more)) };
}

export async function updateStep(
  ctx: Ctx,
  goalId: string,
  stepId: string,
  patch: Partial<{ title: string; dueDate: string | null; link: GoalStepInput["link"]; done: boolean }>,
) {
  const g = await editable(ctx, goalId);
  if (!g) return null;
  const link = patch.link !== undefined ? await checkLink(ctx, patch.link) : undefined;
  const xp = await ctx.db.transaction(async (tx) => {
    const t = { ...ctx, db: tx as unknown as Ctx["db"] };
    const [locked] = await t.db.select().from(G).where(eq(G.id, goalId)).for("update");
    const [s] = await t.db
      .select()
      .from(S)
      .where(and(eq(S.id, stepId), eq(S.goalId, goalId)))
      .for("update");
    if (!s) return null;
    const set: Partial<typeof S.$inferInsert> = {};
    if (patch.title !== undefined) set.title = patch.title;
    if (patch.dueDate !== undefined) set.dueDate = patch.dueDate;
    let delta = 0;
    const takeBack = async () => {
      // Unticking someone else's step takes their XP: only they, the goal's creator or an admin may.
      if (s.doneAt && s.doneBy && s.doneBy !== ctx.userId && g.createdBy !== ctx.userId && !ctx.isAdmin)
        throw new HTTPException(403, {
          message: "Only the person who ticked this, the goal's creator or an admin can undo it",
        });
      if (s.doneAt) assertCanReopen(ctx, locked!);
      if (s.doneAt && s.doneBy) {
        const back = await revokeXp(t.db, s.doneBy, "goal_step", s.id);
        if (s.doneBy === ctx.userId) delta -= back;
      }
      Object.assign(set, { doneAt: null, doneOn: null, doneBy: null, auto: false });
    };
    const linkChanged =
      link !== undefined &&
      (link.linkType !== s.linkType || link.linkId !== s.linkId || link.targetValue !== s.targetValue);
    if (linkChanged) {
      // A new number to follow starts the step over; the sync below ticks it again if it's already reached.
      Object.assign(set, link);
      await takeBack();
    }
    if (patch.done !== undefined && !linkChanged) {
      const linked = s.linkType && (await linkValues(t, [g], [s])).has(s.id);
      if (linked)
        throw bad("This step follows a number and ticks itself. Change or remove its link to tick it by hand.");
      if (patch.done && !s.doneAt) {
        Object.assign(set, { doneAt: new Date(), doneOn: ctx.today, doneBy: ctx.userId, auto: false });
        if (
          await awardXp(t.db, {
            userId: ctx.userId,
            amount: GOAL_STEP_XP,
            sourceType: "goal_step",
            sourceId: s.id,
            localDate: ctx.today,
          })
        )
          delta += GOAL_STEP_XP;
      } else if (!patch.done && s.doneAt) await takeBack();
    }
    if (Object.keys(set).length) await t.db.update(S).set(set).where(eq(S.id, s.id));
    return delta + (await reconcile(t, goalId));
  });
  if (xp === null) return null;
  const more = await syncGoals(ctx, { goalIds: [goalId] });
  return { goal: (await goalDetail(ctx, goalId))!, ...(await withProgress(ctx, xp + more)) };
}

export async function deleteStep(ctx: Ctx, goalId: string, stepId: string) {
  const g = await editable(ctx, goalId);
  if (!g) return null;
  // Removing a step can take XP from whoever ticked it, like deleting the goal.
  assertCanChange(ctx, g.createdBy);
  const xp = await ctx.db.transaction(async (tx) => {
    const t = { ...ctx, db: tx as unknown as Ctx["db"] };
    await t.db.select({ id: G.id }).from(G).where(eq(G.id, goalId)).for("update");
    const steps = await t.db.select().from(S).where(eq(S.goalId, goalId));
    const s = steps.find((x) => x.id === stepId);
    if (!s) return null;
    if (steps.length === 1) throw bad("A goal needs at least one step. Delete the goal instead.");
    let delta = 0;
    if (s.doneBy) {
      const back = await revokeXp(t.db, s.doneBy, "goal_step", s.id);
      if (s.doneBy === ctx.userId) delta -= back;
    }
    await t.db.delete(S).where(eq(S.id, s.id));
    return delta + (await reconcile(t, goalId));
  });
  if (xp === null) return null;
  return { goal: (await goalDetail(ctx, goalId))!, ...(await withProgress(ctx, xp)) };
}

export async function reorderSteps(ctx: Ctx, goalId: string, ids: string[]) {
  const g = await getGoal(ctx, goalId);
  if (!g) return null;
  const steps = await ctx.db.select({ id: S.id }).from(S).where(eq(S.goalId, goalId));
  const have = new Set(steps.map((s) => s.id));
  if (ids.length !== have.size || !ids.every((id) => have.has(id))) throw bad("List every step of this goal once");
  await ctx.db.transaction(async (tx) => {
    for (const [i, id] of ids.entries()) await tx.update(S).set({ sortOrder: i }).where(eq(S.id, id));
  });
  return (await goalDetail(ctx, goalId))!;
}

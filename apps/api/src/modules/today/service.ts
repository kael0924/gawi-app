// The Today screen in one request (design: today.html). Built from each module's own service so the numbers
// match what those pages show. Health, food and diary appear only in the personal workspace (PLAN §5).
import { and, eq, isNull, schema, sql } from "@gawi/db";
import type { Ctx } from "../../lib/ctx.ts";
import { addDays } from "../../lib/dates.ts";
import { getProgress } from "../../lib/xp.ts";
import { day as foodDay } from "../food/service.ts";
import { listGoals } from "../goals/service.ts";
import { upcoming } from "../money/plans.ts";
import { listTasks } from "../tasks/service.ts";
import { isScheduled } from "../trackers/logic.ts";
import { listTrackers } from "../trackers/service.ts";

const T = schema.tasks;
const D = schema.diaryEntries;
/** At most this many number cards across the top. */
const CARDS = 4;

export async function todayView(ctx: Ctx, personal: boolean) {
  const yesterday = addDays(ctx.today, -1);
  const [due, doneToday, bills, goals, player] = await Promise.all([
    listTasks(ctx, { view: "today" }),
    // Ticked today (overdue ones too), so a task doesn't vanish the moment it's done.
    ctx.db
      .select()
      .from(T)
      .where(
        and(
          eq(T.workspaceId, ctx.workspaceId),
          eq(T.status, "done"),
          sql`(${T.completedAt} at time zone ${ctx.tz})::date = ${ctx.today}::date`,
        ),
      )
      .limit(20),
    upcoming(ctx, 7),
    listGoals(ctx),
    getProgress(ctx.db, ctx.userId, ctx.today),
  ]);
  // Open ones first (up to 12), then what was ticked today, so ticking never pushes a task out of view.
  const tasks = [...due.slice(0, 12), ...doneToday.map((t) => ({ ...t, repeatText: null }))].map((t) => ({
    id: t.id,
    title: t.title,
    dueDate: t.dueDate,
    dueTime: t.dueTime,
    priority: t.priority,
    done: t.status === "done",
    overdue: t.status !== "done" && !!t.dueDate && t.dueDate < ctx.today,
  }));
  const yearGoals = goals.goals
    .filter((g) => g.status === "active")
    .slice(0, 3)
    .map((g) => ({
      id: g.id,
      title: g.title,
      size: g.size,
      done: g.done,
      total: g.total,
      dueDate: g.dueDate,
      next: g.steps.find((s) => !s.done)?.title ?? null,
    }));
  const base = {
    date: ctx.today,
    personal,
    tasks,
    tasksOpen: due.length,
    bills: bills.slice(0, 5),
    goals: yearGoals,
    year: goals.year,
    player,
  };
  if (!personal) return { ...base, cards: [], habits: [], mood: null, food: null };

  const [trackers, food, foodYesterday, diary] = await Promise.all([
    listTrackers(ctx),
    foodDay(ctx, ctx.today),
    ctx.db
      .select({ kcal: sql<number>`coalesce(sum(${schema.foodLogs.kcal}), 0)::float` })
      .from(schema.foodLogs)
      .where(
        and(
          eq(schema.foodLogs.workspaceId, ctx.workspaceId),
          eq(schema.foodLogs.localDate, yesterday),
          isNull(schema.foodLogs.deletedAt),
        ),
      ),
    ctx.db
      .select({ mood: D.mood })
      .from(D)
      .where(and(eq(D.workspaceId, ctx.workspaceId), eq(D.localDate, ctx.today))),
  ]);
  const prev = (t: (typeof trackers)[number]) => t.week.find((w) => w.date === yesterday)?.value ?? null;
  const showFood = food.goals.calorieGoal != null || food.count > 0;
  const cards = trackers
    .filter((t) => t.type !== "yes_no" && t.dailyGoal)
    .slice(0, showFood ? CARDS - 1 : CARDS)
    .map((t) => ({
      id: t.id,
      name: t.name,
      type: t.type,
      unit: t.unit,
      color: t.color,
      icon: t.icon,
      aggregation: t.aggregation,
      direction: t.direction,
      goalValue: t.goalValue,
      value: t.today,
      yesterday: prev(t),
      met: t.goalMet,
      quickAdd: t.quickAdd,
      last: t.latest?.value ?? null,
    }));
  const habits = trackers
    .filter((t) => t.type === "yes_no" && isScheduled(t, ctx.today))
    .map((t) => ({ id: t.id, name: t.name, done: (t.today ?? 0) > 0, streak: t.streak, entryIds: t.todayEntryIds }));
  return {
    ...base,
    cards,
    habits,
    mood: diary[0]?.mood ?? null,
    food: showFood
      ? {
          kcal: food.totals.kcal,
          goal: food.goals.calorieGoal,
          yesterday: foodYesterday[0]?.kcal ?? 0,
          count: food.count,
        }
      : null,
  };
}

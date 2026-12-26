// Food log (PLAN §7 Nutrition). Personal-only. Every food records its data source; totals are summed here from
// stored values, never typed by the client. Dataset foods are shared (workspace_id null); custom foods are the
// owner's. A log row keeps a snapshot, so changing or removing a food never rewrites past days.
import { and, asc, count, desc, eq, gte, ilike, inArray, isNull, or, schema, sql } from "@gawi/db";
import {
  type CustomFoodInput,
  type customFoodUpdate,
  FOOD_XP_PER_DAY,
  type FoodLogInput,
  type FoodSettingsInput,
  type foodLogUpdate,
  MEALS,
  type Meal,
  type Nutrition,
  qtyText,
  scaleNutrition,
} from "@gawi/validation";
import { HTTPException } from "hono/http-exception";
import type { z } from "zod";
import type { Ctx } from "../../lib/ctx.ts";
import { addDays } from "../../lib/dates.ts";
import { awardXp, getProgress, revokeTodayXp, XP } from "../../lib/xp.ts";

const F = schema.foodItems;
const P = schema.foodPortions;
const L = schema.foodLogs;
const S = schema.foodSettings;
type Db = Ctx["db"];
const bad = (message: string) => new HTTPException(400, { message });
const XP_SOURCE = "food_log";
/** Entries one day can hold. Far above any real day; stops copy-a-day from doubling rows without end. */
export const FOOD_MAX_PER_DAY = 100;
export const notFuture = (ctx: Ctx, date: string) => {
  if (date > ctx.today) throw bad("That day hasn't happened yet");
};
export async function liveCount(db: Db, ctx: Ctx, date: string) {
  const [r] = await db
    .select({ n: count() })
    .from(L)
    .where(and(eq(L.workspaceId, ctx.workspaceId), eq(L.localDate, date), isNull(L.deletedAt)));
  return r?.n ?? 0;
}

/** A food this workspace may use: shared dataset food, or its own (not archived unless asked). */
const usable = (ctx: Ctx) => or(isNull(F.workspaceId), eq(F.workspaceId, ctx.workspaceId))!;

/* ---------- Foods ---------- */
type FoodRow = typeof F.$inferSelect;

export async function withPortions(db: Db, foods: FoodRow[]) {
  const ids = foods.map((f) => f.id);
  const ps = ids.length
    ? await db
        .select({ id: P.id, foodId: P.foodId, label: P.label, grams: P.grams })
        .from(P)
        .where(inArray(P.foodId, ids))
        .orderBy(asc(P.sortOrder))
    : [];
  return foods.map((f) => ({
    id: f.id,
    name: f.name,
    sourceName: f.sourceName,
    brand: f.brand,
    source: f.source,
    sourceRef: f.sourceRef,
    imageUrl: f.imageUrl,
    basis: f.basis,
    servingLabel: f.servingLabel,
    kcal: f.kcal,
    protein: f.protein,
    carbs: f.carbs,
    fat: f.fat,
    mine: f.workspaceId !== null,
    portions: ps.filter((p) => p.foodId === f.id).map(({ id, label, grams }) => ({ id, label, grams })),
  }));
}

export async function searchFoods(ctx: Ctx, q: string) {
  if (!q) return { query: q, foods: await recentFoods(ctx), recent: true };
  const words = q.toLowerCase().split(/\s+/).filter(Boolean).slice(0, 6);
  const esc = (w: string) => `%${w.replace(/[\\%_]/g, (m) => `\\${m}`)}%`;
  const rows = await ctx.db
    .select()
    .from(F)
    .where(
      and(
        usable(ctx),
        isNull(F.archivedAt),
        // Brand counts too, so "Lucky Me" finds the noodles even when the product name leaves it out.
        // Apostrophes are ignored on both sides, so "mcdonalds" finds McDonald's.
        ...words.map((w) =>
          ilike(sql`replace(${F.name} || ' ' || coalesce(${F.brand}, ''), chr(39), '')`, esc(w.replace(/'/g, ""))),
        ),
      ),
    )
    .orderBy(
      // Your own foods first, then everyday foods before packaged products, then names that start with the
      // search, then shorter (more general) names.
      desc(sql`${F.workspaceId} is not null`),
      desc(sql`${F.source} = 'usda'`),
      desc(sql`lower(${F.name}) like ${`${words[0]!.replace(/[\\%_]/g, (m) => `\\${m}`)}%`}`),
      asc(sql`length(${F.name})`),
      asc(F.name),
    )
    .limit(30);
  return { query: q, foods: await withPortions(ctx.db, rows), recent: false };
}

/** Foods this workspace logged most in the last 30 days, for one-tap repeat logging. */
async function recentFoods(ctx: Ctx) {
  const top = await ctx.db
    .select({ foodId: L.foodId, n: count() })
    .from(L)
    .where(
      and(
        eq(L.workspaceId, ctx.workspaceId),
        isNull(L.deletedAt),
        gte(L.localDate, addDays(ctx.today, -30)),
        sql`${L.foodId} is not null`,
      ),
    )
    .groupBy(L.foodId)
    .orderBy(desc(count()))
    .limit(8);
  if (!top.length) return [];
  const rows = await ctx.db
    .select()
    .from(F)
    .where(
      and(
        usable(ctx),
        isNull(F.archivedAt),
        inArray(
          F.id,
          top.map((t) => t.foodId!),
        ),
      ),
    );
  const order = new Map(top.map((t, i) => [t.foodId, i]));
  rows.sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0));
  return withPortions(ctx.db, rows);
}

export async function getFood(ctx: Ctx, id: string) {
  const [row] = await ctx.db
    .select()
    .from(F)
    .where(and(eq(F.id, id), usable(ctx)));
  return row ? (await withPortions(ctx.db, [row]))[0]! : null;
}

export async function listMyFoods(ctx: Ctx) {
  const rows = await ctx.db
    .select()
    .from(F)
    .where(and(eq(F.workspaceId, ctx.workspaceId), isNull(F.archivedAt)))
    .orderBy(asc(F.name));
  return withPortions(ctx.db, rows);
}

export async function createFood(ctx: Ctx, input: CustomFoodInput) {
  const [row] = await ctx.db
    .insert(F)
    .values({
      workspaceId: ctx.workspaceId,
      createdBy: ctx.userId,
      name: input.name,
      source: "user",
      basis: "per_serving",
      servingLabel: input.servingLabel,
      kcal: input.kcal,
      protein: input.protein ?? null,
      carbs: input.carbs ?? null,
      fat: input.fat ?? null,
    })
    .returning();
  return (await withPortions(ctx.db, [row!]))[0]!;
}

export async function updateFood(ctx: Ctx, id: string, patch: z.infer<typeof customFoodUpdate>) {
  if (!Object.keys(patch).length) {
    const f = await getFood(ctx, id);
    return f?.mine ? f : null;
  }
  const [row] = await ctx.db
    .update(F)
    .set({ ...patch })
    .where(and(eq(F.id, id), eq(F.workspaceId, ctx.workspaceId), isNull(F.archivedAt)))
    .returning();
  return row ? (await withPortions(ctx.db, [row]))[0]! : null;
}

/** Archived, not deleted: past logs keep their snapshot either way, and it can come back. */
export async function archiveFood(ctx: Ctx, id: string) {
  const rows = await ctx.db
    .update(F)
    .set({ archivedAt: new Date() })
    .where(and(eq(F.id, id), eq(F.workspaceId, ctx.workspaceId), isNull(F.archivedAt)))
    .returning({ id: F.id });
  return rows.length > 0;
}

/* ---------- Amounts ---------- */
/**
 * Resolves what was eaten into grams or servings plus a label, checking the portion belongs to this food.
 * per_100g: a dataset portion (quantity × its grams) or plain grams. per_serving: servings only.
 */
async function resolveAmount(db: Db, food: FoodRow, portionId: string | null, quantity: number) {
  if (food.basis === "per_serving") {
    if (portionId) throw bad("This food is logged in servings");
    return { amount: quantity, grams: null, unitLabel: `serving (${food.servingLabel ?? "1 serving"})` };
  }
  if (!portionId) return { amount: quantity, grams: quantity, unitLabel: "g" };
  const [p] = await db
    .select({ label: P.label, grams: P.grams })
    .from(P)
    .where(and(eq(P.id, portionId), eq(P.foodId, food.id)));
  if (!p) throw bad("That portion is not one of this food's portions");
  const g = Math.round(p.grams * quantity * 10) / 10;
  return { amount: g, grams: g, unitLabel: p.label };
}

/* ---------- Log ---------- */
/** "120 g", "1.5 cup, chopped" (from "1 cup, chopped"), "2 × 3 oz", "2 serving (1 bowl)". */
export function amountText(quantity: number, unitLabel: string) {
  const q = qtyText(quantity);
  if (unitLabel === "g") return `${q} g`;
  if (unitLabel.startsWith("1 ")) return `${q} ${unitLabel.slice(2)}`;
  if (unitLabel.startsWith("serving")) return `${q} ${unitLabel}`;
  return `${q} × ${unitLabel}`;
}

type LogRow = typeof L.$inferSelect;
export const logView = (r: LogRow) => ({
  id: r.id,
  date: r.localDate,
  meal: r.meal as Meal,
  foodId: r.foodId,
  name: r.name,
  source: r.source,
  quantity: r.quantity,
  unitLabel: r.unitLabel,
  amountText: amountText(r.quantity, r.unitLabel),
  grams: r.grams,
  kcal: r.kcal,
  protein: r.protein,
  carbs: r.carbs,
  fat: r.fat,
});

function totalsOf(rows: Nutrition[]) {
  const t = { kcal: 0, protein: 0, carbs: 0, fat: 0, macrosComplete: true };
  for (const r of rows) {
    t.kcal += r.kcal;
    for (const k of ["protein", "carbs", "fat"] as const) {
      if (r[k] == null) t.macrosComplete = false;
      else t[k] += r[k];
    }
  }
  const r1 = (v: number) => Math.round(v * 10) / 10;
  return {
    kcal: r1(t.kcal),
    protein: r1(t.protein),
    carbs: r1(t.carbs),
    fat: r1(t.fat),
    macrosComplete: t.macrosComplete,
  };
}

export async function getSettings(ctx: Ctx) {
  const [s] = await ctx.db.select().from(S).where(eq(S.workspaceId, ctx.workspaceId));
  return {
    calorieGoal: s?.calorieGoal ?? null,
    proteinGoal: s?.proteinGoal ?? null,
    carbsGoal: s?.carbsGoal ?? null,
    fatGoal: s?.fatGoal ?? null,
    maintenanceKcal: s?.maintenanceKcal ?? null,
    bodyProfile: s?.bodyProfile ?? null,
  };
}

export async function saveSettings(ctx: Ctx, input: FoodSettingsInput) {
  await ctx.db
    .insert(S)
    .values({ workspaceId: ctx.workspaceId, ...input })
    .onConflictDoUpdate({ target: S.workspaceId, set: { ...input } });
  return getSettings(ctx);
}

export async function day(ctx: Ctx, date: string) {
  const rows = await ctx.db
    .select()
    .from(L)
    .where(and(eq(L.workspaceId, ctx.workspaceId), eq(L.localDate, date), isNull(L.deletedAt)))
    .orderBy(asc(L.createdAt));
  const items = rows.map(logView);
  const meals = Object.fromEntries(
    MEALS.map((m) => {
      const list = items.filter((i) => i.meal === m);
      return [m, { items: list, kcal: totalsOf(list).kcal }];
    }),
  ) as Record<Meal, { items: ReturnType<typeof logView>[]; kcal: number }>;
  return { date, meals, totals: totalsOf(items), goals: await getSettings(ctx), count: items.length };
}

async function xpToday(db: Db, ctx: Ctx) {
  const [r] = await db
    .select({ n: count() })
    .from(schema.xpEvents)
    .where(
      and(
        eq(schema.xpEvents.userId, ctx.userId),
        eq(schema.xpEvents.sourceType, XP_SOURCE),
        eq(schema.xpEvents.localDate, ctx.today),
      ),
    );
  return r?.n ?? 0;
}

/** +5 XP for a log dated today, up to FOOD_XP_PER_DAY a day. Keyed by the row, so delete can take it back. */
export async function awardLogXp(ctx: Ctx, rowId: string, date: string) {
  let xp = 0;
  if (date === ctx.today && (await xpToday(ctx.db, ctx)) < FOOD_XP_PER_DAY) {
    if (
      await awardXp(ctx.db, {
        userId: ctx.userId,
        amount: XP.log,
        sourceType: XP_SOURCE,
        sourceId: rowId,
        localDate: ctx.today,
      })
    )
      xp = XP.log;
  }
  return { xp, progress: xp ? await getProgress(ctx.db, ctx.userId, ctx.today) : null };
}

export async function addLog(ctx: Ctx, input: FoodLogInput) {
  notFuture(ctx, input.date);
  if ((await liveCount(ctx.db, ctx, input.date)) >= FOOD_MAX_PER_DAY)
    throw bad(`A day holds up to ${FOOD_MAX_PER_DAY} entries`);
  const [food] = await ctx.db
    .select()
    .from(F)
    .where(and(eq(F.id, input.foodId), usable(ctx), isNull(F.archivedAt)));
  if (!food) throw bad("That food is not available");
  const a = await resolveAmount(ctx.db, food, input.portionId, input.quantity);
  const n = scaleNutrition(food, a.amount);
  const [row] = await ctx.db
    .insert(L)
    .values({
      workspaceId: ctx.workspaceId,
      createdBy: ctx.userId,
      localDate: input.date,
      meal: input.meal,
      foodId: food.id,
      name: food.brand ? `${food.name}, ${food.brand}` : food.name,
      source: food.source,
      quantity: input.portionId || food.basis === "per_serving" ? input.quantity : a.grams!,
      unitLabel: a.unitLabel,
      grams: a.grams,
      portionId: food.basis === "per_100g" ? input.portionId : null,
      ...n,
    })
    .returning();
  return { item: logView(row!), ...(await awardLogXp(ctx, row!.id, input.date)) };
}

/**
 * Changes meal or amount. Values scale from the row's own snapshot, so a later edit to a custom food never
 * leaks into an earlier day.
 */
export async function updateLog(ctx: Ctx, id: string, patch: z.infer<typeof foodLogUpdate>) {
  const [cur] = await ctx.db
    .select()
    .from(L)
    .where(and(eq(L.id, id), eq(L.workspaceId, ctx.workspaceId), isNull(L.deletedAt)));
  if (!cur) return null;
  const next: Partial<LogRow> = {};
  if (patch.meal) next.meal = patch.meal;
  if (patch.quantity !== undefined || patch.portionId !== undefined) {
    const quantity = patch.quantity ?? cur.quantity;
    const oldAmount = cur.grams ?? cur.quantity;
    let a: { amount: number; grams: number | null; unitLabel: string; quantity: number };
    if (cur.grams == null) {
      // Servings: the unit never changes.
      if (patch.portionId) throw bad("This food is logged in servings");
      a = { amount: quantity, grams: null, unitLabel: cur.unitLabel, quantity };
    } else {
      const portionChanged = patch.portionId !== undefined;
      if (portionChanged && patch.portionId) {
        const [food] = cur.foodId ? await ctx.db.select().from(F).where(eq(F.id, cur.foodId)) : [];
        if (!food)
          throw new HTTPException(409, { message: "This food is no longer available, so only grams can change" });
        const r = await resolveAmount(ctx.db, food, patch.portionId, quantity);
        a = { ...r, quantity };
        next.portionId = patch.portionId;
      } else if (portionChanged || cur.unitLabel === "g") {
        a = { amount: quantity, grams: quantity, unitLabel: "g", quantity };
        next.portionId = null;
      } else {
        // Same dataset portion, new count: grams per one portion stay as logged.
        const per = cur.grams / cur.quantity;
        const g = Math.round(per * quantity * 10) / 10;
        a = { amount: g, grams: g, unitLabel: cur.unitLabel, quantity };
      }
    }
    if (oldAmount <= 0) throw bad("This entry cannot be rescaled");
    const k = a.amount / oldAmount;
    const s = (v: number | null) => (v == null ? null : Math.round(v * k * 10) / 10);
    Object.assign(next, {
      quantity: a.quantity,
      unitLabel: a.unitLabel,
      grams: a.grams,
      kcal: Math.round(cur.kcal * k * 10) / 10,
      protein: s(cur.protein),
      carbs: s(cur.carbs),
      fat: s(cur.fat),
    });
  }
  if (!Object.keys(next).length) return logView(cur);
  const [row] = await ctx.db.update(L).set(next).where(eq(L.id, id)).returning();
  return logView(row!);
}

export async function deleteLog(ctx: Ctx, id: string) {
  return ctx.db.transaction(async (tx) => {
    const rows = await tx
      .update(L)
      .set({ deletedAt: new Date() })
      .where(and(eq(L.id, id), eq(L.workspaceId, ctx.workspaceId), isNull(L.deletedAt)))
      .returning({ id: L.id });
    if (rows.length) await revokeTodayXp(tx, XP_SOURCE, [id], ctx.today);
    return rows.length > 0;
  });
}

/** Undo for a delete. XP taken back on delete is not given again. */
export async function restoreLog(ctx: Ctx, id: string) {
  const [row] = await ctx.db
    .update(L)
    .set({ deletedAt: null })
    .where(and(eq(L.id, id), eq(L.workspaceId, ctx.workspaceId)))
    .returning();
  return row ? logView(row) : null;
}

/** Copies one day's items to another (for "Copy yesterday"). No XP: it isn't a new record of effort. */
export async function copyDay(ctx: Ctx, from: string, to: string) {
  notFuture(ctx, to);
  const rows = await ctx.db
    .select()
    .from(L)
    .where(and(eq(L.workspaceId, ctx.workspaceId), eq(L.localDate, from), isNull(L.deletedAt)))
    .orderBy(asc(L.createdAt))
    .limit(FOOD_MAX_PER_DAY + 1);
  if (!rows.length) return { copied: 0, ids: [] as string[] };
  if (rows.length + (await liveCount(ctx.db, ctx, to)) > FOOD_MAX_PER_DAY)
    throw bad(`A day holds up to ${FOOD_MAX_PER_DAY} entries, so this copy would not fit`);
  const inserted = await ctx.db
    .insert(L)
    .values(
      rows.map(({ id: _id, createdAt: _c, updatedAt: _u, deletedAt: _d, ...r }) => ({
        ...r,
        createdBy: ctx.userId,
        localDate: to,
      })),
    )
    .returning({ id: L.id });
  return { copied: inserted.length, ids: inserted.map((r) => r.id) };
}

/** Undo for a copy: removes exactly the rows it made. */
export async function removeLogs(ctx: Ctx, ids: string[]) {
  if (!ids.length) return 0;
  const rows = await ctx.db
    .update(L)
    .set({ deletedAt: new Date() })
    .where(and(eq(L.workspaceId, ctx.workspaceId), inArray(L.id, ids), isNull(L.deletedAt)))
    .returning({ id: L.id });
  await revokeTodayXp(
    ctx.db,
    XP_SOURCE,
    rows.map((r) => r.id),
    ctx.today,
  );
  return rows.length;
}

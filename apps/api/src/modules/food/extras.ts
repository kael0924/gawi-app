// Food, part 2: week summary, log again, saved meals, and barcode lookup through Open Food Facts.
import { and, asc, desc, eq, gte, inArray, isNull, lte, schema } from "@gawi/db";
import { KCAL_PER_KG, type Meal } from "@gawi/validation";
import { HTTPException } from "hono/http-exception";
import type { Ctx } from "../../lib/ctx.ts";
import { addDays } from "../../lib/dates.ts";
import {
  addLog,
  awardLogXp,
  FOOD_MAX_PER_DAY,
  getSettings,
  liveCount,
  logView,
  notFuture,
  withPortions,
} from "./service.ts";

const F = schema.foodItems;
const P = schema.foodPortions;
const L = schema.foodLogs;
const SM = schema.foodSavedMeals;
const SI = schema.foodSavedMealItems;
const bad = (message: string) => new HTTPException(400, { message });

/* ---------- Week ---------- */
/** Seven days ending on `end`. The average leaves out today (still in progress) and days with nothing logged. */
export async function week(ctx: Ctx, end: string) {
  const last = end > ctx.today ? ctx.today : end;
  const start = addDays(last, -6);
  const rows = await ctx.db
    .select()
    .from(L)
    .where(
      and(eq(L.workspaceId, ctx.workspaceId), gte(L.localDate, start), lte(L.localDate, last), isNull(L.deletedAt)),
    )
    .orderBy(desc(L.createdAt));
  const days = Array.from({ length: 7 }, (_, i) => {
    const date = addDays(start, i);
    const list = rows.filter((r) => r.localDate === date);
    return { date, kcal: Math.round(list.reduce((s, r) => s + r.kcal, 0)), count: list.length };
  });
  const done = days.filter((d) => d.count > 0 && d.date !== ctx.today);
  const average = done.length ? Math.round(done.reduce((s, d) => s + d.kcal, 0) / done.length) : null;

  // Most logged foods, each with the entry to repeat (its latest use).
  const byFood = new Map<string, { n: number; latest: (typeof rows)[number] }>();
  for (const r of rows) {
    if (!r.foodId) continue;
    const cur = byFood.get(r.foodId);
    if (cur) cur.n++;
    else byFood.set(r.foodId, { n: 1, latest: r });
  }
  const top = [...byFood.values()]
    .sort((a, b) => b.n - a.n)
    .slice(0, 6)
    .map((t) => ({ times: t.n, last: logView(t.latest) }));
  return {
    start,
    end: last,
    days,
    average,
    loggedDays: days.filter((d) => d.count > 0).length,
    goal: (await getSettings(ctx)).calorieGoal,
    top,
  };
}

/* ---------- Calorie balance ---------- */
const TD = schema.trackerDefinitions;
const TE = schema.trackerEntries;

/** The latest weigh-in from the Weight tracker, in kg (a pound tracker is converted), for the estimate. */
async function latestWeightKg(ctx: Ctx) {
  const [w] = await ctx.db
    .select({ value: TE.value, unit: TD.unit })
    .from(TE)
    .innerJoin(TD, eq(TD.id, TE.trackerId))
    .where(and(eq(TD.workspaceId, ctx.workspaceId), eq(TD.presetKey, "weight"), isNull(TD.archivedAt)))
    .orderBy(desc(TE.occurredAt))
    .limit(1);
  if (!w) return null;
  return /^lbs?$/i.test(w.unit.trim()) ? Math.round(w.value * 0.45359237 * 10) / 10 : w.value;
}

/**
 * Eaten against maintenance for the 14 days ending on `end`. A positive balance is a deficit (under maintenance).
 * Days with nothing logged have no balance; the week total leaves out today, which is still in progress.
 */
export async function balance(ctx: Ctx, end: string) {
  const last = end > ctx.today ? ctx.today : end;
  const start = addDays(last, -13);
  const [settings, weightKg, rows] = await Promise.all([
    getSettings(ctx),
    latestWeightKg(ctx),
    ctx.db
      .select({ localDate: L.localDate, kcal: L.kcal })
      .from(L)
      .where(
        and(eq(L.workspaceId, ctx.workspaceId), gte(L.localDate, start), lte(L.localDate, last), isNull(L.deletedAt)),
      ),
  ]);
  const m = settings.maintenanceKcal;
  const days = Array.from({ length: 14 }, (_, i) => {
    const date = addDays(start, i);
    const list = rows.filter((r) => r.localDate === date);
    const kcal = Math.round(list.reduce((s, r) => s + r.kcal, 0));
    return {
      date,
      kcal,
      logged: list.length > 0,
      balance: m !== null && list.length > 0 ? m - kcal : null,
      partial: date === ctx.today,
    };
  });
  const finished = days.slice(7).filter((d) => d.balance !== null && !d.partial);
  const total = finished.reduce((s, d) => s + d.balance!, 0);
  return {
    start,
    end: last,
    maintenanceKcal: m,
    bodyProfile: settings.bodyProfile,
    weightKg,
    days,
    week: {
      /** Positive: under maintenance (a deficit). */
      balance: total,
      days: finished.length,
      kg: Math.round((total / KCAL_PER_KG) * 100) / 100,
    },
  };
}

/** Logs the same food and amount as an earlier entry (current food values, same portion). */
export async function repeatLog(ctx: Ctx, id: string, date: string, meal: Meal) {
  const [cur] = await ctx.db
    .select()
    .from(L)
    .where(and(eq(L.id, id), eq(L.workspaceId, ctx.workspaceId)));
  if (!cur) return null;
  if (!cur.foodId) throw new HTTPException(409, { message: "That food is no longer available" });
  const portionId = cur.portionId ?? null;
  return addLog(ctx, { date, meal, foodId: cur.foodId, portionId, quantity: cur.quantity });
}

/* ---------- Saved meals ---------- */
export async function listSavedMeals(ctx: Ctx) {
  const meals = await ctx.db.select().from(SM).where(eq(SM.workspaceId, ctx.workspaceId)).orderBy(asc(SM.name));
  const items = meals.length
    ? await ctx.db
        .select()
        .from(SI)
        .where(
          inArray(
            SI.savedMealId,
            meals.map((m) => m.id),
          ),
        )
        .orderBy(asc(SI.sortOrder))
    : [];
  return meals.map((m) => {
    const list = items.filter((i) => i.savedMealId === m.id);
    return {
      id: m.id,
      name: m.name,
      kcal: Math.round(list.reduce((s, i) => s + i.kcal, 0)),
      items: list.map((i) => ({
        name: i.name,
        source: i.source,
        kcal: i.kcal,
        quantity: i.quantity,
        unitLabel: i.unitLabel,
      })),
    };
  });
}

const SAVED_MEALS_MAX = 50;

export async function createSavedMeal(ctx: Ctx, input: { name: string; date: string; meal: Meal }) {
  const rows = await ctx.db
    .select()
    .from(L)
    .where(
      and(eq(L.workspaceId, ctx.workspaceId), eq(L.localDate, input.date), eq(L.meal, input.meal), isNull(L.deletedAt)),
    )
    .orderBy(asc(L.createdAt))
    .limit(FOOD_MAX_PER_DAY);
  if (!rows.length) throw bad("That meal has nothing logged to save");
  const existing = await ctx.db.select({ id: SM.id }).from(SM).where(eq(SM.workspaceId, ctx.workspaceId));
  if (existing.length >= SAVED_MEALS_MAX) throw bad(`You can keep up to ${SAVED_MEALS_MAX} saved meals`);
  return ctx.db.transaction(async (tx) => {
    const [m] = await tx
      .insert(SM)
      .values({ workspaceId: ctx.workspaceId, createdBy: ctx.userId, name: input.name })
      .returning();
    await tx.insert(SI).values(
      rows.map((r, i) => ({
        savedMealId: m!.id,
        sortOrder: i,
        foodId: r.foodId,
        portionId: r.portionId,
        name: r.name,
        source: r.source,
        quantity: r.quantity,
        unitLabel: r.unitLabel,
        grams: r.grams,
        kcal: r.kcal,
        protein: r.protein,
        carbs: r.carbs,
        fat: r.fat,
      })),
    );
    return { id: m!.id, name: m!.name, count: rows.length };
  });
}

export async function deleteSavedMeal(ctx: Ctx, id: string) {
  const rows = await ctx.db
    .delete(SM)
    .where(and(eq(SM.id, id), eq(SM.workspaceId, ctx.workspaceId)))
    .returning({ id: SM.id });
  return rows.length > 0;
}

/** Logs every item of a saved meal. It is one action, so it earns one log's XP. */
export async function logSavedMeal(ctx: Ctx, id: string, date: string, meal: Meal) {
  notFuture(ctx, date);
  const [m] = await ctx.db
    .select()
    .from(SM)
    .where(and(eq(SM.id, id), eq(SM.workspaceId, ctx.workspaceId)));
  if (!m) return null;
  const items = await ctx.db.select().from(SI).where(eq(SI.savedMealId, id)).orderBy(asc(SI.sortOrder));
  if (!items.length) throw bad("This saved meal is empty");
  if ((await liveCount(ctx.db, ctx, date)) + items.length > FOOD_MAX_PER_DAY)
    throw bad(`A day holds up to ${FOOD_MAX_PER_DAY} entries, so this meal would not fit`);
  const inserted = await ctx.db
    .insert(L)
    .values(
      items.map(({ id: _id, savedMealId: _s, sortOrder: _o, ...i }) => ({
        ...i,
        workspaceId: ctx.workspaceId,
        createdBy: ctx.userId,
        localDate: date,
        meal,
      })),
    )
    .returning();
  return { name: m.name, items: inserted.map(logView), ...(await awardLogXp(ctx, inserted[0]!.id, date)) };
}

/* ---------- Barcode (Open Food Facts) ---------- */
// Data from Open Food Facts, (c) Open Food Facts contributors, ODbL 1.0. Products are stored as their own rows
// (source "off"), never merged into the USDA data, and every screen that shows one names the source.
const OFF_HOST = "https://world.openfoodfacts.org";
// Open Food Facts asks for an app name, version and a contact; the site serves as the contact.
const userAgent = () => process.env.OFF_USER_AGENT || "Gawi/1.0 (https://gawi.forgeplayground.com)";
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : null);
const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
/** Only Open Food Facts' own image host: a product record can't point the app at any other site. */
export const offImage = (v: unknown) =>
  typeof v === "string" && /^https:\/\/images\.openfoodfacts\.org\/images\/products\/[\w./-]+\.(jpg|png|webp)$/.test(v)
    ? v
    : null;

async function cached(ctx: Ctx, codes: string[]) {
  const [row] = await ctx.db
    .select()
    .from(F)
    .where(and(eq(F.source, "off"), isNull(F.workspaceId), inArray(F.sourceRef, codes)));
  return row ? (await withPortions(ctx.db, [row]))[0]! : null;
}

export async function lookupBarcode(ctx: Ctx, code: string) {
  const hit = await cached(ctx, [code]);
  if (hit) return hit;
  let body: { status?: number; code?: string; product?: Record<string, unknown> };
  try {
    const res = await fetch(
      `${OFF_HOST}/api/v2/product/${code}.json?fields=code,product_name,brands,serving_size,serving_quantity,nutriments,image_front_small_url`,
      { headers: { "User-Agent": userAgent(), Accept: "application/json" }, signal: AbortSignal.timeout(6000) },
    );
    if (res.status === 404) body = { status: 0 };
    else if (!res.ok) throw new Error(`status ${res.status}`);
    else body = (await res.json()) as typeof body;
  } catch {
    throw new HTTPException(502, {
      message: "Open Food Facts didn't answer. Try again, or add it as your own food.",
    });
  }
  const p = body.product;
  if (body.status !== 1 || !p) throw new HTTPException(404, { message: "That barcode isn't in Open Food Facts yet" });
  const n = (p.nutriments ?? {}) as Record<string, unknown>;
  const kcal = num(n["energy-kcal_100g"]);
  const name = text(p.product_name, 80);
  if (kcal == null || kcal > 900 || !name)
    throw new HTTPException(404, {
      message: "Open Food Facts has this product but not its calories. Add it as your own food from the label.",
    });
  const ref = /^\d{8,14}$/.test(String(body.code)) ? String(body.code) : code;
  const again = await cached(ctx, [ref, code]);
  if (again) return again;
  const [row] = await ctx.db
    .insert(F)
    .values({
      name,
      brand: text(p.brands, 60).split(",")[0]?.trim() || null,
      sourceName: name,
      source: "off",
      sourceRef: ref,
      imageUrl: offImage(p.image_front_small_url),
      basis: "per_100g",
      kcal,
      protein: num(n.proteins_100g),
      carbs: num(n.carbohydrates_100g),
      fat: num(n.fat_100g),
      fiber: num(n.fiber_100g),
    })
    .onConflictDoNothing()
    .returning();
  if (!row) return cached(ctx, [ref, code]);
  const grams = num(p.serving_quantity);
  const size = text(p.serving_size, 30);
  // Only a serving the label states in grams; never a guessed one.
  if (grams && grams <= 2000 && /\d\s*g\b/i.test(size))
    await ctx.db
      .insert(P)
      .values({ foodId: row.id, label: `1 serving (${size})`, grams, sortOrder: 0 })
      .onConflictDoNothing();
  return (await withPortions(ctx.db, [row]))[0]!;
}

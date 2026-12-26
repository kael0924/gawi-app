import { and, eq, inArray, schema } from "@gawi/db";
import { BASE_CURRENCY, CURRENCIES } from "@gawi/validation";
import type { Ctx } from "./ctx.ts";

const R = schema.fxRates;
const O = schema.moneyFxOverrides;

/** Daily reference rates (European Central Bank, published on working days) via Frankfurter. No key, no user data sent. */
const FEED = "https://api.frankfurter.dev/v1/latest";
const FEED_CODES = CURRENCIES.filter((c) => c.feed && c.code !== BASE_CURRENCY).map((c) => c.code);
/** Re-check the feed at most this often; it only changes once a working day. */
const STALE_MS = 6 * 60 * 60 * 1000;

export type Rate = { phpPerUnit: number; source: "base" | "manual" | "daily"; date: string | null };

let inflight: Promise<void> | null = null;

/** Refresh the shared rate table if it's old. Never throws: a failed fetch keeps the last rates. */
async function refresh(db: Ctx["db"]) {
  // Tests and offline dev never call out.
  if (process.env.VITEST || process.env.FX_OFFLINE === "1") return;
  const [row] = await db.select({ at: R.fetchedAt }).from(R).limit(1);
  if (row && Date.now() - row.at.getTime() < STALE_MS) return;
  inflight ??= (async () => {
    try {
      const res = await fetch(`${FEED}?base=${BASE_CURRENCY}&symbols=${FEED_CODES.join(",")}`, {
        headers: { Accept: "application/json" },
        signal: AbortSignal.timeout(4000),
      });
      if (!res.ok) return;
      const body = (await res.json()) as { date?: string; rates?: Record<string, number> };
      const date = /^\d{4}-\d{2}-\d{2}$/.test(body.date ?? "") ? body.date! : null;
      if (!date || !body.rates) return;
      const now = new Date();
      for (const code of FEED_CODES) {
        const perPeso = body.rates[code];
        // The feed gives units per peso; we keep pesos per unit.
        if (typeof perPeso !== "number" || !(perPeso > 0)) continue;
        const phpPerUnit = 1 / perPeso;
        await db
          .insert(R)
          .values({ code, phpPerUnit, rateDate: date, fetchedAt: now })
          .onConflictDoUpdate({ target: R.code, set: { phpPerUnit, rateDate: date, fetchedAt: now } });
      }
    } catch {
      // Offline or the feed is down: keep using the last rates we have.
    } finally {
      inflight = null;
    }
  })();
  await inflight;
}

/** Pesos for one unit of each currency asked for: your own rate first, then the daily one. Missing ones are left out. */
export async function ratesFor(ctx: Pick<Ctx, "db" | "workspaceId">, codes: string[]) {
  const want = [...new Set(codes)].filter((c) => c !== BASE_CURRENCY);
  const out = new Map<string, Rate>([[BASE_CURRENCY, { phpPerUnit: 1, source: "base", date: null }]]);
  if (!want.length) return out;
  await refresh(ctx.db);
  const [daily, mine] = await Promise.all([
    ctx.db.select().from(R).where(inArray(R.code, want)),
    ctx.db
      .select()
      .from(O)
      .where(and(eq(O.workspaceId, ctx.workspaceId), inArray(O.code, want))),
  ]);
  for (const d of daily) out.set(d.code, { phpPerUnit: d.phpPerUnit, source: "daily", date: d.rateDate });
  for (const m of mine)
    out.set(m.code, { phpPerUnit: m.phpPerUnit, source: "manual", date: m.updatedAt.toISOString().slice(0, 10) });
  return out;
}

/** An amount in hundredths of `code`, in centavos; null when there's no rate for it yet. */
export const toBase = (amount: number, code: string, rates: Map<string, Rate>) => {
  const r = rates.get(code);
  return r ? Math.round(amount * r.phpPerUnit) : null;
};

/** For the rates list: the daily rate and your own (if any) for each currency. */
export async function rateDetails(ctx: Pick<Ctx, "db" | "workspaceId">, codes: string[]) {
  const want = [...new Set(codes)].filter((c) => c !== BASE_CURRENCY).sort();
  if (!want.length) return [];
  await refresh(ctx.db);
  const [daily, mine] = await Promise.all([
    ctx.db.select().from(R).where(inArray(R.code, want)),
    ctx.db
      .select()
      .from(O)
      .where(and(eq(O.workspaceId, ctx.workspaceId), inArray(O.code, want))),
  ]);
  const d = new Map(daily.map((r) => [r.code, r]));
  const m = new Map(mine.map((r) => [r.code, r]));
  return want.map((code) => ({
    code,
    daily: d.get(code) ? { phpPerUnit: d.get(code)!.phpPerUnit, date: d.get(code)!.rateDate } : null,
    mine: m.get(code)?.phpPerUnit ?? null,
    inFeed: CURRENCIES.some((c) => c.code === code && c.feed),
  }));
}

/** Set your own rate for a currency, or clear it (null) to go back to the daily one. */
export async function setRate(ctx: Pick<Ctx, "db" | "workspaceId">, code: string, phpPerUnit: number | null) {
  if (phpPerUnit === null) await ctx.db.delete(O).where(and(eq(O.workspaceId, ctx.workspaceId), eq(O.code, code)));
  else
    await ctx.db
      .insert(O)
      .values({ workspaceId: ctx.workspaceId, code, phpPerUnit })
      .onConflictDoUpdate({ target: [O.workspaceId, O.code], set: { phpPerUnit, updatedAt: new Date() } });
}

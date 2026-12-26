import { and, asc, count, desc, eq, gte, ilike, inArray, isNull, lte, or, schema, sql } from "@gawi/db";
import {
  type accountInput,
  type accountUpdate,
  type budgetInput,
  type budgetUpdate,
  type categoryInput,
  DEFAULT_CATEGORIES,
  type fxOverrideInput,
  INSTITUTIONS,
  isLiability,
  type moneyPrefsInput,
  type transactionInput,
  type transactionQuery,
  type transactionUpdate,
} from "@gawi/validation";
import { HTTPException } from "hono/http-exception";
import type { z } from "zod";
import type { Ctx } from "../../lib/ctx.ts";
import { addDays } from "../../lib/dates.ts";
import { type Rate, rateDetails, ratesFor, setRate, toBase } from "../../lib/fx.ts";
import { isMember, listMembers } from "../../lib/workspaces.ts";
import { awardXp, getProgress, revokeTodayXp, XP } from "../../lib/xp.ts";
import { billNext } from "./bill-schedule.ts";

const A = schema.moneyAccounts;
const C = schema.moneyCategories;
const X = schema.moneyTransactions;
const B = schema.moneyBudgets;
type Db = Ctx["db"];
/** A transaction's amount in pesos (rows from before currencies are already in pesos). Every total adds this. */
export const baseAmt = sql`coalesce(${X.baseAmount}, ${X.amount})`;
const bad = (message: string) => new HTTPException(400, { message });
/** Money lent, borrowed or repaid between people moves balances but is never income or spending. */
/** Real income and spending: money through a debt between people moves balances but is neither. */
export const isFlow = sql`${X.source} <> 'debt'`;

/** Money logs per day that earn XP. Money is never gamified beyond a small reward for keeping records. */
export const MONEY_XP_PER_DAY = 5;

/* ---------- Categories ---------- */
export async function ensureCategories(ctx: Ctx) {
  const [has] = await ctx.db.select({ n: count() }).from(C).where(eq(C.workspaceId, ctx.workspaceId));
  if ((has?.n ?? 0) > 0) return;
  const rows = (["expense", "income"] as const).flatMap((kind) =>
    DEFAULT_CATEGORIES[kind].map((name, i) => ({
      workspaceId: ctx.workspaceId,
      createdBy: ctx.userId,
      name,
      kind,
      sortOrder: i,
    })),
  );
  await ctx.db.insert(C).values(rows).onConflictDoNothing();
}

export async function listCategories(ctx: Ctx) {
  await ensureCategories(ctx);
  return ctx.db
    .select({ id: C.id, name: C.name, kind: C.kind, parentId: C.parentId })
    .from(C)
    .where(and(eq(C.workspaceId, ctx.workspaceId), isNull(C.archivedAt)))
    .orderBy(asc(C.kind), asc(C.sortOrder), asc(C.name));
}

export async function createCategory(ctx: Ctx, input: z.infer<typeof categoryInput>) {
  if (input.parentId) {
    const [p] = await ctx.db
      .select({ kind: C.kind })
      .from(C)
      .where(and(eq(C.id, input.parentId), eq(C.workspaceId, ctx.workspaceId)));
    if (!p || p.kind !== input.kind) throw bad("Pick a parent category of the same kind");
  }
  const [row] = await ctx.db
    .insert(C)
    .values({ ...input, workspaceId: ctx.workspaceId, createdBy: ctx.userId, sortOrder: 100 })
    .onConflictDoNothing()
    .returning({ id: C.id, name: C.name, kind: C.kind, parentId: C.parentId });
  if (!row) throw new HTTPException(409, { message: `There's already a category called ${input.name}` });
  return row;
}

/* ---------- Accounts ---------- */
async function balances(db: Db, workspaceId: string) {
  const out = await db
    .select({
      id: X.accountId,
      total: sql<string>`sum(case when ${X.type} = 'income' then ${X.amount} else -${X.amount} end)`,
    })
    .from(X)
    .where(and(eq(X.workspaceId, workspaceId), isNull(X.deletedAt)))
    .groupBy(X.accountId);
  const into = await db
    // A transfer between currencies credits what arrived, in the other account's currency.
    .select({ id: X.toAccountId, total: sql<string>`sum(coalesce(${X.toAmount}, ${X.amount}))` })
    .from(X)
    .where(and(eq(X.workspaceId, workspaceId), isNull(X.deletedAt), eq(X.type, "transfer")))
    .groupBy(X.toAccountId);
  const map = new Map<string, number>();
  for (const r of out) map.set(r.id, (map.get(r.id) ?? 0) + Number(r.total ?? 0));
  for (const r of into) if (r.id) map.set(r.id, (map.get(r.id) ?? 0) + Number(r.total ?? 0));
  return map;
}

const institution = (id: string | null) => INSTITUTIONS.find((i) => i.id === id) ?? null;

export async function listAccounts(ctx: Ctx, opts: { includeArchived?: boolean } = {}) {
  const rows = await ctx.db
    .select()
    .from(A)
    .where(and(eq(A.workspaceId, ctx.workspaceId), opts.includeArchived ? undefined : isNull(A.archivedAt)))
    .orderBy(asc(A.sortOrder), asc(A.createdAt));
  const [moved, rates] = await Promise.all([
    balances(ctx.db, ctx.workspaceId),
    ratesFor(
      ctx,
      rows.map((a) => a.currency),
    ),
  ]);
  return rows.map((a) => {
    const balance = a.openingBalance + (moved.get(a.id) ?? 0);
    const inst = institution(a.institutionId);
    return {
      id: a.id,
      name: a.name,
      kind: a.kind,
      liability: isLiability(a.kind),
      institution: inst
        ? { id: inst.id, name: inst.name, short: inst.short }
        : a.institutionOther
          ? { id: null, name: a.institutionOther, short: a.institutionOther.slice(0, 2).toUpperCase() }
          : null,
      currency: a.currency,
      openingBalance: a.openingBalance,
      balance,
      /** In pesos at today's rate; null until there's a rate for its currency. */
      balanceBase: toBase(balance, a.currency, rates),
      rate: rates.get(a.currency) ?? null,
      archived: !!a.archivedAt,
    };
  });
}

async function account(db: Db, ctx: Ctx, id: string) {
  const [a] = await db
    .select()
    .from(A)
    .where(and(eq(A.id, id), eq(A.workspaceId, ctx.workspaceId)));
  return a ?? null;
}

export async function createAccount(ctx: Ctx, input: z.infer<typeof accountInput>) {
  if (input.institutionId && !institution(input.institutionId)) throw bad("Unknown institution");
  const [row] = await ctx.db
    .insert(A)
    .values({
      workspaceId: ctx.workspaceId,
      createdBy: ctx.userId,
      name: input.name,
      kind: input.kind,
      institutionId: input.institutionId ?? null,
      institutionOther: input.institutionId ? null : (input.institutionOther ?? null),
      // Liabilities are stored as a negative balance (what you owe).
      openingBalance: isLiability(input.kind) ? -Math.abs(input.openingBalance) : input.openingBalance,
      currency: input.currency ?? "PHP",
    })
    .returning({ id: A.id });
  return (await listAccounts(ctx)).find((a) => a.id === row!.id)!;
}

export async function updateAccount(ctx: Ctx, id: string, patch: z.infer<typeof accountUpdate>) {
  const cur = await account(ctx.db, ctx, id);
  if (!cur) return null;
  if (patch.institutionId && !institution(patch.institutionId)) throw bad("Unknown institution");
  const { archived, ...rest } = patch;
  if (rest.currency && rest.currency !== cur.currency && (await usedBy(ctx, id)))
    throw new HTTPException(409, {
      message:
        "This account already has transactions, so its currency stays. Add a new account for the other currency.",
    });
  const kind = rest.kind ?? cur.kind;
  const set: Partial<typeof A.$inferInsert> = { ...rest };
  if (rest.openingBalance !== undefined)
    set.openingBalance = isLiability(kind) ? -Math.abs(rest.openingBalance) : rest.openingBalance;
  if (archived !== undefined) set.archivedAt = archived ? new Date() : null;
  await ctx.db.update(A).set(set).where(eq(A.id, id));
  return (await listAccounts(ctx, { includeArchived: true })).find((a) => a.id === id)!;
}

async function usedBy(ctx: Ctx, id: string) {
  const [used] = await ctx.db
    .select({ n: count() })
    .from(X)
    .where(and(eq(X.workspaceId, ctx.workspaceId), or(eq(X.accountId, id), eq(X.toAccountId, id))));
  return (used?.n ?? 0) > 0;
}

/**
 * The currency fields for a transaction: its amount in pesos, and for a transfer between currencies what
 * arrived in the other account. `pesos` means `amount` was given in pesos (bills, loans and debts are kept in
 * pesos) and is turned into the account's currency first.
 */
async function money(
  db: Db,
  ctx: Ctx,
  t: { type: string; amount: number; accountId: string; toAccountId?: string | null; toAmount?: number | null },
  pesos = false,
) {
  const ids = [t.accountId, ...(t.type === "transfer" && t.toAccountId ? [t.toAccountId] : [])];
  const accts = await db
    .select({ id: A.id, currency: A.currency })
    .from(A)
    .where(and(eq(A.workspaceId, ctx.workspaceId), inArray(A.id, ids)));
  const cur = new Map(accts.map((a) => [a.id, a.currency]));
  const from = cur.get(t.accountId) ?? "PHP";
  const to = t.type === "transfer" && t.toAccountId ? (cur.get(t.toAccountId) ?? "PHP") : from;
  const rates = await ratesFor({ db, workspaceId: ctx.workspaceId }, [from, to]);
  const need = (code: string) =>
    bad(`There's no exchange rate for ${code} yet. Add one in Money, under Accounts, then try again.`);
  const rate = (code: string): Rate => {
    const r = rates.get(code);
    if (!r) throw need(code);
    return r;
  };
  let amount = t.amount;
  if (pesos && from !== "PHP") amount = Math.max(1, Math.round(t.amount / rate(from).phpPerUnit));
  const baseAmount = pesos ? t.amount : from === "PHP" ? amount : Math.round(amount * rate(from).phpPerUnit);
  let toAmount: number | null = null;
  if (to !== from) {
    toAmount = t.toAmount ?? null;
    if (!toAmount) {
      if (!rates.get(from) || !rates.get(to))
        throw bad(`Enter how much arrived in ${to}: there's no exchange rate to work it out.`);
      toAmount = Math.max(1, Math.round((amount * rate(from).phpPerUnit) / rate(to).phpPerUnit));
    }
  }
  return { amount, baseAmount, toAmount };
}

/** Deleting an account removes its transactions; only allowed when it has none, otherwise archive it. */
export async function deleteAccount(ctx: Ctx, id: string) {
  const cur = await account(ctx.db, ctx, id);
  if (!cur) return false;
  if (await usedBy(ctx, id))
    throw new HTTPException(409, { message: "This account has transactions. Archive it instead." });
  await ctx.db.delete(A).where(eq(A.id, id));
  return true;
}

/* ---------- Transactions ---------- */
type TxIn = z.infer<typeof transactionInput>;

async function checkTx(
  ctx: Ctx,
  t: {
    type: string;
    accountId: string;
    toAccountId?: string | null;
    categoryId?: string | null;
    paidBy?: string | null;
  },
) {
  const ids = [t.accountId, ...(t.toAccountId ? [t.toAccountId] : [])];
  const accts = await ctx.db
    .select({ id: A.id })
    .from(A)
    .where(and(eq(A.workspaceId, ctx.workspaceId), inArray(A.id, ids)));
  if (accts.length !== new Set(ids).size) throw bad("Pick an account in this workspace");
  if (t.type === "transfer") {
    if (!t.toAccountId || t.toAccountId === t.accountId) throw bad("Pick two different accounts for a transfer");
  }
  if (t.categoryId && t.type !== "transfer") {
    const [c] = await ctx.db
      .select({ kind: C.kind })
      .from(C)
      .where(and(eq(C.id, t.categoryId), eq(C.workspaceId, ctx.workspaceId)));
    if (!c) throw bad("Pick a category in this workspace");
    if (c.kind !== t.type) throw bad(`That's an ${c.kind} category`);
  }
  if (t.paidBy && t.paidBy !== ctx.userId && !(await isMember(ctx.db, ctx.workspaceId, t.paidBy)))
    throw bad("Paid by must be a member of this workspace");
}

async function moneyXpToday(db: Db, ctx: Ctx) {
  const [r] = await db
    .select({ n: count() })
    .from(schema.xpEvents)
    .where(
      and(
        eq(schema.xpEvents.userId, ctx.userId),
        eq(schema.xpEvents.sourceType, "money_tx"),
        eq(schema.xpEvents.localDate, ctx.today),
      ),
    );
  return r?.n ?? 0;
}

const txCols = {
  id: X.id,
  type: X.type,
  amount: X.amount,
  baseAmount: X.baseAmount,
  toAmount: X.toAmount,
  accountId: X.accountId,
  toAccountId: X.toAccountId,
  categoryId: X.categoryId,
  occurredOn: X.occurredOn,
  payee: X.payee,
  note: X.note,
  paidBy: X.paidBy,
  source: X.source,
  createdAt: X.createdAt,
};

async function decorate(ctx: Ctx, rows: (typeof X.$inferSelect | Pick<typeof X.$inferSelect, keyof typeof txCols>)[]) {
  const [accts, cats, members] = await Promise.all([
    ctx.db
      .select({ id: A.id, name: A.name, kind: A.kind, currency: A.currency })
      .from(A)
      .where(eq(A.workspaceId, ctx.workspaceId)),
    ctx.db.select({ id: C.id, name: C.name }).from(C).where(eq(C.workspaceId, ctx.workspaceId)),
    listMembers(ctx.db, ctx.workspaceId),
  ]);
  const an = new Map(accts.map((a) => [a.id, a]));
  const cn = new Map(cats.map((c) => [c.id, c.name]));
  const mn = new Map(members.map((m) => [m.id, m.name]));
  return rows.map((r) => ({
    id: r.id,
    type: r.type as "expense" | "income" | "transfer",
    amount: r.amount,
    occurredOn: r.occurredOn,
    payee: r.payee,
    note: r.note,
    source: r.source,
    /** In the account's currency; `baseAmount` is the same in pesos. */
    currency: an.get(r.accountId)?.currency ?? "PHP",
    baseAmount: r.baseAmount ?? r.amount,
    /** What arrived in the other account, in its currency, when a transfer crosses currencies. */
    toAmount: r.toAmount ?? null,
    account: { id: r.accountId, name: an.get(r.accountId)?.name ?? "Deleted account" },
    toAccount: r.toAccountId
      ? {
          id: r.toAccountId,
          name: an.get(r.toAccountId)?.name ?? "Deleted account",
          currency: an.get(r.toAccountId)?.currency ?? "PHP",
        }
      : null,
    category: r.categoryId ? { id: r.categoryId, name: cn.get(r.categoryId) ?? "Other" } : null,
    paidBy: r.paidBy ? { id: r.paidBy, name: mn.get(r.paidBy) ?? "Former member" } : null,
    /** Paying a card or loan is a transfer into a liability: still never spending. */
    isCardPayment: r.type === "transfer" && !!r.toAccountId && isLiability(an.get(r.toAccountId)?.kind ?? ""),
  }));
}

const fromDebts = () => new HTTPException(409, { message: "This came from Debts. Change it there." });

/** In a shared workspace, a transaction (and the XP it earned) is its recorder's or an admin's to change. */
export function assertCanChange(ctx: Ctx, createdBy: string | null) {
  if (createdBy && createdBy !== ctx.userId && !ctx.isAdmin)
    throw new HTTPException(403, { message: "Only the person who recorded this, or an admin, can change it" });
}

export async function createTransaction(
  ctx: Ctx,
  input: TxIn,
  opts: { source?: string; sourceRef?: string; db?: Db; pesos?: boolean } = {},
) {
  const db = opts.db ?? ctx.db;
  await checkTx({ ...ctx, db }, input);
  const fx = await money(db, ctx, input, opts.pesos);
  const occurredOn = input.occurredOn ?? ctx.today;
  if (occurredOn > addDays(ctx.today, 366)) throw bad("That date is too far ahead");
  const [row] = await db
    .insert(X)
    .values({
      workspaceId: ctx.workspaceId,
      createdBy: ctx.userId,
      type: input.type,
      amount: fx.amount,
      baseAmount: fx.baseAmount,
      toAmount: fx.toAmount,
      accountId: input.accountId,
      toAccountId: input.type === "transfer" ? input.toAccountId! : null,
      categoryId: input.type === "transfer" ? null : (input.categoryId ?? null),
      occurredOn,
      payee: input.payee || null,
      note: input.note || null,
      paidBy: input.paidBy ?? ctx.userId,
      source: opts.source ?? "manual",
      sourceRef: opts.sourceRef ?? null,
    })
    .returning();
  let xp = 0;
  if (input.type !== "transfer" && occurredOn === ctx.today && (await moneyXpToday(db, ctx)) < MONEY_XP_PER_DAY) {
    if (
      await awardXp(db, {
        userId: ctx.userId,
        amount: XP.log,
        sourceType: "money_tx",
        sourceId: row!.id,
        localDate: ctx.today,
      })
    )
      xp = XP.log;
  }
  const [tx] = await decorate({ ...ctx, db }, [row!]);
  return { transaction: tx!, xp, progress: xp ? await getProgress(db, ctx.userId, ctx.today) : null };
}

export async function updateTransaction(ctx: Ctx, id: string, patch: z.infer<typeof transactionUpdate>) {
  const [cur] = await ctx.db
    .select()
    .from(X)
    .where(and(eq(X.id, id), eq(X.workspaceId, ctx.workspaceId), isNull(X.deletedAt)));
  if (!cur) return null;
  assertCanChange(ctx, cur.createdBy);
  if (cur.source === "debt") throw fromDebts();
  const next = {
    ...cur,
    ...Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined)),
  } as typeof cur;
  await checkTx(ctx, next);
  // Re-priced only when what moved changed, so editing a note doesn't re-value an old transaction.
  const moved = ["type", "amount", "accountId", "toAccountId", "toAmount"].some(
    (k) => (patch as Record<string, unknown>)[k] !== undefined,
  );
  const fx = moved
    ? await money(ctx.db, ctx, { ...next, toAmount: patch.toAmount !== undefined ? patch.toAmount : null })
    : { amount: next.amount, baseAmount: cur.baseAmount, toAmount: cur.toAmount };
  await ctx.db
    .update(X)
    .set({
      type: next.type,
      amount: fx.amount,
      baseAmount: fx.baseAmount,
      toAmount: next.type === "transfer" ? fx.toAmount : null,
      accountId: next.accountId,
      toAccountId: next.type === "transfer" ? next.toAccountId : null,
      categoryId: next.type === "transfer" ? null : next.categoryId,
      occurredOn: next.occurredOn,
      payee: next.payee || null,
      note: next.note || null,
      paidBy: next.paidBy,
    })
    .where(eq(X.id, id));
  const [row] = await ctx.db.select().from(X).where(eq(X.id, id));
  return (await decorate(ctx, [row!]))[0]!;
}

/** Soft delete so the web app can offer Undo; today's XP for it is taken back. */
export async function deleteTransaction(ctx: Ctx, id: string) {
  return ctx.db.transaction(async (tx) => {
    const [cur] = await tx
      .select({ createdBy: X.createdBy, source: X.source, sourceRef: X.sourceRef })
      .from(X)
      .where(and(eq(X.id, id), eq(X.workspaceId, ctx.workspaceId), isNull(X.deletedAt)));
    if (!cur) return false;
    assertCanChange(ctx, cur.createdBy);
    if (cur.source === "debt") throw fromDebts();
    const rows = await tx
      .update(X)
      .set({ deletedAt: new Date() })
      .where(and(eq(X.id, id), eq(X.workspaceId, ctx.workspaceId), isNull(X.deletedAt)))
      .returning({ id: X.id });
    if (rows.length) await revokeTodayXp(tx, "money_tx", [id], ctx.today);
    // Undoing a bill payment puts the bill back on that due date.
    const [billId, due] = cur.source === "bill" ? (cur.sourceRef ?? "").split(":") : [];
    if (rows.length && billId && due)
      await tx
        .update(schema.moneyBills)
        .set({ nextDue: due })
        .where(
          and(
            eq(schema.moneyBills.id, billId),
            eq(schema.moneyBills.workspaceId, ctx.workspaceId),
            sql`(${schema.moneyBills.nextDue} is null or ${schema.moneyBills.nextDue} > ${due}::date)`,
          ),
        );
    return rows.length > 0;
  });
}

export async function restoreTransaction(ctx: Ctx, id: string) {
  const [cur] = await ctx.db
    .select({ createdBy: X.createdBy, source: X.source, sourceRef: X.sourceRef })
    .from(X)
    .where(and(eq(X.id, id), eq(X.workspaceId, ctx.workspaceId)));
  if (!cur) return null;
  assertCanChange(ctx, cur.createdBy);
  if (cur.source === "debt") throw fromDebts();
  const [billId, due] = cur.source === "bill" ? (cur.sourceRef ?? "").split(":") : [];
  if (billId && due) {
    // Redo: the bill moves past that due date again.
    const [b] = await ctx.db.select().from(schema.moneyBills).where(eq(schema.moneyBills.id, billId));
    if (b?.nextDue === due)
      await ctx.db
        .update(schema.moneyBills)
        .set({ nextDue: billNext(b, due) })
        .where(eq(schema.moneyBills.id, billId));
  }
  const rows = await ctx.db
    .update(X)
    .set({ deletedAt: null })
    .where(and(eq(X.id, id), eq(X.workspaceId, ctx.workspaceId), sql`${X.deletedAt} is not null`))
    .returning();
  return rows.length ? (await decorate(ctx, rows))[0]! : null;
}

function cursorOf(r: { occurredOn: string; createdAt: Date; id: string }) {
  return Buffer.from(`${r.occurredOn}|${r.createdAt.toISOString()}|${r.id}`).toString("base64url");
}
function parseCursor(c: string) {
  const [d, t, id] = Buffer.from(c, "base64url").toString().split("|");
  if (!d || !t || !id || !/^\d{4}-\d{2}-\d{2}$/.test(d) || Number.isNaN(Date.parse(t)) || !/^[0-9a-f-]{36}$/.test(id))
    throw bad("Bad cursor");
  return { d, t: new Date(t), id };
}

export async function listTransactions(ctx: Ctx, q: z.infer<typeof transactionQuery>) {
  const conds = [eq(X.workspaceId, ctx.workspaceId), isNull(X.deletedAt)];
  if (q.account) conds.push(or(eq(X.accountId, q.account), eq(X.toAccountId, q.account))!);
  if (q.category) conds.push(eq(X.categoryId, q.category));
  if (q.type) conds.push(eq(X.type, q.type));
  if (q.from) conds.push(gte(X.occurredOn, q.from));
  if (q.to) conds.push(lte(X.occurredOn, q.to));
  if (q.q) {
    const like = `%${q.q.replace(/[\\%_]/g, (m) => `\\${m}`)}%`;
    conds.push(or(ilike(X.payee, like), ilike(X.note, like))!);
  }
  const [totals] = await ctx.db
    .select({
      spent: sql<string>`coalesce(sum(${baseAmt}) filter (where ${X.type} = 'expense'), 0)`,
      income: sql<string>`coalesce(sum(${baseAmt}) filter (where ${X.type} = 'income'), 0)`,
      transfers: sql<string>`count(*) filter (where ${X.type} = 'transfer')`,
      n: count(),
    })
    .from(X)
    .where(and(...conds, isFlow));
  const page = [...conds];
  if (q.cursor) {
    const c = parseCursor(q.cursor);
    page.push(sql`(${X.occurredOn}, ${X.createdAt}, ${X.id}) < (${c.d}::date, ${c.t}, ${c.id}::uuid)`);
  }
  const rows = await ctx.db
    .select(txCols)
    .from(X)
    .where(and(...page))
    .orderBy(desc(X.occurredOn), desc(X.createdAt), desc(X.id))
    .limit(q.limit + 1);
  const more = rows.length > q.limit;
  const items = await decorate(ctx, rows.slice(0, q.limit));
  return {
    items,
    nextCursor: more ? cursorOf(rows[q.limit - 1]!) : null,
    summary: {
      spent: Number(totals?.spent ?? 0),
      income: Number(totals?.income ?? 0),
      transfers: Number(totals?.transfers ?? 0),
      count: totals?.n ?? 0,
    },
  };
}

/* ---------- Overview & budgets ---------- */
const monthRange = (ym: string) => {
  const [y, m] = ym.split("-").map(Number) as [number, number];
  const next = m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`;
  return { from: `${ym}-01`, toExcl: `${next}-01` };
};
const prevMonth = (ym: string) => {
  const [y, m] = ym.split("-").map(Number) as [number, number];
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`;
};

async function spentByCategory(ctx: Ctx, from: string, toExcl: string) {
  return ctx.db
    .select({ categoryId: X.categoryId, spent: sql<string>`sum(${baseAmt})` })
    .from(X)
    .where(
      and(
        eq(X.workspaceId, ctx.workspaceId),
        isNull(X.deletedAt),
        isFlow,
        eq(X.type, "expense"),
        gte(X.occurredOn, from),
        sql`${X.occurredOn} < ${toExcl}::date`,
      ),
    )
    .groupBy(X.categoryId);
}

export async function listBudgets(ctx: Ctx, ym: string) {
  await ensureCategories(ctx);
  const { from, toExcl } = monthRange(ym);
  const [budgets, spent, cats] = await Promise.all([
    ctx.db.select().from(B).where(eq(B.workspaceId, ctx.workspaceId)),
    spentByCategory(ctx, from, toExcl),
    ctx.db.select({ id: C.id, name: C.name }).from(C).where(eq(C.workspaceId, ctx.workspaceId)),
  ]);
  const sm = new Map(spent.map((s) => [s.categoryId, Number(s.spent)]));
  const cn = new Map(cats.map((c) => [c.id, c.name]));
  return budgets
    .map((b) => ({
      id: b.id,
      categoryId: b.categoryId,
      category: cn.get(b.categoryId) ?? "Other",
      limit: b.monthlyLimit,
      spent: sm.get(b.categoryId) ?? 0,
      alertAt80: b.alertAt80,
    }))
    .sort((a, b) => b.spent / b.limit - a.spent / a.limit);
}

export async function createBudget(ctx: Ctx, input: z.infer<typeof budgetInput>) {
  const [c] = await ctx.db
    .select({ kind: C.kind })
    .from(C)
    .where(and(eq(C.id, input.categoryId), eq(C.workspaceId, ctx.workspaceId)));
  if (c?.kind !== "expense") throw bad("Budgets are for expense categories");
  const [row] = await ctx.db
    .insert(B)
    .values({
      workspaceId: ctx.workspaceId,
      createdBy: ctx.userId,
      categoryId: input.categoryId,
      monthlyLimit: input.monthlyLimit,
      alertAt80: input.alertAt80 ?? true,
    })
    .onConflictDoNothing()
    .returning({ id: B.id });
  if (!row) throw new HTTPException(409, { message: "That category already has a budget" });
  return row;
}

export async function updateBudget(ctx: Ctx, id: string, patch: z.infer<typeof budgetUpdate>) {
  const rows = await ctx.db
    .update(B)
    .set(patch)
    .where(and(eq(B.id, id), eq(B.workspaceId, ctx.workspaceId)))
    .returning({ id: B.id });
  return rows[0] ?? null;
}

export async function deleteBudget(ctx: Ctx, id: string) {
  const rows = await ctx.db
    .delete(B)
    .where(and(eq(B.id, id), eq(B.workspaceId, ctx.workspaceId)))
    .returning({ id: B.id });
  return rows.length > 0;
}

export async function overview(ctx: Ctx, ym = ctx.today.slice(0, 7)) {
  await ensureCategories(ctx);
  const accounts = await listAccounts(ctx);
  // Totals are in pesos at today's rate; an account without a rate yet is left out and named instead.
  const assets = accounts.filter((a) => !a.liability).reduce((s, a) => s + (a.balanceBase ?? 0), 0);
  const owed = accounts.filter((a) => a.liability).reduce((s, a) => s + (a.balanceBase ?? 0), 0);
  const noRate = [...new Set(accounts.filter((a) => a.balanceBase === null).map((a) => a.currency))];
  // What you owe isn't only cards: unpaid loans and money borrowed from people count too, and money people owe
  // you is yours. (plans.ts imports this file, so it's loaded lazily.)
  const plans = await import("./plans.ts");
  const [loans, debts] = await Promise.all([plans.listLoans(ctx), plans.listDebts(ctx)]);
  // A plan that pays down a loan account is already in that account's balance.
  const loansLeft = loans.filter((l) => !l.payToAccountId).reduce((s, l) => s + l.remaining, 0);
  const open = debts.filter((d) => !d.settled);
  const toPeople = open.filter((d) => d.direction === "i_owe").reduce((s, d) => s + d.left, 0);
  const owedToYou = open.filter((d) => d.direction === "they_owe").reduce((s, d) => s + d.left, 0);
  const { from, toExcl } = monthRange(ym);
  const isCurrent = ym === ctx.today.slice(0, 7);
  // Last month up to the same day, so a half-finished month is compared fairly.
  const lm = monthRange(prevMonth(ym));
  const lmLast = addDays(lm.toExcl, -1);
  const sameDay = addDays(lm.from, Number(ctx.today.slice(8)) - 1);
  const lmEnd = isCurrent && sameDay < lmLast ? sameDay : lmLast; // inclusive
  const sums = async (f: string, tEx: string) => {
    const [r] = await ctx.db
      .select({
        spent: sql<string>`coalesce(sum(${baseAmt}) filter (where ${X.type} = 'expense'), 0)`,
        income: sql<string>`coalesce(sum(${baseAmt}) filter (where ${X.type} = 'income'), 0)`,
      })
      .from(X)
      .where(
        and(
          eq(X.workspaceId, ctx.workspaceId),
          isNull(X.deletedAt),
          isFlow,
          gte(X.occurredOn, f),
          sql`${X.occurredOn} < ${tEx}::date`,
        ),
      );
    return { spent: Number(r?.spent ?? 0), income: Number(r?.income ?? 0) };
  };
  const [cur, last, byCat, budgets, recentRows] = await Promise.all([
    sums(from, toExcl),
    sums(lm.from, addDays(lmEnd, 1)),
    spentByCategory(ctx, from, toExcl),
    listBudgets(ctx, ym),
    ctx.db
      .select(txCols)
      .from(X)
      .where(and(eq(X.workspaceId, ctx.workspaceId), isNull(X.deletedAt)))
      .orderBy(desc(X.occurredOn), desc(X.createdAt))
      .limit(6),
  ]);
  const cats = await ctx.db.select({ id: C.id, name: C.name }).from(C).where(eq(C.workspaceId, ctx.workspaceId));
  const cn = new Map(cats.map((c) => [c.id, c.name]));
  const limits = new Map(budgets.map((b) => [b.categoryId, b.limit]));
  const categories = byCat
    .map((r) => ({
      categoryId: r.categoryId,
      name: r.categoryId ? (cn.get(r.categoryId) ?? "Other") : "Uncategorised",
      spent: Number(r.spent),
      limit: r.categoryId ? (limits.get(r.categoryId) ?? null) : null,
    }))
    .sort((a, b) => b.spent - a.spent);

  let shared: { members: { id: string; name: string; paid: number; net: number }[] } | null = null;
  const [ws] = await ctx.db
    .select({ kind: schema.organization.kind })
    .from(schema.organization)
    .where(eq(schema.organization.id, ctx.workspaceId));
  if (ws?.kind === "shared") {
    const members = await listMembers(ctx.db, ctx.workspaceId);
    const paid = await ctx.db
      .select({ who: X.paidBy, total: sql<string>`sum(${baseAmt})` })
      .from(X)
      .where(
        and(
          eq(X.workspaceId, ctx.workspaceId),
          isNull(X.deletedAt),
          isFlow,
          eq(X.type, "expense"),
          gte(X.occurredOn, from),
          sql`${X.occurredOn} < ${toExcl}::date`,
        ),
      )
      .groupBy(X.paidBy);
    const pm = new Map(paid.map((p) => [p.who, Number(p.total)]));
    const share = members.length ? cur.spent / members.length : 0;
    // Even split: positive net means the others owe this member.
    shared = {
      members: members.map((m) => ({
        id: m.id,
        name: m.name,
        paid: pm.get(m.id) ?? 0,
        net: Math.round((pm.get(m.id) ?? 0) - share),
      })),
    };
  }

  // What went toward what you owe this month: loan instalments, payments into card and loan accounts, and
  // money paid back to people. Shown beside "You owe" so the total reads as something that's shrinking.
  const [pd] = await ctx.db
    .select({ n: sql<string>`coalesce(sum(${baseAmt}), 0)` })
    .from(X)
    .where(
      and(
        eq(X.workspaceId, ctx.workspaceId),
        isNull(X.deletedAt),
        gte(X.occurredOn, from),
        sql`${X.occurredOn} < ${toExcl}::date`,
        sql`(${X.source} = 'loan' or (${X.type} = 'transfer' and ${X.toAccountId} in (select ${A.id} from ${A} where ${A.kind} in ('credit_card', 'bnpl', 'loan'))))`,
      ),
    );
  const toPeoplePaid = debts
    .filter((d) => d.direction === "i_owe")
    .flatMap((d) => d.payments)
    .filter((p) => p.paidOn >= from && p.paidOn < toExcl)
    .reduce((s, p) => s + p.amount, 0);

  // The headline totals, shown the way this workspace chose: each currency on its own, or all in one.
  const prefs = await getPrefs(ctx);
  const pesoGroup = {
    currency: "PHP",
    assets,
    owed: -owed + loansLeft + toPeople,
    owedParts: { accounts: -owed, loans: loansLeft, people: toPeople },
    owedToYou,
    paidDown: Number(pd?.n ?? 0) + toPeoplePaid,
    spent: cur.spent,
    income: cur.income,
    lastSpent: last.spent,
  };
  let groups: (typeof pesoGroup)[];
  let missingRate: string | null = null;
  if (prefs.totals === "convert") {
    const r = (await ratesFor(ctx, [prefs.currency])).get(prefs.currency);
    if (!r) missingRate = prefs.currency;
    const k = r ? 1 / r.phpPerUnit : 1;
    const c = (n: number) => Math.round(n * k);
    groups = [
      {
        currency: r ? prefs.currency : "PHP",
        assets: c(pesoGroup.assets),
        owed: c(pesoGroup.owed),
        owedParts: {
          accounts: c(pesoGroup.owedParts.accounts),
          loans: c(pesoGroup.owedParts.loans),
          people: c(pesoGroup.owedParts.people),
        },
        owedToYou: c(owedToYou),
        paidDown: c(pesoGroup.paidDown),
        spent: c(cur.spent),
        income: c(cur.income),
        lastSpent: c(last.spent),
      },
    ];
  } else {
    groups = await separateTotals(ctx, accounts, {
      from,
      toExcl,
      lastFrom: lm.from,
      lastToExcl: addDays(lmEnd, 1),
      // Loans, debts and money owed to you are kept in pesos.
      peso: { loans: loansLeft, people: toPeople, owedToYou, peoplePaid: toPeoplePaid },
    });
  }
  return {
    month: ym,
    today: ctx.today,
    netWorth: assets + owedToYou + owed - loansLeft - toPeople,
    /** Paid toward what you owe in this month. */
    paidDown: Number(pd?.n ?? 0) + toPeoplePaid,
    assets,
    owed: -owed + loansLeft + toPeople,
    /** The parts of `owed`, and money owed to you, for the breakdown under the totals. */
    owedParts: { accounts: -owed, loans: loansLeft, people: toPeople },
    owedToYou,
    /** Currencies of accounts left out of the totals because there's no rate for them yet. */
    noRate,
    /** The headline totals as chosen: one group per currency, or a single converted one. */
    display: { totals: prefs.totals as "separate" | "convert", currency: prefs.currency, missingRate },
    groups,
    accounts,
    totals: { ...cur, lastMonthSpentToDate: last.spent },
    categories,
    budgets,
    recent: await decorate(ctx, recentRows),
    shared,
  };
}

/* ---------- Exchange rates ---------- */
/** Rates for every currency your accounts use (other than pesos). */
export async function listRates(ctx: Ctx) {
  const used = await ctx.db
    .selectDistinct({ code: A.currency })
    .from(A)
    .where(and(eq(A.workspaceId, ctx.workspaceId), isNull(A.archivedAt)));
  return rateDetails(
    ctx,
    used.map((u) => u.code),
  );
}
export async function saveRate(ctx: Ctx, input: z.infer<typeof fxOverrideInput>) {
  await setRate(ctx, input.code, input.phpPerUnit);
  return (await rateDetails(ctx, [input.code]))[0]!;
}

/* ---------- How totals are shown ---------- */
const P = schema.moneyPrefs;
export async function getPrefs(ctx: Ctx) {
  const [row] = await ctx.db.select().from(P).where(eq(P.workspaceId, ctx.workspaceId));
  return { totals: row?.totals ?? "separate", currency: row?.currency ?? "PHP" };
}
export async function savePrefs(ctx: Ctx, input: z.infer<typeof moneyPrefsInput>) {
  const v = { totals: input.totals, currency: input.currency ?? "PHP" };
  await ctx.db
    .insert(P)
    .values({ workspaceId: ctx.workspaceId, ...v })
    .onConflictDoUpdate({ target: P.workspaceId, set: v });
  return v;
}

/** Each currency's own totals, in that currency, with nothing converted. Pesos come first. */
async function separateTotals(
  ctx: Ctx,
  accounts: { currency: string; liability: boolean; balance: number }[],
  o: {
    from: string;
    toExcl: string;
    lastFrom: string;
    lastToExcl: string;
    peso: { loans: number; people: number; owedToYou: number; peoplePaid: number };
  },
) {
  const flows = (f: string, tEx: string) =>
    ctx.db
      .select({
        currency: A.currency,
        spent: sql<string>`coalesce(sum(${X.amount}) filter (where ${X.type} = 'expense'), 0)`,
        income: sql<string>`coalesce(sum(${X.amount}) filter (where ${X.type} = 'income'), 0)`,
      })
      .from(X)
      .innerJoin(A, eq(A.id, X.accountId))
      .where(
        and(
          eq(X.workspaceId, ctx.workspaceId),
          isNull(X.deletedAt),
          isFlow,
          gte(X.occurredOn, f),
          sql`${X.occurredOn} < ${tEx}::date`,
        ),
      )
      .groupBy(A.currency);
  const [now, before, paid] = await Promise.all([
    flows(o.from, o.toExcl),
    flows(o.lastFrom, o.lastToExcl),
    ctx.db
      .select({ currency: A.currency, n: sql<string>`coalesce(sum(${X.amount}), 0)` })
      .from(X)
      .innerJoin(A, eq(A.id, X.accountId))
      .where(
        and(
          eq(X.workspaceId, ctx.workspaceId),
          isNull(X.deletedAt),
          gte(X.occurredOn, o.from),
          sql`${X.occurredOn} < ${o.toExcl}::date`,
          sql`(${X.source} = 'loan' or (${X.type} = 'transfer' and ${X.toAccountId} in (select ${A.id} from ${A} where ${A.kind} in ('credit_card', 'bnpl', 'loan'))))`,
        ),
      )
      .groupBy(A.currency),
  ]);
  const codes = [...new Set(["PHP", ...accounts.map((a) => a.currency), ...now.map((r) => r.currency)])].sort((a, b) =>
    a === "PHP" ? -1 : b === "PHP" ? 1 : a.localeCompare(b),
  );
  const by = <T extends { currency: string }>(rows: T[], code: string) => rows.find((r) => r.currency === code);
  return codes.map((code) => {
    const mine = accounts.filter((a) => a.currency === code);
    const onAccounts = -mine.filter((a) => a.liability).reduce((s, a) => s + a.balance, 0);
    const php = code === "PHP";
    const loans = php ? o.peso.loans : 0;
    const people = php ? o.peso.people : 0;
    return {
      currency: code,
      assets: mine.filter((a) => !a.liability).reduce((s, a) => s + a.balance, 0),
      owed: onAccounts + loans + people,
      owedParts: { accounts: onAccounts, loans, people },
      owedToYou: php ? o.peso.owedToYou : 0,
      paidDown: Number(by(paid, code)?.n ?? 0) + (php ? o.peso.peoplePaid : 0),
      spent: Number(by(now, code)?.spent ?? 0),
      income: Number(by(now, code)?.income ?? 0),
      lastSpent: Number(by(before, code)?.spent ?? 0),
    };
  });
}

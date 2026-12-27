import { and, asc, eq, inArray, isNull, lte, or, schema, sql, sum } from "@gawi/db";
import {
  type billInput,
  type billPay,
  type billUpdate,
  type debtInput,
  type debtPayment,
  type debtUpdate,
  INSTITUTIONS,
  isLiability,
  type loanInput,
  type loanPay,
  loanSchedule,
  type loanUpdate,
  type savingsContribution,
  type savingsInput,
  type savingsUpdate,
} from "@gawi/validation";
import { HTTPException } from "hono/http-exception";
import type { z } from "zod";
import type { Ctx } from "../../lib/ctx.ts";
import { addDays } from "../../lib/dates.ts";
import { isValidRule, nthOccurrence, withUntil } from "../../lib/recurrence.ts";
import { awardXp, getProgress, revokeTodayXp, XP } from "../../lib/xp.ts";
import { syncGoals } from "../goals/service.ts";
import { billNext, billRepeatText, CUSTOM } from "./bill-schedule.ts";
import { assertCanChange, createTransaction, listAccounts } from "./service.ts";

const A = schema.moneyAccounts;
const C = schema.moneyCategories;
const X = schema.moneyTransactions;
const BL = schema.moneyBills;
const LN = schema.moneyLoans;
const DB = schema.moneyDebts;
const DP = schema.moneyDebtPayments;
const SG = schema.moneySavingsGoals;
const SC = schema.moneySavingsContributions;
const bad = (message: string) => new HTTPException(400, { message });
/** A Drizzle transaction has the same query API as the pool; the service functions take either. */
const asDb = (tx: unknown) => tx as Ctx["db"];

async function checkRefs(
  ctx: Ctx,
  refs: { accountId?: string | null; categoryId?: string | null; payToAccountId?: string | null },
  type: "expense" | "income" = "expense",
) {
  if (type === "income" && refs.payToAccountId) throw bad("Income can't pay down a loan");
  if (refs.payToAccountId) {
    const [a] = await ctx.db
      .select({ kind: A.kind })
      .from(A)
      .where(and(eq(A.id, refs.payToAccountId), eq(A.workspaceId, ctx.workspaceId)));
    if (!a || !isLiability(a.kind)) throw bad("Pick a loan or card account to pay down");
    if (refs.accountId === refs.payToAccountId) throw bad("Pay from a different account than the one you pay down");
  }
  if (refs.accountId) {
    const [a] = await ctx.db
      .select({ id: A.id })
      .from(A)
      .where(and(eq(A.id, refs.accountId), eq(A.workspaceId, ctx.workspaceId)));
    if (!a) throw bad("Pick an account in this workspace");
  }
  if (refs.categoryId) {
    const [c] = await ctx.db
      .select({ kind: C.kind })
      .from(C)
      .where(and(eq(C.id, refs.categoryId), eq(C.workspaceId, ctx.workspaceId)));
    if (c?.kind !== type) throw bad(type === "income" ? "Pick an income category" : "Pick an expense category");
  }
}

const billType = (t: string) => (t === "income" ? "income" : "expense") as "expense" | "income";

/* ---------- Bills ---------- */
export async function listBills(ctx: Ctx) {
  const rows = await ctx.db
    .select()
    .from(BL)
    .where(and(eq(BL.workspaceId, ctx.workspaceId), isNull(BL.archivedAt)))
    .orderBy(sql`${BL.nextDue} asc nulls last`, asc(BL.name));
  if (!rows.length) return [];
  const last = await ctx.db
    .select({
      ref: X.sourceRef,
      amount: sql<number>`coalesce(${X.baseAmount}, ${X.amount})::float8`,
      own: X.amount,
      currency: A.currency,
      on: X.occurredOn,
      account: A.name,
    })
    .from(X)
    .innerJoin(A, eq(A.id, X.accountId))
    .where(and(eq(X.workspaceId, ctx.workspaceId), eq(X.source, "bill"), isNull(X.deletedAt)))
    .orderBy(sql`${X.occurredOn} desc`, sql`${X.createdAt} desc`);
  // Bills report pesos; income reports what landed, in that account's currency.
  const lastPaid = new Map<
    string,
    { amount: number; on: string; account: string; own: number; currency: string }
  >();
  for (const l of last) {
    const id = l.ref?.split(":")[0];
    if (id && !lastPaid.has(id))
      lastPaid.set(id, { amount: l.amount, on: l.on, account: l.account, own: l.own, currency: l.currency });
  }
  return rows.map((b) => ({
    id: b.id,
    name: b.name,
    type: billType(b.type),
    currency: b.currency,
    amount: b.amount,
    recurrence: b.recurrence,
    repeatText: billRepeatText(b),
    nextDue: b.nextDue,
    dueDates: b.recurrence === CUSTOM ? [...new Set(b.dueDates ?? [])].sort() : null,
    accountId: b.accountId,
    categoryId: b.categoryId,
    payToAccountId: b.payToAccountId,
    lastPaid: lastPaid.get(b.id) ?? null,
    overdue: !!b.nextDue && b.nextDue < ctx.today,
  }));
}

/** Custom dates: sorted, unique, at least one. Rules: no stored dates. */
function schedule(recurrence: string, dueDates: string[] | null | undefined) {
  if (recurrence !== CUSTOM) {
    if (!isValidRule(recurrence)) throw bad("That repeat rule isn't supported");
    return null;
  }
  const dates = [...new Set(dueDates ?? [])].sort();
  if (!dates.length) throw bad("Pick at least one due date");
  return dates;
}

/** "After 6 payments" becomes the rule's last day: the 6th due date counting the next one. */
function endAfter(recurrence: string, nextDue: string | null, n: number | undefined) {
  if (!n || recurrence === CUSTOM) return recurrence;
  if (!nextDue || !isValidRule(recurrence)) throw bad("Pick the next due date first");
  const last = nthOccurrence(recurrence, nextDue, n);
  if (!last) throw bad("That many payments goes past 50 years");
  return withUntil(recurrence, last);
}

/** Only income may be in another currency: bills, loans and debts are kept in pesos. */
function checkCurrency(type: "expense" | "income", currency: string | undefined) {
  if (type === "expense" && currency && currency !== "PHP") throw bad("Bills are kept in pesos");
}

export async function createBill(ctx: Ctx, { endsAfter, ...raw }: z.infer<typeof billInput>) {
  checkCurrency(raw.type ?? "expense", raw.currency);
  const input = { ...raw, recurrence: endAfter(raw.recurrence, raw.nextDue, endsAfter) };
  const dates = schedule(input.recurrence, input.dueDates);
  await checkRefs(ctx, input, input.type);
  const [row] = await ctx.db
    .insert(BL)
    .values({
      ...input,
      dueDates: dates,
      // With picked dates, the first one is next due.
      nextDue: dates ? dates[0]! : input.nextDue,
      workspaceId: ctx.workspaceId,
      createdBy: ctx.userId,
    })
    .returning({ id: BL.id });
  return (await listBills(ctx)).find((b) => b.id === row!.id)!;
}

export async function updateBill(ctx: Ctx, id: string, patch: z.infer<typeof billUpdate>) {
  const [own] = await ctx.db
    .select({ type: BL.type })
    .from(BL)
    .where(and(eq(BL.id, id), eq(BL.workspaceId, ctx.workspaceId)));
  if (!own) return null;
  await checkRefs(ctx, patch, patch.type ?? billType(own.type));
  checkCurrency(patch.type ?? billType(own.type), patch.currency);
  const { archived, endsAfter, ...fields } = patch;
  const rest: Omit<typeof fields, "nextDue"> & { nextDue?: string | null } = fields;
  if (patch.recurrence !== undefined || patch.dueDates !== undefined || endsAfter) {
    const [cur] = await ctx.db
      .select({ recurrence: BL.recurrence, nextDue: BL.nextDue })
      .from(BL)
      .where(and(eq(BL.id, id), eq(BL.workspaceId, ctx.workspaceId)));
    if (!cur) return null;
    const recurrence = endAfter(patch.recurrence ?? cur.recurrence, patch.nextDue ?? cur.nextDue, endsAfter);
    if (recurrence !== cur.recurrence) rest.recurrence = recurrence;
    const dates = schedule(recurrence, patch.dueDates);
    rest.dueDates = dates;
    if (dates) {
      // Editing the list keeps already-paid dates behind you: next due is the first picked date on or after
      // the current one. Switching from a rule starts at the earliest picked date.
      const from = cur.recurrence === CUSTOM ? cur.nextDue : null;
      rest.nextDue = (from ? dates.find((d) => d >= from) : dates[0]) ?? null;
    }
  }
  const rows = await ctx.db
    .update(BL)
    .set({ ...rest, ...(archived !== undefined ? { archivedAt: archived ? new Date() : null } : {}) })
    .where(and(eq(BL.id, id), eq(BL.workspaceId, ctx.workspaceId)))
    .returning({ id: BL.id });
  return rows.length ? ((await listBills(ctx)).find((b) => b.id === id) ?? { id, archived: true }) : null;
}

export async function deleteBill(ctx: Ctx, id: string) {
  const rows = await ctx.db
    .delete(BL)
    .where(and(eq(BL.id, id), eq(BL.workspaceId, ctx.workspaceId)))
    .returning({ id: BL.id });
  return rows.length > 0;
}

async function bill(ctx: Ctx, id: string) {
  const [b] = await ctx.db
    .select()
    .from(BL)
    .where(and(eq(BL.id, id), eq(BL.workspaceId, ctx.workspaceId), isNull(BL.archivedAt)));
  return b ?? null;
}

/** Pay the current occurrence: writes the real expense, then moves the bill to its next due date. */
export async function payBill(ctx: Ctx, id: string, input: z.infer<typeof billPay>) {
  const b = await bill(ctx, id);
  if (!b) return null;
  if (!b.nextDue) throw bad("This bill has no more due dates");
  const due = b.nextDue;
  return ctx.db.transaction(async (tx) => {
    // Lock the bill so two quick clicks can't pay the same occurrence twice.
    const [locked] = await tx.select({ nextDue: BL.nextDue }).from(BL).where(eq(BL.id, id)).for("update");
    if (locked?.nextDue !== due)
      throw new HTTPException(409, { message: "That bill was just updated. Refresh and try again." });
    if (b.payToAccountId === input.accountId) throw bad("Pay from a different account than the one you pay down");
    const on = input.paidOn ?? ctx.today;
    // Income lands in the account; paying down a loan or card account moves the money there (it was already
    // counted when borrowed); anything else is spent.
    const r = await createTransaction(
      ctx,
      billType(b.type) === "income"
        ? {
            type: "income",
            amount: input.amount,
            accountId: input.accountId,
            categoryId: b.categoryId,
            occurredOn: on,
            payee: b.name,
          }
        : b.payToAccountId
        ? {
            type: "transfer",
            amount: input.amount,
            accountId: input.accountId,
            toAccountId: b.payToAccountId,
            occurredOn: on,
            payee: b.name,
          }
        : {
            type: "expense",
            amount: input.amount,
            accountId: input.accountId,
            categoryId: b.categoryId,
            occurredOn: on,
            payee: b.name,
          },
      // Income is entered as what landed, in the receiving account's own currency; bills are in pesos.
      { source: "bill", sourceRef: `${b.id}:${due}`, db: asDb(tx), pesos: billType(b.type) !== "income" },
    );
    await tx
      .update(BL)
      .set({ nextDue: billNext(b, due) })
      .where(eq(BL.id, id));
    return r;
  });
}

export async function skipBill(ctx: Ctx, id: string) {
  const b = await bill(ctx, id);
  if (!b?.nextDue) return null;
  await ctx.db
    .update(BL)
    .set({ nextDue: billNext(b, b.nextDue) })
    .where(and(eq(BL.id, id), eq(BL.nextDue, b.nextDue)));
  return (await listBills(ctx)).find((x) => x.id === id) ?? null;
}

/* ---------- Loans ---------- */
const inst = (id: string | null, other: string | null) => {
  const i = INSTITUTIONS.find((x) => x.id === id);
  return i
    ? { id: i.id, name: i.name, short: i.short }
    : other
      ? { id: null, name: other, short: other.slice(0, 2).toUpperCase() }
      : null;
};

export async function listLoans(ctx: Ctx, id?: string) {
  const rows = await ctx.db
    .select()
    .from(LN)
    .where(and(eq(LN.workspaceId, ctx.workspaceId), id ? eq(LN.id, id) : isNull(LN.archivedAt)))
    .orderBy(asc(LN.createdAt));
  if (!rows.length) return [];
  const paidRows = await ctx.db
    .select({
      ref: X.sourceRef,
      n: sql<number>`count(*)::int`,
      total: sql<string>`sum(coalesce(${X.baseAmount}, ${X.amount}))`,
    })
    .from(X)
    .where(
      and(
        eq(X.workspaceId, ctx.workspaceId),
        eq(X.source, "loan"),
        isNull(X.deletedAt),
        inArray(
          X.sourceRef,
          rows.map((r) => r.id),
        ),
      ),
    )
    .groupBy(X.sourceRef);
  const paid = new Map(paidRows.map((p) => [p.ref, { n: p.n, total: Number(p.total ?? 0) }]));
  return rows.map((l) => {
    const schedule = loanSchedule(l.principal, l.annualRateBp, l.termMonths, l.firstDue);
    const p = paid.get(l.id) ?? { n: 0, total: 0 };
    const made = Math.min(p.n, schedule.length);
    const next = schedule[made] ?? null;
    return {
      id: l.id,
      name: l.name,
      institution: inst(l.institutionId, l.institutionOther),
      principal: l.principal,
      annualRateBp: l.annualRateBp,
      termMonths: l.termMonths,
      firstDue: l.firstDue,
      accountId: l.accountId,
      payToAccountId: l.payToAccountId,
      payment: schedule[0]?.payment ?? 0,
      paidCount: made,
      paidTotal: p.total,
      remaining: made === 0 ? l.principal : (schedule[made - 1]?.balance ?? 0),
      principalRepaid: l.principal - (made === 0 ? l.principal : (schedule[made - 1]?.balance ?? 0)),
      totalInterest: schedule.reduce((s, r) => s + r.interest, 0),
      next,
      lastDue: schedule[schedule.length - 1]?.due ?? l.firstDue,
      schedule,
    };
  });
}

export async function createLoan(ctx: Ctx, input: z.infer<typeof loanInput>) {
  if (input.institutionId && !INSTITUTIONS.some((i) => i.id === input.institutionId)) throw bad("Unknown institution");
  await checkRefs(ctx, input);
  const [row] = await ctx.db
    .insert(LN)
    .values({
      ...input,
      institutionId: input.institutionId ?? null,
      institutionOther: input.institutionId ? null : (input.institutionOther ?? null),
      workspaceId: ctx.workspaceId,
      createdBy: ctx.userId,
    })
    .returning({ id: LN.id });
  return (await listLoans(ctx, row!.id))[0]!;
}

export async function updateLoan(ctx: Ctx, id: string, patch: z.infer<typeof loanUpdate>) {
  await checkRefs(ctx, patch);
  const { archived, ...rest } = patch;
  const rows = await ctx.db
    .update(LN)
    .set({ ...rest, ...(archived !== undefined ? { archivedAt: archived ? new Date() : null } : {}) })
    .where(and(eq(LN.id, id), eq(LN.workspaceId, ctx.workspaceId)))
    .returning({ id: LN.id });
  return rows.length ? (await listLoans(ctx, id))[0]! : null;
}

export async function deleteLoan(ctx: Ctx, id: string) {
  const rows = await ctx.db
    .delete(LN)
    .where(and(eq(LN.id, id), eq(LN.workspaceId, ctx.workspaceId)))
    .returning({ id: LN.id });
  return rows.length > 0;
}

/* ---------- XP for paying what you owe ---------- */

/** Payments that earn XP per day; more still count, they just don't add XP (same idea as logging). */
const PAYMENT_XP_PER_DAY = 3;
/** The paid-off bonus needs the loan or debt to have been in Gawi this long, so add-then-settle can't farm it. */
const PAID_OFF_WAIT_DAYS = 7;
const XE = schema.xpEvents;

async function payXp(
  ctx: Ctx,
  db: Ctx["db"],
  o: { kind: "loan" | "debt"; paymentKey: string; id: string; paidOff: boolean; createdAt: Date },
) {
  const award = (sourceType: string, sourceId: string, amount: number) =>
    awardXp(db, { userId: ctx.userId, amount, sourceType, sourceId, localDate: ctx.today });
  let xp = 0;
  const [c] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(XE)
    .where(
      and(
        eq(XE.userId, ctx.userId),
        eq(XE.localDate, ctx.today),
        inArray(XE.sourceType, ["loan_payment", "debt_payment"]),
      ),
    );
  if ((c?.n ?? 0) < PAYMENT_XP_PER_DAY && (await award(`${o.kind}_payment`, o.paymentKey, XP.payment)))
    xp += XP.payment;
  const settledAfterWait = Date.now() - o.createdAt.getTime() >= PAID_OFF_WAIT_DAYS * 86_400_000;
  if (o.paidOff && settledAfterWait && (await award(`${o.kind}_paid_off`, o.id, XP.paidOff))) xp += XP.paidOff;
  return xp;
}

/** A payment may finish a goal step linked to this loan or debt; adds that XP and the HUD numbers. */
async function withGoals<T extends { xp: number }>(ctx: Ctx, r: T) {
  const xp = r.xp + (await syncGoals(ctx));
  return { ...r, xp, progress: xp ? await getProgress(ctx.db, ctx.userId, ctx.today) : null };
}

/** Record the next instalment as one expense for the full amount (PLAN §7). */
export async function payLoan(ctx: Ctx, id: string, input: z.infer<typeof loanPay>) {
  const r = await ctx.db.transaction(async (tx) => {
    const [locked] = await tx
      .select({ id: LN.id, createdAt: LN.createdAt })
      .from(LN)
      .where(and(eq(LN.id, id), eq(LN.workspaceId, ctx.workspaceId)))
      .for("update");
    if (!locked) return null;
    const [loan] = await listLoans({ ...ctx, db: asDb(tx) }, id);
    if (!loan?.next) throw bad("This loan is fully paid");
    const n = loan.next.n;
    const paidOff = n >= loan.schedule.length;
    if (loan.payToAccountId === input.accountId) throw bad("Pay from a different account than the loan's own");
    const base = {
      amount: loan.next.payment,
      accountId: input.accountId,
      occurredOn: input.paidOn ?? ctx.today,
      payee: loan.name,
      note: `Payment ${loan.next.n} of ${loan.schedule.length}`,
    };
    const res = await createTransaction(
      ctx,
      loan.payToAccountId
        ? { ...base, type: "transfer", toAccountId: loan.payToAccountId }
        : { ...base, type: "expense" },
      { source: "loan", sourceRef: loan.id, db: asDb(tx), pesos: true },
    );
    // Keyed by instalment number: undoing and re-recording payment 3 can't earn its XP twice.
    const bonus = await payXp(ctx, asDb(tx), {
      kind: "loan",
      paymentKey: `${loan.id}:${n}`,
      id: loan.id,
      paidOff,
      createdAt: locked.createdAt,
    });
    return { transaction: res.transaction, xp: res.xp + bonus, paidOff, name: loan.name };
  });
  return r ? withGoals(ctx, r) : null;
}

/* ---------- Debts ---------- */
export async function listDebts(ctx: Ctx) {
  const debts = await ctx.db
    .select()
    .from(DB)
    .where(eq(DB.workspaceId, ctx.workspaceId))
    .orderBy(sql`${DB.settledAt} asc nulls first`, sql`${DB.createdAt} desc`);
  if (!debts.length) return [];
  const pays = await ctx.db
    .select({ id: DP.id, debtId: DP.debtId, amount: DP.amount, paidOn: DP.paidOn, account: A.name })
    .from(DP)
    .leftJoin(X, eq(X.id, DP.transactionId))
    .leftJoin(A, eq(A.id, X.accountId))
    .where(eq(DP.workspaceId, ctx.workspaceId))
    .orderBy(sql`${DP.paidOn} desc`, sql`${DP.createdAt} desc`);
  return debts.map((d) => {
    const payments = pays.filter((p) => p.debtId === d.id);
    const paid = payments.reduce((s, p) => s + p.amount, 0);
    return {
      id: d.id,
      person: d.person,
      direction: d.direction as "they_owe" | "i_owe",
      total: d.total,
      paid,
      left: d.total - paid,
      note: d.note,
      startedOn: d.startedOn,
      settled: !!d.settledAt,
      payments: payments.map((p) => ({ id: p.id, amount: p.amount, paidOn: p.paidOn, account: p.account })),
    };
  });
}

/** Debt money that moves through an account changes its balance but is never income or spending. */
async function debtTx(
  ctx: Ctx,
  db: Ctx["db"],
  o: {
    type: "income" | "expense";
    amount: number;
    accountId: string;
    on: string;
    person: string;
    ref: string;
    note: string;
  },
) {
  const r = await createTransaction(
    ctx,
    { type: o.type, amount: o.amount, accountId: o.accountId, occurredOn: o.on, payee: o.person, note: o.note },
    { source: "debt", sourceRef: o.ref, db, pesos: true },
  );
  return r.transaction.id;
}

export async function createDebt(ctx: Ctx, input: z.infer<typeof debtInput>) {
  await checkRefs(ctx, input);
  const on = input.startedOn ?? ctx.today;
  if (on > ctx.today) throw bad("That date hasn't happened yet");
  return ctx.db.transaction(async (tx) => {
    const [row] = await tx
      .insert(DB)
      .values({
        workspaceId: ctx.workspaceId,
        createdBy: ctx.userId,
        person: input.person,
        direction: input.direction,
        total: input.total,
        note: input.note ?? null,
        startedOn: on,
      })
      .returning({ id: DB.id });
    if (input.accountId)
      await debtTx(ctx, asDb(tx), {
        // Lending money takes it out of the account; borrowing puts it in.
        type: input.direction === "they_owe" ? "expense" : "income",
        amount: input.total,
        accountId: input.accountId,
        on,
        person: input.person,
        ref: row!.id,
        note: input.direction === "they_owe" ? `Lent to ${input.person}` : `Borrowed from ${input.person}`,
      });
    return row!;
  });
}

export async function updateDebt(ctx: Ctx, id: string, patch: z.infer<typeof debtUpdate>) {
  const rows = await ctx.db
    .update(DB)
    .set(patch)
    .where(and(eq(DB.id, id), eq(DB.workspaceId, ctx.workspaceId)))
    .returning({ id: DB.id });
  return rows[0] ?? null;
}

export async function deleteDebt(ctx: Ctx, id: string) {
  return ctx.db.transaction(async (tx) => {
    const [d] = await tx
      .select({ id: DB.id, createdBy: DB.createdBy })
      .from(DB)
      .where(and(eq(DB.id, id), eq(DB.workspaceId, ctx.workspaceId)))
      // Locked like addDebtPayment, so no payment can be added between the check and the delete.
      .for("update");
    if (!d) return false;
    // It removes ledger entries too, so everything in it must be the caller's (or the caller an admin).
    assertCanChange(ctx, d.createdBy);
    const payments = await tx
      .select({ createdBy: DP.createdBy, t: DP.transactionId })
      .from(DP)
      .where(eq(DP.debtId, id));
    for (const p of payments) assertCanChange(ctx, p.createdBy);
    const txIds = payments.map((r) => r.t).filter((t): t is string => !!t);
    // Its ledger entries go with it so account balances stay right.
    await tx
      .delete(X)
      .where(
        and(
          eq(X.workspaceId, ctx.workspaceId),
          eq(X.source, "debt"),
          or(eq(X.sourceRef, id), txIds.length ? inArray(X.id, txIds) : undefined),
        ),
      );
    await tx.delete(DB).where(eq(DB.id, id));
    return true;
  });
}

export async function addDebtPayment(ctx: Ctx, id: string, input: z.infer<typeof debtPayment>) {
  await checkRefs(ctx, input);
  const on = input.paidOn ?? ctx.today;
  if (on > ctx.today) throw bad("That date hasn't happened yet");
  const r = await ctx.db.transaction(async (tx) => {
    const [d] = await tx
      .select()
      .from(DB)
      .where(and(eq(DB.id, id), eq(DB.workspaceId, ctx.workspaceId)))
      .for("update");
    if (!d) return null;
    const [p] = await tx
      .select({ paid: sum(DP.amount) })
      .from(DP)
      .where(eq(DP.debtId, id));
    const left = d.total - Number(p?.paid ?? 0);
    if (input.amount > left) throw bad(`Only ${(left / 100).toFixed(2)} is left on this debt`);
    const [row] = await tx
      .insert(DP)
      .values({ workspaceId: ctx.workspaceId, createdBy: ctx.userId, debtId: id, amount: input.amount, paidOn: on })
      .returning({ id: DP.id });
    if (input.accountId) {
      const txId = await debtTx(ctx, asDb(tx), {
        type: d.direction === "they_owe" ? "income" : "expense",
        amount: input.amount,
        accountId: input.accountId,
        on,
        person: d.person,
        ref: row!.id,
        note: d.direction === "they_owe" ? `Payment from ${d.person}` : `Payment to ${d.person}`,
      });
      await tx.update(DP).set({ transactionId: txId }).where(eq(DP.id, row!.id));
    }
    const paidOff = input.amount === left;
    await tx
      .update(DB)
      .set({ settledAt: paidOff ? new Date() : null })
      .where(eq(DB.id, id));
    // XP is for paying back what you owe; money coming back to you is its own reward.
    const xp =
      d.direction === "i_owe"
        ? await payXp(ctx, asDb(tx), { kind: "debt", paymentKey: row!.id, id, paidOff, createdAt: d.createdAt })
        : 0;
    return {
      id: row!.id,
      left: left - input.amount,
      paidOff,
      direction: d.direction as "they_owe" | "i_owe",
      person: d.person,
      xp,
    };
  });
  return r ? withGoals(ctx, r) : null;
}

export async function deleteDebtPayment(ctx: Ctx, debtId: string, paymentId: string) {
  return ctx.db.transaction(async (tx) => {
    const [cur] = await tx
      .select({ createdBy: DP.createdBy })
      .from(DP)
      .where(and(eq(DP.id, paymentId), eq(DP.debtId, debtId), eq(DP.workspaceId, ctx.workspaceId)));
    if (!cur) return false;
    assertCanChange(ctx, cur.createdBy);
    const [p] = await tx
      .delete(DP)
      .where(and(eq(DP.id, paymentId), eq(DP.debtId, debtId), eq(DP.workspaceId, ctx.workspaceId)))
      .returning({ t: DP.transactionId });
    if (!p) return false;
    if (p.t) await tx.delete(X).where(and(eq(X.id, p.t), eq(X.workspaceId, ctx.workspaceId)));
    await tx.update(DB).set({ settledAt: null }).where(eq(DB.id, debtId));
    // Same as other deletes: XP from today goes back, XP from earlier days stays earned.
    await revokeTodayXp(tx, "debt_payment", [paymentId], ctx.today);
    await revokeTodayXp(tx, "debt_paid_off", [debtId], ctx.today);
    return true;
  });
}

/* ---------- Savings goals ---------- */
const monthsBetween = (from: string, to: string) => {
  const [fy, fm] = from.split("-").map(Number) as [number, number];
  const [ty, tm] = to.split("-").map(Number) as [number, number];
  return (ty - fy) * 12 + (tm - fm);
};

export async function listSavings(ctx: Ctx) {
  const goals = await ctx.db
    .select()
    .from(SG)
    .where(and(eq(SG.workspaceId, ctx.workspaceId), isNull(SG.archivedAt)))
    .orderBy(asc(SG.createdAt));
  if (!goals.length) return [];
  const [contribs, accounts] = await Promise.all([
    ctx.db
      .select({ goalId: SC.goalId, total: sum(SC.amount) })
      .from(SC)
      .where(eq(SC.workspaceId, ctx.workspaceId))
      .groupBy(SC.goalId),
    goals.some((g) => g.accountId) ? listAccounts(ctx, { includeArchived: true }) : Promise.resolve([]),
  ]);
  const cm = new Map(contribs.map((c) => [c.goalId, Number(c.total ?? 0)]));
  const am = new Map(accounts.map((a) => [a.id, a]));
  return goals.map((g) => {
    const acct = g.accountId ? am.get(g.accountId) : undefined;
    const saved = Math.max(0, acct ? (acct.balanceBase ?? 0) : (cm.get(g.id) ?? 0));
    const left = Math.max(0, g.target - saved);
    // Count this month if the target month is still ahead; at least one month to go.
    const months = g.targetDate
      ? Math.max(1, monthsBetween(ctx.today, g.targetDate) + (g.targetDate >= ctx.today ? 1 : 0))
      : null;
    return {
      id: g.id,
      name: g.name,
      target: g.target,
      targetDate: g.targetDate,
      account: acct ? { id: acct.id, name: acct.name } : null,
      saved,
      left,
      reached: saved >= g.target,
      late: !!g.targetDate && g.targetDate < ctx.today && saved < g.target,
      perMonth: months && left > 0 ? Math.ceil(left / months) : null,
    };
  });
}

export async function createSavings(ctx: Ctx, input: z.infer<typeof savingsInput>) {
  await checkRefs(ctx, input);
  const [row] = await ctx.db
    .insert(SG)
    .values({ ...input, targetDate: input.targetDate ?? null, workspaceId: ctx.workspaceId, createdBy: ctx.userId })
    .returning({ id: SG.id });
  return (await listSavings(ctx)).find((g) => g.id === row!.id)!;
}

export async function updateSavings(ctx: Ctx, id: string, patch: z.infer<typeof savingsUpdate>) {
  await checkRefs(ctx, patch);
  const { archived, ...rest } = patch;
  const rows = await ctx.db
    .update(SG)
    .set({ ...rest, ...(archived !== undefined ? { archivedAt: archived ? new Date() : null } : {}) })
    .where(and(eq(SG.id, id), eq(SG.workspaceId, ctx.workspaceId)))
    .returning({ id: SG.id });
  return rows[0] ?? null;
}

export async function deleteSavings(ctx: Ctx, id: string) {
  const rows = await ctx.db
    .delete(SG)
    .where(and(eq(SG.id, id), eq(SG.workspaceId, ctx.workspaceId)))
    .returning({ id: SG.id });
  return rows.length > 0;
}

export async function addContribution(ctx: Ctx, id: string, input: z.infer<typeof savingsContribution>) {
  const [g] = await ctx.db
    .select({ accountId: SG.accountId })
    .from(SG)
    .where(and(eq(SG.id, id), eq(SG.workspaceId, ctx.workspaceId)));
  if (!g) return null;
  if (g.accountId) throw bad("This goal follows its account's balance. Log a transfer into that account instead.");
  const on = input.madeOn ?? ctx.today;
  if (on > ctx.today) throw bad("That date hasn't happened yet");
  const [row] = await ctx.db
    .insert(SC)
    .values({ workspaceId: ctx.workspaceId, createdBy: ctx.userId, goalId: id, amount: input.amount, madeOn: on })
    .returning({ id: SC.id });
  // A savings-linked goal step may now be reached.
  const xp = await syncGoals(ctx);
  return { ...row!, xp, progress: xp ? await getProgress(ctx.db, ctx.userId, ctx.today) : null };
}

/* ---------- Upcoming (overview) ---------- */
export async function upcoming(ctx: Ctx, days = 14) {
  const until = addDays(ctx.today, days);
  const [bills, loans] = await Promise.all([
    ctx.db
      .select({ id: BL.id, name: BL.name, amount: BL.amount, due: BL.nextDue })
      .from(BL)
      .where(
        and(
          eq(BL.workspaceId, ctx.workspaceId),
          isNull(BL.archivedAt),
          eq(BL.type, "expense"),
          lte(BL.nextDue, until),
        ),
      )
      .orderBy(asc(BL.nextDue)),
    listLoans(ctx),
  ]);
  const items = [
    ...bills.map((b) => ({
      kind: "bill" as const,
      id: b.id,
      name: b.name,
      amount: b.amount,
      due: b.due!,
      usual: true,
    })),
    ...loans
      .filter((l) => l.next && l.next.due <= until)
      .map((l) => ({
        kind: "loan" as const,
        id: l.id,
        name: l.name,
        amount: l.next!.payment,
        due: l.next!.due,
        usual: false,
      })),
  ];
  return items.sort((a, b) => a.due.localeCompare(b.due));
}

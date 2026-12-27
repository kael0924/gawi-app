import { eq, schema, sql } from "@gawi/db";
import { addMonthsClamped, loanSchedule, monthlyPayment } from "@gawi/validation";
import { describe, expect, it } from "vitest";
import { addDays, todayIn } from "../src/lib/dates.ts";
import { req, setupApp, signUpWithWorkspace } from "./helpers.ts";

const { app, db } = setupApp();
const uniq = () => `${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.com`;
const today = todayIn("Asia/Manila");
const json = async <T>(r: Promise<Response> | Response) => (await (await r).json()) as T;
type Acct = { id: string; balance: number };

async function setup(prefix: string) {
  const u = await signUpWithWorkspace(app, `${prefix}-${uniq()}`);
  const m = `/api/w/${u.personalId}/money`;
  const cash = await json<Acct>(
    req(app, "POST", `${m}/accounts`, u.headers, { name: "Cash", kind: "cash", openingBalance: 1000000 }),
  );
  const bal = async () =>
    (await json<Acct[]>(req(app, "GET", `${m}/accounts`, u.headers))).find((a) => a.id === cash.id)!.balance;
  const totals = async () =>
    (await json<{ totals: { spent: number; income: number } }>(req(app, "GET", `${m}/overview`, u.headers))).totals;
  return { u, m, cash, bal, totals };
}

describe("loan maths", () => {
  it("matches the standard annuity payment and ends at exactly zero", () => {
    // ₱100,000 at 12% a year for 12 months: ₱8,884.88 a month.
    expect(monthlyPayment(10_000_000, 1200, 12)).toBe(888_488);
    const s = loanSchedule(10_000_000, 1200, 12, "2027-01-31");
    expect(s).toHaveLength(12);
    expect(s.reduce((t, r) => t + r.principal, 0)).toBe(10_000_000);
    expect(s.at(-1)!.balance).toBe(0);
    expect(s[0]).toMatchObject({ interest: 100_000, principal: 788_488 });
    for (const r of s) expect(r.payment).toBe(r.principal + r.interest);
    expect(s[1]!.due).toBe("2027-02-28");
    expect(s[2]!.due).toBe("2027-03-31");
  });
  it("handles zero interest and leap years", () => {
    const s = loanSchedule(1000, 0, 3, "2028-01-29");
    expect(s.map((r) => r.payment)).toEqual([334, 334, 332]);
    expect(addMonthsClamped("2028-01-31", 1)).toBe("2028-02-29");
  });
});

describe("bills", () => {
  it("paying writes the expense and moves to the next due date; undo puts it back", async () => {
    const { u, m, cash, bal, totals } = await setup("bl");
    const b = await json<{ id: string; nextDue: string }>(
      req(app, "POST", `${m}/bills`, u.headers, {
        name: "Meralco",
        amount: 250000,
        recurrence: "FREQ=MONTHLY;BYMONTHDAY=5",
        nextDue: "2026-12-05",
      }),
    );
    expect(
      (
        await req(app, "POST", `${m}/bills`, u.headers, {
          name: "X",
          amount: 1,
          recurrence: "FREQ=SECONDLY",
          nextDue: today,
        })
      ).status,
    ).toBe(400);
    const pay = await json<{ transaction: { id: string; source: string } }>(
      req(app, "POST", `${m}/bills/${b.id}/pay`, u.headers, { amount: 238450, accountId: cash.id }),
    );
    expect(pay.transaction.source).toBe("bill");
    expect(await bal()).toBe(1000000 - 238450);
    expect((await totals()).spent).toBe(238450);
    let list = await json<{ nextDue: string; lastPaid: { amount: number } }[]>(
      req(app, "GET", `${m}/bills`, u.headers),
    );
    expect(list[0]).toMatchObject({ nextDue: "2027-01-05", lastPaid: { amount: 238450 } });
    await req(app, "DELETE", `${m}/transactions/${pay.transaction.id}`, u.headers);
    list = await json(req(app, "GET", `${m}/bills`, u.headers));
    expect(list[0]!.nextDue).toBe("2026-12-05");
    await req(app, "POST", `${m}/transactions/${pay.transaction.id}/restore`, u.headers);
    list = await json(req(app, "GET", `${m}/bills`, u.headers));
    expect(list[0]!.nextDue).toBe("2027-01-05");
    const skipped = await json<{ nextDue: string }>(req(app, "POST", `${m}/bills/${b.id}/skip`, u.headers));
    expect(skipped.nextDue).toBe("2027-02-05");
  });

  it("recurring income: receiving adds income to the account and moves to the next pay date", async () => {
    const { u, m, cash, bal, totals } = await setup("inc");
    const cats = await json<{ id: string; name: string; kind: string }[]>(
      req(app, "GET", `${m}/categories`, u.headers),
    );
    const salary = cats.find((c) => c.kind === "income" && c.name === "Salary")!;
    const food = cats.find((c) => c.kind === "expense")!;
    const base = { name: "Salary", type: "income", amount: 3000000, recurrence: "FREQ=MONTHLY;BYMONTHDAY=15" };
    // Income takes an income category and can't pay down a loan.
    expect(
      (await req(app, "POST", `${m}/bills`, u.headers, { ...base, nextDue: "2026-12-15", categoryId: food.id })).status,
    ).toBe(400);
    const b = await json<{ id: string; type: string }>(
      req(app, "POST", `${m}/bills`, u.headers, { ...base, nextDue: "2026-12-15", categoryId: salary.id }),
    );
    expect(b.type).toBe("income");
    // Not counted as a bill due.
    const up = await json<{ upcoming: { id: string }[] }>(req(app, "GET", `${m}/overview`, u.headers));
    expect((up.upcoming ?? []).some((x) => x.id === b.id)).toBe(false);
    const got = await json<{ transaction: { type: string; source: string } }>(
      req(app, "POST", `${m}/bills/${b.id}/pay`, u.headers, { amount: 2950000, accountId: cash.id, paidOn: today }),
    );
    expect(got.transaction).toMatchObject({ type: "income", source: "bill" });
    expect(await bal()).toBe(1000000 + 2950000);
    expect((await totals()).income).toBe(2950000);
    expect((await totals()).spent).toBe(0);
    const list = await json<{ id: string; nextDue: string; lastPaid: { amount: number } }[]>(
      req(app, "GET", `${m}/bills`, u.headers),
    );
    expect(list.find((x) => x.id === b.id)).toMatchObject({ nextDue: "2027-01-15", lastPaid: { amount: 2950000 } });
  });

  it("recurring income in US dollars: received as what landed, in each account's own currency", async () => {
    const { u, m, cash, bal } = await setup("usd");
    await req(app, "PUT", `${m}/rates`, u.headers, { code: "USD", phpPerUnit: 58 });
    const usd = await json<Acct>(
      req(app, "POST", `${m}/accounts`, u.headers, { name: "Wise USD", kind: "bank", currency: "USD" }),
    );
    // Bills stay in pesos.
    expect(
      (
        await req(app, "POST", `${m}/bills`, u.headers, {
          name: "Rent",
          currency: "USD",
          amount: 1,
          recurrence: "FREQ=MONTHLY",
          nextDue: today,
        })
      ).status,
    ).toBe(400);
    const b = await json<{ id: string; currency: string; amount: number }>(
      req(app, "POST", `${m}/bills`, u.headers, {
        name: "Remote job",
        type: "income",
        currency: "USD",
        amount: 200000,
        recurrence: "FREQ=MONTHLY;BYMONTHDAY=1",
        nextDue: "2026-12-01",
      }),
    );
    expect(b).toMatchObject({ currency: "USD", amount: 200000 });
    // Into the dollar account: US$2,000.00 stays US$2,000.00.
    const got = await json<{ transaction: { amount: number; baseAmount: number; currency: string } }>(
      req(app, "POST", `${m}/bills/${b.id}/pay`, u.headers, { amount: 200000, accountId: usd.id, paidOn: today }),
    );
    expect(got.transaction).toMatchObject({ amount: 200000, baseAmount: 11600000, currency: "USD" });
    // Next month it lands in pesos, converted by the bank: ₱115,000.00 is what's recorded.
    await req(app, "POST", `${m}/bills/${b.id}/pay`, u.headers, {
      amount: 11500000,
      accountId: cash.id,
      paidOn: today,
    });
    expect(await bal()).toBe(1000000 + 11500000);
    const list = await json<{ id: string; nextDue: string; lastPaid: { own: number; currency: string } }[]>(
      req(app, "GET", `${m}/bills`, u.headers),
    );
    expect(list.find((x) => x.id === b.id)).toMatchObject({
      nextDue: "2027-02-01",
      lastPaid: { own: 11500000, currency: "PHP" },
    });
  });

  it("custom dates: uneven loan schedule moves date by date, then runs out", async () => {
    const { u, m, cash } = await setup("blc");
    type B = { id: string; nextDue: string | null; dueDates: string[] | null; repeatText: string };
    expect(
      (await req(app, "POST", `${m}/bills`, u.headers, { name: "X", amount: 1, recurrence: "CUSTOM", nextDue: today }))
        .status,
    ).toBe(400);
    const b = await json<B>(
      req(app, "POST", `${m}/bills`, u.headers, {
        name: "Moca Moca",
        amount: 150000,
        recurrence: "CUSTOM",
        nextDue: "2027-03-01",
        dueDates: ["2027-01-25", "2027-01-10", "2027-02-09", "2027-01-25"],
      }),
    );
    expect(b).toMatchObject({ nextDue: "2027-01-10", dueDates: ["2027-01-10", "2027-01-25", "2027-02-09"] });
    expect(b.repeatText).toBe("Custom dates, 3 left");
    const pay = await json<{ transaction: { id: string } }>(
      req(app, "POST", `${m}/bills/${b.id}/pay`, u.headers, { amount: 150000, accountId: cash.id }),
    );
    const get = async () => (await json<B[]>(req(app, "GET", `${m}/bills`, u.headers))).find((x) => x.id === b.id)!;
    expect((await get()).nextDue).toBe("2027-01-25");
    // Undo and redo follow the picked dates too.
    await req(app, "DELETE", `${m}/transactions/${pay.transaction.id}`, u.headers);
    expect((await get()).nextDue).toBe("2027-01-10");
    await req(app, "POST", `${m}/transactions/${pay.transaction.id}/restore`, u.headers);
    expect((await get()).nextDue).toBe("2027-01-25");
    // Adding a later date keeps the paid one behind.
    const edited = await json<B>(
      req(app, "PATCH", `${m}/bills/${b.id}`, u.headers, {
        dueDates: ["2027-01-10", "2027-01-25", "2027-02-09", "2027-02-24"],
      }),
    );
    expect(edited).toMatchObject({ nextDue: "2027-01-25", repeatText: "Custom dates, 3 left" });
    await req(app, "POST", `${m}/bills/${b.id}/skip`, u.headers);
    await req(app, "POST", `${m}/bills/${b.id}/skip`, u.headers);
    expect((await get()).nextDue).toBe("2027-02-24");
    const last = await json<B>(req(app, "POST", `${m}/bills/${b.id}/skip`, u.headers));
    expect(last).toMatchObject({ nextDue: null, repeatText: "Custom dates, none left" });
  });

  it("a repeating bill can end after a number of payments or on a date", async () => {
    const { u, m, cash } = await setup("ble");
    type B = { id: string; nextDue: string | null; recurrence: string; repeatText: string };
    const b = await json<B>(
      req(app, "POST", `${m}/bills`, u.headers, {
        name: "Phone plan",
        amount: 99900,
        recurrence: "FREQ=MONTHLY",
        nextDue: "2027-01-15",
        endsAfter: 3,
      }),
    );
    expect(b).toMatchObject({ recurrence: "FREQ=MONTHLY;UNTIL=20270315", repeatText: "Monthly, until Mar 15, 2027" });
    for (const next of ["2027-02-15", "2027-03-15"]) {
      const r = await json<B>(req(app, "POST", `${m}/bills/${b.id}/skip`, u.headers));
      expect(r.nextDue).toBe(next);
    }
    await json(req(app, "POST", `${m}/bills/${b.id}/pay`, u.headers, { amount: 99900, accountId: cash.id }));
    const done = (await json<B[]>(req(app, "GET", `${m}/bills`, u.headers))).find((x) => x.id === b.id)!;
    expect(done).toMatchObject({ nextDue: null, repeatText: "All paid, no more due dates" });
    // An end date set directly, and removed again.
    const d = await json<B>(
      req(app, "POST", `${m}/bills`, u.headers, {
        name: "Gym",
        amount: 150000,
        recurrence: "FREQ=MONTHLY;UNTIL=20270601",
        nextDue: "2027-01-01",
      }),
    );
    expect(d.repeatText).toBe("Monthly, until Jun 1, 2027");
    const open = await json<B>(req(app, "PATCH", `${m}/bills/${d.id}`, u.headers, { recurrence: "FREQ=MONTHLY" }));
    expect(open.repeatText).toBe("Monthly");
  });
});

describe("paying down a loan account", () => {
  it("a bill or loan plan linked to a loan account takes each payment off that account, not as spending", async () => {
    const { u, m, cash, bal, totals } = await setup("paydown");
    // MocaMoca: ₱30,000 owed in total, ₱5,000 a month.
    const moca = await json<Acct>(
      req(app, "POST", `${m}/accounts`, u.headers, { name: "MocaMoca", kind: "loan", openingBalance: -3_000_000 }),
    );
    const owedNow = async () => (await json<{ owed: number }>(req(app, "GET", `${m}/overview`, u.headers))).owed;
    const mocaBal = async () =>
      (await json<Acct[]>(req(app, "GET", `${m}/accounts`, u.headers))).find((a) => a.id === moca.id)!.balance;
    expect(await owedNow()).toBe(3_000_000);
    // A cash account can't be paid down, and you can't pay a loan from itself.
    const bad = await req(app, "POST", `${m}/bills`, u.headers, {
      name: "x",
      amount: 500_000,
      recurrence: "FREQ=MONTHLY",
      nextDue: today,
      payToAccountId: cash.id,
    });
    expect(bad.status).toBe(400);
    const b = await json<{ id: string; payToAccountId: string }>(
      req(app, "POST", `${m}/bills`, u.headers, {
        name: "MocaMoca",
        amount: 500_000,
        recurrence: "FREQ=MONTHLY",
        nextDue: today,
        payToAccountId: moca.id,
      }),
    );
    expect(b.payToAccountId).toBe(moca.id);
    expect(
      (await req(app, "POST", `${m}/bills/${b.id}/pay`, u.headers, { amount: 500_000, accountId: moca.id })).status,
    ).toBe(400);
    const before = await bal();
    expect(
      (await req(app, "POST", `${m}/bills/${b.id}/pay`, u.headers, { amount: 500_000, accountId: cash.id })).status,
    ).toBe(201);
    expect(await mocaBal()).toBe(-2_500_000);
    expect(await bal()).toBe(before - 500_000);
    expect(await owedNow()).toBe(2_500_000);
    expect((await totals()).spent).toBe(0);

    // A loan plan linked to the account isn't counted twice in what you owe.
    const plan = await json<{ id: string }>(
      req(app, "POST", `${m}/loans`, u.headers, {
        name: "MocaMoca plan",
        principal: 2_500_000,
        annualRateBp: 0,
        termMonths: 5,
        firstDue: today,
        payToAccountId: moca.id,
      }),
    );
    expect(await owedNow()).toBe(2_500_000);
    expect((await req(app, "POST", `${m}/loans/${plan.id}/pay`, u.headers, { accountId: cash.id })).status).toBe(201);
    expect(await mocaBal()).toBe(-2_000_000);
    expect(await owedNow()).toBe(2_000_000);
    // Both payments count as paid down this month.
    const ov = await json<{ paidDown: number }>(req(app, "GET", `${m}/overview`, u.headers));
    expect(ov.paidDown).toBe(1_000_000);
  });
});

describe("paying what you owe", () => {
  type Pay = { id: string; xp: number; left: number; paidOff: boolean; progress: unknown };
  const earned = async (sourceType: string, sourceId: string) =>
    (
      await db
        .select({ a: schema.xpEvents.amount, t: schema.xpEvents.sourceType })
        .from(schema.xpEvents)
        .where(eq(schema.xpEvents.sourceId, sourceId))
    )
      .filter((r) => r.t === sourceType)
      .reduce((s, r) => s + r.a, 0);
  type GoalRes = { goal: { id: string; status: string; steps: { done: boolean; auto: boolean }[] } };

  it("earns XP per payment, a paid-off bonus after a week, and ticks a linked goal step", async () => {
    const { u, m, cash } = await setup("payxp");
    const mk = async (direction: "i_owe" | "they_owe", total: number) =>
      json<{ id: string }>(
        req(app, "POST", `${m}/debts`, u.headers, { person: "Mommy", direction, total, startedOn: today }),
      );
    const pay = (id: string, amount: number) =>
      json<Pay>(req(app, "POST", `${m}/debts/${id}/payments`, u.headers, { amount, accountId: cash.id }));

    // A new debt: payments earn XP, paying it off the same week earns no bonus.
    const quick = await mk("i_owe", 1000);
    expect(await earned("debt_payment", (await pay(quick.id, 400)).id)).toBe(15);
    const last = await pay(quick.id, 600);
    expect(last).toMatchObject({ paidOff: true, left: 0 });
    expect(await earned("debt_payment", last.id)).toBe(15);
    expect(await earned("debt_paid_off", quick.id)).toBe(0);

    // In Gawi for over a week and linked to a goal step: paying it off earns the bonus and ticks the step.
    const old = await mk("i_owe", 2_100_000);
    await db
      .update(schema.moneyDebts)
      .set({ createdAt: sql`now() - interval '8 days'` })
      .where(eq(schema.moneyDebts.id, old.id));
    const goal = await json<GoalRes>(
      req(app, "POST", `/api/w/${u.personalId}/goals`, u.headers, {
        title: "Debt free this year",
        size: "small",
        dueDate: `${today.slice(0, 4)}-12-31`,
        steps: [{ title: "Pay Mommy back", link: { type: "debt", id: old.id, target: 999 } }],
      }),
    );
    const off = await pay(old.id, 2_100_000);
    // 15 payment + 100 paid off + 20 goal step; the money log XP stops at its own daily cap.
    expect(off.paidOff).toBe(true);
    expect(await earned("debt_paid_off", old.id)).toBe(100);
    expect(off.xp).toBeGreaterThanOrEqual(15 + 100 + 20);
    const after = await json<GoalRes["goal"]>(
      req(app, "GET", `/api/w/${u.personalId}/goals/${goal.goal.id}`, u.headers),
    );
    expect(after.steps[0]).toMatchObject({ done: true, auto: true });

    // Three payments a day earn XP; the fourth still records.
    const more = await mk("i_owe", 5000);
    expect(await earned("debt_payment", (await pay(more.id, 100)).id)).toBe(0);

    // Money coming back to you records fine but isn't paying what you owe.
    const lent = await mk("they_owe", 5000);
    const back = await pay(lent.id, 5000);
    expect(back).toMatchObject({ paidOff: true, xp: 0 });
  });

  it("loans: XP per instalment, once each, and undoing a debt payment takes today's XP back", async () => {
    const { u, m, cash } = await setup("loanxp");
    const loan = await json<{ id: string }>(
      req(app, "POST", `${m}/loans`, u.headers, {
        name: "Moca Moca",
        principal: 300000,
        annualRateBp: 0,
        termMonths: 2,
        firstDue: today,
      }),
    );
    const payLoan = () => json<Pay>(req(app, "POST", `${m}/loans/${loan.id}/pay`, u.headers, { accountId: cash.id }));
    await payLoan();
    expect(await earned("loan_payment", `${loan.id}:1`)).toBe(15);
    const done = await payLoan();
    expect(done.paidOff).toBe(true);
    expect(await earned("loan_payment", `${loan.id}:2`)).toBe(15);
    expect(await earned("loan_paid_off", loan.id)).toBe(0); // new loan: no paid-off bonus yet
    expect((await req(app, "POST", `${m}/loans/${loan.id}/pay`, u.headers, { accountId: cash.id })).status).toBe(400);

    const d = await json<{ id: string }>(
      req(app, "POST", `${m}/debts`, u.headers, { person: "Ate", direction: "i_owe", total: 1000, startedOn: today }),
    );
    const p = await json<{ id: string; xp: number }>(
      req(app, "POST", `${m}/debts/${d.id}/payments`, u.headers, { amount: 500 }),
    );
    expect(p.xp).toBe(15);
    const xpRow = () => db.select().from(schema.xpEvents).where(eq(schema.xpEvents.sourceId, p.id));
    expect(await xpRow()).toHaveLength(1);
    await req(app, "DELETE", `${m}/debts/${d.id}/payments/${p.id}`, u.headers);
    expect(await xpRow()).toHaveLength(0);
  });
});

describe("overview owed", () => {
  it("counts money owed to people and unpaid loans; money owed to you adds to net worth", async () => {
    const { u, m } = await setup("ow");
    type Ov = {
      netWorth: number;
      assets: number;
      owed: number;
      owedToYou: number;
      owedParts: { people: number; loans: number };
    };
    const before = await json<Ov>(req(app, "GET", `${m}/overview`, u.headers));
    await req(app, "POST", `${m}/debts`, u.headers, {
      person: "Mommy",
      direction: "i_owe",
      total: 2100000,
      startedOn: today,
    });
    await req(app, "POST", `${m}/debts`, u.headers, {
      person: "Ate",
      direction: "they_owe",
      total: 50000,
      startedOn: today,
    });
    await req(app, "POST", `${m}/loans`, u.headers, {
      name: "Salary loan",
      principal: 1000000,
      annualRateBp: 0,
      termMonths: 10,
      firstDue: addDays(today, 30),
    });
    const ov = await json<Ov>(req(app, "GET", `${m}/overview`, u.headers));
    expect(ov.owedParts).toMatchObject({ people: 2100000, loans: 1000000 });
    expect(ov.owed).toBe(before.owed + 3100000);
    expect(ov.owedToYou).toBe(50000);
    expect(ov.netWorth).toBe(before.netWorth - 3100000 + 50000);
  });
});

describe("loans", () => {
  it("each payment is one expense for the full instalment; the schedule tracks it", async () => {
    const { u, m, cash, totals } = await setup("ln");
    const l = await json<{ id: string; payment: number; schedule: unknown[] }>(
      req(app, "POST", `${m}/loans`, u.headers, {
        name: "Pag-IBIG salary loan",
        institutionId: "pagibig",
        principal: 10_000_000,
        annualRateBp: 1200,
        termMonths: 12,
        firstDue: today,
      }),
    );
    expect(l.payment).toBe(888_488);
    expect(l.schedule).toHaveLength(12);
    await req(app, "POST", `${m}/loans/${l.id}/pay`, u.headers, { accountId: cash.id });
    const after = await json<{ paidCount: number; remaining: number; next: { n: number; due: string } }>(
      req(app, "GET", `${m}/loans/${l.id}`, u.headers),
    );
    expect(after).toMatchObject({ paidCount: 1, remaining: 10_000_000 - 788_488, next: { n: 2 } });
    expect((await totals()).spent).toBe(888_488);
    const up = await json<{ upcoming: { kind: string; due: string }[] }>(req(app, "GET", `${m}/overview`, u.headers));
    expect(up.upcoming.some((x) => x.kind === "loan")).toBe(addDays(today, 14) >= after.next.due);
    expect(
      (
        await req(app, "POST", `${m}/loans`, u.headers, {
          name: "Bad",
          principal: 100,
          annualRateBp: 10001,
          termMonths: 12,
          firstDue: today,
        })
      ).status,
    ).toBe(400);
  });
});

describe("debts", () => {
  it("move balances but never count as income or spending", async () => {
    const { u, m, cash, bal, totals } = await setup("db");
    const d = await json<{ id: string }>(
      req(app, "POST", `${m}/debts`, u.headers, {
        person: "Paolo",
        direction: "they_owe",
        total: 200000,
        note: "Concert tickets",
        accountId: cash.id,
      }),
    );
    expect(await bal()).toBe(1000000 - 200000);
    await req(app, "POST", `${m}/debts/${d.id}/payments`, u.headers, { amount: 75000, accountId: cash.id });
    expect(await bal()).toBe(1000000 - 200000 + 75000);
    expect(await totals()).toMatchObject({ spent: 0, income: 0 });
    expect((await req(app, "POST", `${m}/debts/${d.id}/payments`, u.headers, { amount: 125001 })).status).toBe(400);
    const list = await json<{ left: number; payments: { id: string; account: string }[] }[]>(
      req(app, "GET", `${m}/debts`, u.headers),
    );
    expect(list[0]).toMatchObject({ left: 125000 });
    expect(list[0]!.payments[0]!.account).toBe("Cash");
    const tx = await json<{ items: { id: string }[]; summary: { spent: number } }>(
      req(app, "GET", `${m}/transactions`, u.headers),
    );
    expect(tx.summary.spent).toBe(0);
    expect((await req(app, "DELETE", `${m}/transactions/${tx.items[0]!.id}`, u.headers)).status).toBe(409);
    await req(app, "POST", `${m}/debts/${d.id}/payments`, u.headers, { amount: 125000 });
    expect((await json<{ settled: boolean }[]>(req(app, "GET", `${m}/debts`, u.headers)))[0]!.settled).toBe(true);
    expect((await req(app, "DELETE", `${m}/debts/${d.id}`, u.headers)).status).toBe(204);
    expect(await bal()).toBe(1000000);
  });
});

describe("savings goals", () => {
  it("follows a linked account, or manual contributions", async () => {
    const { u, m, cash } = await setup("sv");
    const target = addDays(today, 150);
    const linked = await json<{ id: string; saved: number; perMonth: number }>(
      req(app, "POST", `${m}/savings`, u.headers, {
        name: "Emergency fund",
        target: 5_000_000,
        targetDate: target,
        accountId: cash.id,
      }),
    );
    expect(linked.saved).toBe(1000000);
    expect(linked.perMonth).toBeGreaterThan(0);
    expect((await req(app, "POST", `${m}/savings/${linked.id}/contributions`, u.headers, { amount: 100 })).status).toBe(
      400,
    );
    const manual = await json<{ id: string }>(
      req(app, "POST", `${m}/savings`, u.headers, { name: "Laptop", target: 6_000_000 }),
    );
    await req(app, "POST", `${m}/savings/${manual.id}/contributions`, u.headers, { amount: 1_500_000 });
    await req(app, "POST", `${m}/savings/${manual.id}/contributions`, u.headers, { amount: -500_000 });
    const list = await json<{ id: string; saved: number; perMonth: number | null }[]>(
      req(app, "GET", `${m}/savings`, u.headers),
    );
    expect(list.find((g) => g.id === manual.id)).toMatchObject({ saved: 1_000_000, perMonth: null });
  });
});

describe("shared debts", () => {
  it("only the recorder or an admin can delete a debt or its payments", async () => {
    const owner = await signUpWithWorkspace(app, `sdo-${uniq()}`);
    const member = await signUpWithWorkspace(app, `sdm-${uniq()}`);
    const org = await json<{ id: string }>(
      req(app, "POST", "/api/auth/organization/create", owner.headers, { name: "Home", slug: `home-d-${Date.now()}` }),
    );
    await db
      .insert(schema.member)
      .values({ organizationId: org.id, userId: member.userId, role: "member", createdAt: new Date() });
    const m = `/api/w/${org.id}/money`;
    const a = await json<Acct>(
      req(app, "POST", `${m}/accounts`, owner.headers, { name: "Cash", kind: "cash", openingBalance: 100000 }),
    );
    const d = await json<{ id: string }>(
      req(app, "POST", `${m}/debts`, owner.headers, {
        person: "Ana",
        direction: "they_owe",
        total: 5000,
        accountId: a.id,
      }),
    );
    const p = await json<{ id: string }>(
      req(app, "POST", `${m}/debts/${d.id}/payments`, owner.headers, { amount: 1000, accountId: a.id }),
    );
    expect((await req(app, "DELETE", `${m}/debts/${d.id}/payments/${p.id}`, member.headers)).status).toBe(403);
    expect((await req(app, "DELETE", `${m}/debts/${d.id}`, member.headers)).status).toBe(403);
    const mine = await json<{ id: string }>(
      req(app, "POST", `${m}/debts`, member.headers, { person: "Joy", direction: "i_owe", total: 500 }),
    );
    expect((await req(app, "DELETE", `${m}/debts/${mine.id}`, member.headers)).status).toBe(204);
    expect((await req(app, "DELETE", `${m}/debts/${d.id}`, owner.headers)).status).toBe(204);
  });
});

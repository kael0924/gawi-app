import { schema } from "@gawi/db";
import { formatPesos, parsePesos } from "@gawi/validation";
import { describe, expect, it } from "vitest";
import { addDays, todayIn } from "../src/lib/dates.ts";
import { req, setupApp, signUpWithWorkspace } from "./helpers.ts";

const { app, db } = setupApp();
const uniq = () => `${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.com`;
const today = todayIn("Asia/Manila");
type Acct = { id: string; balance: number; liability: boolean };
type Cat = { id: string; name: string; kind: string };
type Ov = {
  netWorth: number;
  assets: number;
  owed: number;
  totals: { spent: number; income: number };
  categories: { name: string; spent: number; limit: number | null }[];
  shared: { members: { id: string; paid: number; net: number }[] } | null;
};
const json = async <T>(r: Promise<Response> | Response) => (await (await r).json()) as T;

describe("pesos", () => {
  it("parses and formats centavos exactly", () => {
    expect(parsePesos("1,234.5")).toBe(123450);
    expect(parsePesos("₱0.07")).toBe(7);
    expect(parsePesos("12.345")).toBeNull();
    expect(parsePesos("-5")).toBeNull();
    expect(formatPesos(123450)).toBe("₱1,234.50");
    expect(formatPesos(-5)).toBe("\u2212₱0.05");
  });
});

describe("money ledger", () => {
  it("balances, transfers and card payments never count as spending", async () => {
    const u = await signUpWithWorkspace(app, `m-${uniq()}`);
    const m = `/api/w/${u.personalId}/money`;
    const gcash = await json<Acct>(
      req(app, "POST", `${m}/accounts`, u.headers, {
        name: "GCash",
        kind: "ewallet",
        institutionId: "gcash",
        openingBalance: 500000,
      }),
    );
    const card = await json<Acct>(
      req(app, "POST", `${m}/accounts`, u.headers, {
        name: "BPI card",
        kind: "credit_card",
        institutionId: "bpi",
        openingBalance: 100000,
      }),
    );
    expect(card.balance).toBe(-100000); // owed is stored negative
    const cats = await json<Cat[]>(req(app, "GET", `${m}/categories`, u.headers));
    const groceries = cats.find((c) => c.name === "Groceries")!;
    const salary = cats.find((c) => c.name === "Salary")!;

    const e = await json<{ xp: number }>(
      req(app, "POST", `${m}/transactions`, u.headers, {
        type: "expense",
        amount: 125050,
        accountId: gcash.id,
        categoryId: groceries.id,
        payee: "SM Supermarket",
      }),
    );
    expect(e.xp).toBe(5);
    await req(app, "POST", `${m}/transactions`, u.headers, {
      type: "expense",
      amount: 20000,
      accountId: card.id,
      categoryId: groceries.id,
    });
    await req(app, "POST", `${m}/transactions`, u.headers, {
      type: "income",
      amount: 3000000,
      accountId: gcash.id,
      categoryId: salary.id,
    });
    const pay = await json<{ transaction: { isCardPayment: boolean } }>(
      req(app, "POST", `${m}/transactions`, u.headers, {
        type: "transfer",
        amount: 120000,
        accountId: gcash.id,
        toAccountId: card.id,
      }),
    );
    expect(pay.transaction.isCardPayment).toBe(true);

    const accts = await json<Acct[]>(req(app, "GET", `${m}/accounts`, u.headers));
    expect(accts.find((a) => a.id === gcash.id)!.balance).toBe(500000 - 125050 + 3000000 - 120000);
    expect(accts.find((a) => a.id === card.id)!.balance).toBe(-100000 - 20000 + 120000);
    const ov = await json<Ov>(req(app, "GET", `${m}/overview`, u.headers));
    expect(ov.totals).toMatchObject({ spent: 145050, income: 3000000 });
    expect(ov.netWorth).toBe(500000 - 125050 + 3000000 - 120000 + 0);
    expect(ov.categories[0]).toMatchObject({ name: "Groceries", spent: 145050 });

    const list = await json<{ summary: { spent: number; income: number; transfers: number } }>(
      req(app, "GET", `${m}/transactions`, u.headers),
    );
    expect(list.summary).toMatchObject({ spent: 145050, income: 3000000, transfers: 1 });
  });

  it("rejects bad references, wrong category kinds and same-account transfers", async () => {
    const u = await signUpWithWorkspace(app, `mr-${uniq()}`);
    const o = await signUpWithWorkspace(app, `mo-${uniq()}`);
    const m = `/api/w/${u.personalId}/money`;
    const a = await json<Acct>(req(app, "POST", `${m}/accounts`, u.headers, { name: "Cash", kind: "cash" }));
    const foreign = await json<Acct>(
      req(app, "POST", `/api/w/${o.personalId}/money/accounts`, o.headers, { name: "Theirs", kind: "cash" }),
    );
    const cats = await json<Cat[]>(req(app, "GET", `${m}/categories`, u.headers));
    const salary = cats.find((c) => c.name === "Salary")!;
    expect(
      (await req(app, "POST", `${m}/transactions`, u.headers, { type: "expense", amount: 100, accountId: foreign.id }))
        .status,
    ).toBe(400);
    expect(
      (
        await req(app, "POST", `${m}/transactions`, u.headers, {
          type: "expense",
          amount: 100,
          accountId: a.id,
          categoryId: salary.id,
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await req(app, "POST", `${m}/transactions`, u.headers, {
          type: "transfer",
          amount: 100,
          accountId: a.id,
          toAccountId: a.id,
        })
      ).status,
    ).toBe(400);
    expect(
      (await req(app, "POST", `${m}/transactions`, u.headers, { type: "expense", amount: 0, accountId: a.id })).status,
    ).toBe(400);
    expect(
      (await req(app, "POST", `${m}/transactions`, u.headers, { type: "expense", amount: 1.5, accountId: a.id }))
        .status,
    ).toBe(400);
    expect((await req(app, "GET", `/api/w/${o.personalId}/money/accounts`, u.headers)).status).toBe(404);
  });

  it("caps money XP per day, takes it back on delete, and undo restores", async () => {
    const u = await signUpWithWorkspace(app, `mx-${uniq()}`);
    const m = `/api/w/${u.personalId}/money`;
    const a = await json<Acct>(req(app, "POST", `${m}/accounts`, u.headers, { name: "Cash", kind: "cash" }));
    let xp = 0;
    const ids: string[] = [];
    for (let i = 0; i < 7; i++) {
      const r = await json<{ xp: number; transaction: { id: string } }>(
        req(app, "POST", `${m}/transactions`, u.headers, { type: "expense", amount: 100 + i, accountId: a.id }),
      );
      xp += r.xp;
      ids.push(r.transaction.id);
    }
    expect(xp).toBe(25);
    const past = await json<{ xp: number }>(
      req(app, "POST", `${m}/transactions`, u.headers, {
        type: "expense",
        amount: 100,
        accountId: a.id,
        occurredOn: addDays(today, -2),
      }),
    );
    expect(past.xp).toBe(0);
    expect((await req(app, "DELETE", `${m}/transactions/${ids[0]}`, u.headers)).status).toBe(204);
    const p = await json<{ totalXp: number }>(req(app, "GET", "/api/progress", u.headers));
    expect(p.totalXp).toBe(20);
    expect((await req(app, "POST", `${m}/transactions/${ids[0]}/restore`, u.headers)).status).toBe(200);
    expect((await req(app, "DELETE", `${m}/accounts/${a.id}`, u.headers)).status).toBe(409);
  });

  it("pages with a cursor and filters", async () => {
    const u = await signUpWithWorkspace(app, `mp-${uniq()}`);
    const m = `/api/w/${u.personalId}/money`;
    const a = await json<Acct>(req(app, "POST", `${m}/accounts`, u.headers, { name: "Cash", kind: "cash" }));
    for (let i = 0; i < 5; i++)
      await req(app, "POST", `${m}/transactions`, u.headers, {
        type: "expense",
        amount: 100,
        accountId: a.id,
        occurredOn: addDays(today, -i),
        payee: i === 3 ? "Jollibee 50%_off" : "Store",
      });
    const p1 = await json<{ items: { id: string }[]; nextCursor: string }>(
      req(app, "GET", `${m}/transactions?limit=2`, u.headers),
    );
    const p2 = await json<{ items: { id: string }[]; nextCursor: string }>(
      req(app, "GET", `${m}/transactions?limit=2&cursor=${p1.nextCursor}`, u.headers),
    );
    const p3 = await json<{ items: { id: string }[]; nextCursor: string | null }>(
      req(app, "GET", `${m}/transactions?limit=2&cursor=${p2.nextCursor}`, u.headers),
    );
    expect(new Set([...p1.items, ...p2.items, ...p3.items].map((i) => i.id)).size).toBe(5);
    expect(p3.nextCursor).toBeNull();
    const found = await json<{ items: unknown[] }>(
      req(app, "GET", `${m}/transactions?q=${encodeURIComponent("50%_")}`, u.headers),
    );
    expect(found.items).toHaveLength(1);
    expect((await req(app, "GET", `${m}/transactions?cursor=garbage`, u.headers)).status).toBe(400);
  });

  it("budgets track spending per category", async () => {
    const u = await signUpWithWorkspace(app, `mb-${uniq()}`);
    const m = `/api/w/${u.personalId}/money`;
    const a = await json<Acct>(req(app, "POST", `${m}/accounts`, u.headers, { name: "Cash", kind: "cash" }));
    const cats = await json<Cat[]>(req(app, "GET", `${m}/categories`, u.headers));
    const dining = cats.find((c) => c.name === "Dining out")!;
    expect(
      (
        await req(app, "POST", `${m}/budgets`, u.headers, {
          categoryId: cats.find((c) => c.name === "Salary")!.id,
          monthlyLimit: 100,
        })
      ).status,
    ).toBe(400);
    await req(app, "POST", `${m}/budgets`, u.headers, { categoryId: dining.id, monthlyLimit: 500000 });
    expect((await req(app, "POST", `${m}/budgets`, u.headers, { categoryId: dining.id, monthlyLimit: 1 })).status).toBe(
      409,
    );
    await req(app, "POST", `${m}/transactions`, u.headers, {
      type: "expense",
      amount: 542000,
      accountId: a.id,
      categoryId: dining.id,
    });
    const b = await json<{ category: string; limit: number; spent: number }[]>(
      req(app, "GET", `${m}/budgets`, u.headers),
    );
    expect(b[0]).toMatchObject({ category: "Dining out", limit: 500000, spent: 542000 });
  });

  it("shared workspaces record who paid and net an even split", async () => {
    const owner = await signUpWithWorkspace(app, `ms-${uniq()}`);
    const member = await signUpWithWorkspace(app, `mm-${uniq()}`);
    const org = await json<{ id: string }>(
      req(app, "POST", "/api/auth/organization/create", owner.headers, { name: "Home", slug: `home-m-${Date.now()}` }),
    );
    await db
      .insert(schema.member)
      .values({ organizationId: org.id, userId: member.userId, role: "member", createdAt: new Date() });
    const m = `/api/w/${org.id}/money`;
    const a = await json<Acct>(
      req(app, "POST", `${m}/accounts`, owner.headers, { name: "Household cash", kind: "cash" }),
    );
    await req(app, "POST", `${m}/transactions`, owner.headers, { type: "expense", amount: 300000, accountId: a.id });
    await req(app, "POST", `${m}/transactions`, member.headers, { type: "expense", amount: 100000, accountId: a.id });
    const ov = await json<Ov>(req(app, "GET", `${m}/overview`, owner.headers));
    const o = ov.shared!.members.find((x) => x.id === owner.userId)!;
    expect(o).toMatchObject({ paid: 300000, net: 100000 });
    expect(
      (
        await req(app, "POST", `${m}/transactions`, owner.headers, {
          type: "expense",
          amount: 1,
          accountId: a.id,
          paidBy: owner.personalId,
        })
      ).status,
    ).toBe(400);
  });
});

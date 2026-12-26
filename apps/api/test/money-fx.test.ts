import { describe, expect, it } from "vitest";
import { req, setupApp, signUpWithWorkspace } from "./helpers.ts";

const { app } = setupApp();
const uniq = () => `${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.com`;
type Acct = { id: string; balance: number; balanceBase: number | null; currency: string };
type Tx = { transaction: { amount: number; baseAmount: number; toAmount: number | null; currency: string } };
const json = async <T>(r: Promise<Response> | Response) => (await (await r).json()) as T;

describe("accounts in other currencies", () => {
  it("converts to pesos with your own rate, crosses currencies in transfers, and locks the currency once used", async () => {
    const u = await signUpWithWorkspace(app, `fx-${uniq()}`);
    const m = `/api/w/${u.personalId}/money`;
    const usd = await json<Acct>(
      req(app, "POST", `${m}/accounts`, u.headers, {
        name: "Dollar savings",
        kind: "savings",
        currency: "USD",
        openingBalance: 100000, // US$1,000.00
      }),
    );
    const gcash = await json<Acct>(
      req(app, "POST", `${m}/accounts`, u.headers, { name: "GCash", kind: "ewallet", openingBalance: 0 }),
    );
    expect(usd.currency).toBe("USD");
    // Tests never reach the daily feed, so USD has no rate yet: left out of the totals and named.
    expect(usd.balanceBase).toBeNull();
    let ov = await json<{ assets: number; noRate: string[] }>(req(app, "GET", `${m}/overview`, u.headers));
    expect(ov.noRate).toEqual(["USD"]);
    expect(ov.assets).toBe(0);
    const blocked = await req(app, "POST", `${m}/transactions`, u.headers, {
      type: "expense",
      amount: 1000,
      accountId: usd.id,
    });
    expect(blocked.status).toBe(400);

    const rate = await req(app, "PUT", `${m}/rates`, u.headers, { code: "USD", phpPerUnit: 58 });
    expect(rate.status).toBe(200);
    ov = await json(req(app, "GET", `${m}/overview`, u.headers));
    expect(ov.noRate).toEqual([]);
    expect(ov.assets).toBe(5_800_000); // US$1,000 × ₱58

    // US$10 spent counts as ₱580 in spending.
    const e = await json<Tx>(
      req(app, "POST", `${m}/transactions`, u.headers, { type: "expense", amount: 1000, accountId: usd.id }),
    );
    expect(e.transaction).toMatchObject({ amount: 1000, baseAmount: 58000, currency: "USD" });
    const ov2 = await json<{ totals: { spent: number } }>(req(app, "GET", `${m}/overview`, u.headers));
    expect(ov2.totals.spent).toBe(58000);

    // US$20 to GCash: worked out at the rate, or the amount that really arrived.
    const t1 = await json<Tx>(
      req(app, "POST", `${m}/transactions`, u.headers, {
        type: "transfer",
        amount: 2000,
        accountId: usd.id,
        toAccountId: gcash.id,
      }),
    );
    expect(t1.transaction.toAmount).toBe(116000);
    await req(app, "POST", `${m}/transactions`, u.headers, {
      type: "transfer",
      amount: 2000,
      accountId: usd.id,
      toAccountId: gcash.id,
      toAmount: 115000,
    });
    const accts = await json<Acct[]>(req(app, "GET", `${m}/accounts`, u.headers));
    expect(accts.find((a) => a.id === gcash.id)!.balance).toBe(231000);
    expect(accts.find((a) => a.id === usd.id)!.balance).toBe(100000 - 1000 - 4000);

    const lock = await req(app, "PATCH", `${m}/accounts/${usd.id}`, u.headers, { currency: "SGD" });
    expect(lock.status).toBe(409);

    const rates = await json<{ code: string; mine: number | null; daily: unknown }[]>(
      req(app, "GET", `${m}/rates`, u.headers),
    );
    expect(rates).toEqual([{ code: "USD", mine: 58, daily: null, inFeed: true }]);
    // Clearing your rate goes back to the daily one (none here), so it's left out again.
    await req(app, "PUT", `${m}/rates`, u.headers, { code: "USD", phpPerUnit: null });
    ov = await json(req(app, "GET", `${m}/overview`, u.headers));
    expect(ov.noRate).toEqual(["USD"]);
  });

  it("pays a peso bill from a dollar account at the rate", async () => {
    const u = await signUpWithWorkspace(app, `fx2-${uniq()}`);
    const m = `/api/w/${u.personalId}/money`;
    await req(app, "PUT", `${m}/rates`, u.headers, { code: "USD", phpPerUnit: 50 });
    const usd = await json<Acct>(
      req(app, "POST", `${m}/accounts`, u.headers, {
        name: "Dollars",
        kind: "bank",
        currency: "USD",
        openingBalance: 100000,
      }),
    );
    const bill = await json<{ id: string; nextDue: string }>(
      req(app, "POST", `${m}/bills`, u.headers, {
        name: "Meralco",
        amount: 250000,
        recurrence: "FREQ=MONTHLY;BYMONTHDAY=1",
        nextDue: "2026-12-01",
      }),
    );
    const paid = await req(app, "POST", `${m}/bills/${bill.id}/pay`, u.headers, {
      amount: 250000,
      accountId: usd.id,
    });
    expect(paid.status).toBeLessThan(300);
    const accts = await json<Acct[]>(req(app, "GET", `${m}/accounts`, u.headers));
    // ₱2,500 at ₱50 a dollar is US$50.
    expect(accts.find((a) => a.id === usd.id)!.balance).toBe(100000 - 5000);
  });

  it("shows each currency's totals on its own by default, or all in one currency when chosen", async () => {
    const u = await signUpWithWorkspace(app, `fx3-${uniq()}`);
    const m = `/api/w/${u.personalId}/money`;
    await req(app, "PUT", `${m}/rates`, u.headers, { code: "USD", phpPerUnit: 50 });
    const usd = await json<Acct>(
      req(app, "POST", `${m}/accounts`, u.headers, {
        name: "Dollars",
        kind: "bank",
        currency: "USD",
        openingBalance: 20000,
      }),
    );
    await req(app, "POST", `${m}/accounts`, u.headers, { name: "Cash", kind: "cash", openingBalance: 300000 });
    await req(app, "POST", `${m}/transactions`, u.headers, { type: "expense", amount: 1000, accountId: usd.id });
    type G = { currency: string; assets: number; spent: number };
    type O = { display: { totals: string; currency: string }; groups: G[] };
    let ov = await json<O>(req(app, "GET", `${m}/overview`, u.headers));
    expect(ov.display.totals).toBe("separate");
    expect(ov.groups.map((g) => [g.currency, g.assets, g.spent])).toEqual([
      ["PHP", 300000, 0],
      ["USD", 19000, 1000],
    ]);
    const saved = await req(app, "PUT", `${m}/prefs`, u.headers, { totals: "convert", currency: "USD" });
    expect(saved.status).toBe(200);
    ov = await json<O>(req(app, "GET", `${m}/overview`, u.headers));
    // ₱3,000 is US$60 at ₱50, plus US$190.
    expect(ov.groups).toHaveLength(1);
    expect(ov.groups[0]).toMatchObject({ currency: "USD", assets: 25000, spent: 1000 });
    await req(app, "PUT", `${m}/prefs`, u.headers, { totals: "convert", currency: "PHP" });
    ov = await json<O>(req(app, "GET", `${m}/overview`, u.headers));
    expect(ov.groups[0]).toMatchObject({ currency: "PHP", assets: 1250000, spent: 50000 });
  });
});

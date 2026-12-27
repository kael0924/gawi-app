import { DEFAULT_CATEGORIES, parseQuickLog, type QuickLogContext } from "@gawi/validation";
import { describe, expect, it } from "vitest";

const ctx: QuickLogContext = {
  trackers: [
    { id: "water", name: "Water", unit: "ml", type: "number" },
    { id: "weight", name: "Weight", unit: "kg", type: "number" },
    { id: "sleep", name: "Sleep", unit: "min", type: "duration" },
    { id: "run", name: "Exercise", unit: "min", type: "duration" },
    { id: "guitar", name: "Guitar practice", unit: "min", type: "duration" },
  ],
  accounts: [
    { id: "gcash", name: "GCash" },
    { id: "cash", name: "Wallet" },
    { id: "bpi", name: "BPI Savings" },
  ],
  categories: [
    ...DEFAULT_CATEGORIES.expense.map((n) => ({ id: n, name: n, kind: "expense" })),
    ...DEFAULT_CATEGORIES.income.map((n) => ({ id: n, name: n, kind: "income" })),
  ],
};
const p = (s: string) => parseQuickLog(s, ctx);

describe("quick log parser", () => {
  it("reads spending with merchant, category and account", () => {
    expect(p("grab 180")).toEqual({
      kind: "money",
      type: "expense",
      amount: 18000,
      pesos: false,
      payee: "Grab",
      categoryId: "Transport",
      accountId: null,
      daysAgo: 0,
    });
    expect(p("jollibee 250 lunch gcash")).toMatchObject({
      kind: "money",
      amount: 25000,
      categoryId: "Dining out",
      accountId: "gcash",
      payee: "Jollibee Lunch",
    });
    expect(p("puregold ₱1,250.50 kahapon")).toMatchObject({
      amount: 125050,
      pesos: true,
      categoryId: "Groceries",
      daysAgo: 1,
    });
    expect(p("meralco 2.4k")).toMatchObject({ amount: 240000, categoryId: "Bills and utilities" });
    expect(p("bpi savings 500 shopee")).toMatchObject({ accountId: "bpi", categoryId: "Shopping" });
  });

  it("knows Philippine ride and delivery apps", () => {
    const rides: [string, string][] = [
      ["angkas 95", "Angkas"],
      ["joyride 120", "JoyRide"],
      ["move it 80", "Move It"],
      ["indrive 250", "inDrive"],
      ["gsm 310", "GSM"],
      ["lalamove 450", "Lalamove"],
      ["grab car 380 gcash", "Grab"],
    ];
    for (const [line, payee] of rides)
      expect(p(line), line).toMatchObject({ kind: "money", payee, categoryId: "Transport" });
    expect(p("grab food 420")).toMatchObject({ payee: "GrabFood", categoryId: "Dining out" });
    expect(p("foodpanda 350")).toMatchObject({ payee: "foodpanda", categoryId: "Dining out" });
    expect(p("pandamart 1200")).toMatchObject({ payee: "pandamart", categoryId: "Groceries" });
    expect(p("grabmart 900")).toMatchObject({ payee: "GrabMart", categoryId: "Groceries" });
    // "cash" with no cash account yet: not part of the payee; the form offers Cash.
    const noCash = { ...ctx, accounts: ctx.accounts.filter((a) => a.id !== "cash") };
    expect(parseQuickLog("grab 180 cash", noCash)).toMatchObject({ payee: "Grab", accountId: null, cash: true });
    expect(p("grab 180 cash")).toMatchObject({ payee: "Grab", accountId: "cash" });
  });

  it("reads income", () => {
    expect(p("sahod 25000")).toMatchObject({ kind: "money", type: "income", amount: 2500000, categoryId: "Salary" });
    expect(p("received 1500 freelance")).toMatchObject({ type: "income", categoryId: "Freelance" });
  });

  it("logs trackers in their own unit", () => {
    expect(p("water 500ml")).toEqual({ kind: "tracker", trackerId: "water", value: 500, daysAgo: 0 });
    expect(p("2 baso tubig")).toMatchObject({ trackerId: "water", value: 500 });
    expect(p("uminom 1.5L")).toMatchObject({ trackerId: "water", value: 1500 });
    expect(p("timbang 62.4")).toMatchObject({ trackerId: "weight", value: 62.4 });
    expect(p("weight 140 lbs")).toMatchObject({ trackerId: "weight", value: 63.5 });
    expect(p("tulog 7h 30m kagabi")).toMatchObject({ trackerId: "sleep", value: 450, daysAgo: 1 });
    expect(p("takbo 30 mins")).toMatchObject({ trackerId: "run", value: 30 });
    expect(p("guitar practice 45 min")).toMatchObject({ trackerId: "guitar", value: 45 });
  });

  it("sends meals without a price to food search", () => {
    expect(p("lunch chickenjoy")).toEqual({
      kind: "food",
      query: "chickenjoy",
      meal: "lunch",
      servings: 1,
      daysAgo: 0,
    });
    expect(p("kumain ng big mac")).toMatchObject({ kind: "food", query: "big mac", meal: null });
    expect(p("almusal 2 pandesal")).toMatchObject({ kind: "food", meal: "breakfast" });
  });

  it("makes tasks and gives up honestly", () => {
    expect(p("todo call mama tomorrow")).toEqual({ kind: "task", text: "call mama tomorrow" });
    expect(p("remind me to pay rent")).toEqual({ kind: "task", text: "pay rent" });
    expect(p("hello there")).toEqual({ kind: "unknown" });
    expect(p("   ")).toEqual({ kind: "unknown" });
  });
  it("does not mistake bills, bare tracker words or counts", () => {
    expect(p("water bill 850")).toMatchObject({ kind: "money", amount: 85000, categoryId: "Bills and utilities" });
    expect(p("manila water 1200")).toMatchObject({ kind: "money", amount: 120000 });
    expect(p("tubig bill 500")).toMatchObject({ kind: "money", amount: 50000 });
    expect(p("drink 150")).toMatchObject({ kind: "tracker", trackerId: "water", value: null });
    expect(p("tulog 8")).toMatchObject({ kind: "tracker", trackerId: "sleep", value: 480 });
    expect(p("takbo 30")).toMatchObject({ kind: "tracker", trackerId: "run", value: 30 });
    expect(p("mcdo 2 big mac 320")).toMatchObject({ kind: "money", amount: 32000 });
    expect(p("grab 2 pax 180")).toMatchObject({ kind: "money", amount: 18000, categoryId: "Transport" });
    expect(p("regalo 500")).toMatchObject({ kind: "money", type: "expense", categoryId: "Family and gifts" });
    expect(p("almusal 2 pandesal")).toMatchObject({ kind: "food", query: "pandesal", servings: 2 });
  });
});

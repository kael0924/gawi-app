import { schema } from "@gawi/db";
import { scaleNutrition } from "@gawi/validation";
import { afterEach, describe, expect, it, vi } from "vitest";
import { addDays, todayIn } from "../src/lib/dates.ts";
import { amountText } from "../src/modules/food/service.ts";
import { req, setupApp, signUpWithWorkspace } from "./helpers.ts";

const { app, db } = setupApp();
const uniq = () => `${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.com`;
const today = todayIn("Asia/Manila");
const json = async <T>(r: Promise<Response> | Response) => (await (await r).json()) as T;
type Portion = { id: string; label: string; grams: number };
type Food = {
  id: string;
  name: string;
  source: string;
  basis: string;
  kcal: number;
  protein: number | null;
  mine: boolean;
  portions: Portion[];
};
type Item = {
  id: string;
  kcal: number;
  protein: number | null;
  grams: number | null;
  amountText: string;
  meal: string;
};
type Day = {
  meals: Record<string, { items: Item[]; kcal: number }>;
  totals: { kcal: number; protein: number; macrosComplete: boolean };
  goals: { calorieGoal: number | null };
  count: number;
};

describe("food maths", () => {
  it("scales per 100 g and per serving, keeping unknown macros unknown", () => {
    expect(scaleNutrition({ basis: "per_100g", kcal: 130, protein: 2.69, carbs: 28.17, fat: 0.28 }, 158)).toEqual({
      kcal: 205.4,
      protein: 4.3,
      carbs: 44.5,
      fat: 0.4,
    });
    expect(scaleNutrition({ basis: "per_serving", kcal: 450, protein: null, carbs: 40, fat: null }, 1.5)).toEqual({
      kcal: 675,
      protein: null,
      carbs: 60,
      fat: null,
    });
    expect(amountText(120, "g")).toBe("120 g");
    expect(amountText(1.5, "1 cup, chopped")).toBe("1.5 cup, chopped");
    expect(amountText(2, "3 oz")).toBe("2 × 3 oz");
  });
});

describe("food", () => {
  it("ships the USDA dataset with a source on every food", async () => {
    const rows = await db.select().from(schema.foodItems);
    const usda = rows.filter((r) => r.source === "usda");
    expect(usda.length).toBeGreaterThan(100);
    expect(usda.every((r) => r.sourceRef && r.sourceName && r.workspaceId === null)).toBe(true);
  });

  it("calorie balance: eaten against maintenance, week total leaves out today", async () => {
    const u = await signUpWithWorkspace(app, `bal-${uniq()}`);
    const base = `/api/w/${u.personalId}/food`;
    type Bal = {
      maintenanceKcal: number | null;
      days: { date: string; kcal: number; balance: number | null; partial: boolean }[];
      week: { balance: number; days: number; kg: number };
    };
    const empty = await json<Bal>(req(app, "GET", `${base}/balance?end=${today}`, u.headers));
    expect(empty.maintenanceKcal).toBeNull();
    expect(empty.days).toHaveLength(14);

    const custom = await json<{ id: string }>(
      req(app, "POST", `${base}/foods`, u.headers, { name: "Test bowl", servingLabel: "1 bowl", kcal: 500 }),
    );
    const log = (date: string, quantity: number) =>
      req(app, "POST", `${base}/logs`, u.headers, { date, meal: "lunch", foodId: custom.id, quantity });
    await log(addDays(today, -1), 3); // 1,500 eaten
    await log(addDays(today, -2), 5); // 2,500 eaten
    await log(today, 1);
    // Leaves the other goals as they were.
    expect(
      (
        await req(app, "PUT", `${base}/settings`, u.headers, {
          calorieGoal: null,
          proteinGoal: null,
          carbsGoal: null,
          fatGoal: null,
          maintenanceKcal: 2000,
          bodyProfile: { sex: "female", birthYear: 1995, heightCm: 160, activity: "light" },
        })
      ).status,
    ).toBe(200);
    const b = await json<Bal>(req(app, "GET", `${base}/balance?end=${today}`, u.headers));
    expect(b.maintenanceKcal).toBe(2000);
    const day = (d: string) => b.days.find((x) => x.date === d)!;
    expect(day(addDays(today, -1)).balance).toBe(500);
    expect(day(addDays(today, -2)).balance).toBe(-500);
    expect(day(today)).toMatchObject({ partial: true, balance: 1500 });
    expect(b.week).toMatchObject({ balance: 0, days: 2 });
    expect(day(addDays(today, -3)).balance).toBeNull();
  });

  it("finds fast food by chain, with or without the apostrophe, and logs it per serving", async () => {
    const u = await signUpWithWorkspace(app, `food-${uniq()}`);
    const base = `/api/w/${u.personalId}/food`;
    const search = async (q: string) =>
      (await json<{ foods: Food[] }>(req(app, "GET", `${base}/search?q=${encodeURIComponent(q)}`, u.headers))).foods;
    for (const q of ["big mac", "mcdonalds big mac", "mcdo big mac", "McDonald's big mac"]) {
      expect(
        (await search(q)).map((f) => f.name),
        q,
      ).toContain("Big Mac");
    }
    const mac = (await search("big mac")).find((f) => f.name === "Big Mac")!;
    expect(mac).toMatchObject({ source: "restaurant", basis: "per_serving", kcal: 752, protein: 29 });

    const add = await json<{ item: Item }>(
      req(app, "POST", `${base}/logs`, u.headers, { date: today, meal: "lunch", foodId: mac.id, quantity: 1.5 }),
    );
    expect(add.item.kcal).toBeCloseTo(1128, 5);
    expect(add.item.grams).toBeNull();

    // Starbucks publishes calories only: the rest stays unknown, never 0.
    const frap = (await search("starbucks mocha frappuccino")).find((f) => f.name === "Mocha Frappuccino")!;
    expect(frap).toMatchObject({ kcal: 268, protein: null });
    const drink = await json<{ item: Item }>(
      req(app, "POST", `${base}/logs`, u.headers, { date: today, meal: "snack", foodId: frap.id, quantity: 1 }),
    );
    expect(drink.item).toMatchObject({ kcal: 268, protein: null });

    // Shakey's pizza is per slice; "shakeys" works without the apostrophe.
    const slice = (await search("shakeys classic cheese thin regular")).find(
      (f) => f.name === "Classic Cheese pizza (Thin Crust, Regular)",
    )!;
    expect(slice).toMatchObject({ kcal: 133, protein: 5, basis: "per_serving" });
    // Rows Shakey's printed with contradicting numbers are left out.
    expect((await search("texas chicken bbq")).some((f) => f.name.startsWith("Texas Chicken"))).toBe(false);
  });

  it("searches, logs with portions, totals on the server, and caps XP", async () => {
    const u = await signUpWithWorkspace(app, `food-${uniq()}`);
    const base = `/api/w/${u.personalId}/food`;
    const found = await json<{ foods: Food[] }>(req(app, "GET", `${base}/search?q=rice%20white%20cooked`, u.headers));
    const rice = found.foods.find((f) => f.name.startsWith("Rice, white, cooked"))!;
    expect(rice.source).toBe("usda");
    const cup = rice.portions.find((p) => p.label === "1 cup")!;
    expect(cup.grams).toBe(158);

    const add = await json<{ item: Item; xp: number }>(
      req(app, "POST", `${base}/logs`, u.headers, {
        date: today,
        meal: "lunch",
        foodId: rice.id,
        portionId: cup.id,
        quantity: 1.5,
      }),
    );
    expect(add.xp).toBe(5);
    expect(add.item.grams).toBe(237);
    expect(add.item.amountText).toBe("1.5 cup");
    expect(add.item.kcal).toBeCloseTo((rice.kcal * 237) / 100, 1);

    // Plain grams.
    const g = await json<{ item: Item }>(
      req(app, "POST", `${base}/logs`, u.headers, { date: today, meal: "dinner", foodId: rice.id, quantity: 100 }),
    );
    expect(g.item.amountText).toBe("100 g");
    expect(g.item.kcal).toBe(rice.kcal);

    // A portion from another food is refused.
    const egg = (await json<{ foods: Food[] }>(req(app, "GET", `${base}/search?q=egg%20fried`, u.headers))).foods[0]!;
    const bad = await req(app, "POST", `${base}/logs`, u.headers, {
      date: today,
      meal: "lunch",
      foodId: rice.id,
      portionId: egg.portions[0]!.id,
      quantity: 1,
    });
    expect(bad.status).toBe(400);

    // XP stops after 5 logs today.
    for (let i = 0; i < 4; i++)
      await req(app, "POST", `${base}/logs`, u.headers, { date: today, meal: "snack", foodId: egg.id, quantity: 50 });
    const sixth = await json<{ xp: number }>(
      req(app, "POST", `${base}/logs`, u.headers, { date: today, meal: "snack", foodId: egg.id, quantity: 50 }),
    );
    expect(sixth.xp).toBe(0);

    const d = await json<Day>(req(app, "GET", `${base}/day?date=${today}`, u.headers));
    expect(d.count).toBe(7);
    const sum = Object.values(d.meals)
      .flatMap((m) => m.items)
      .reduce((s, i) => s + i.kcal, 0);
    expect(d.totals.kcal).toBeCloseTo(sum, 1);
    expect(d.totals.macrosComplete).toBe(true);

    // Edit scales from the snapshot; delete takes back today's XP; restore brings the entry back.
    const upd = await json<Item>(req(app, "PATCH", `${base}/logs/${add.item.id}`, u.headers, { quantity: 1 }));
    expect(upd.grams).toBe(158);
    expect(upd.kcal).toBeCloseTo((rice.kcal * 158) / 100, 1);
    expect((await req(app, "DELETE", `${base}/logs/${add.item.id}`, u.headers)).status).toBe(204);
    const after = await json<Day>(req(app, "GET", `${base}/day?date=${today}`, u.headers));
    expect(after.count).toBe(6);
    expect((await req(app, "POST", `${base}/logs/${add.item.id}/restore`, u.headers)).status).toBe(200);
  });

  it("custom foods are labelled My food, private, and logged in servings", async () => {
    const a = await signUpWithWorkspace(app, `fa-${uniq()}`);
    const b = await signUpWithWorkspace(app, `fb-${uniq()}`);
    const base = `/api/w/${a.personalId}/food`;
    const food = await json<Food>(
      req(app, "POST", `${base}/foods`, a.headers, {
        name: "Mama's kare-kare",
        servingLabel: "1 bowl",
        kcal: 450,
        protein: 25,
        carbs: null,
        fat: 30,
      }),
    );
    expect(food.source).toBe("user");
    expect(food.mine).toBe(true);
    const log = await json<{ item: Item }>(
      req(app, "POST", `${base}/logs`, a.headers, { date: today, meal: "dinner", foodId: food.id, quantity: 2 }),
    );
    expect(log.item.kcal).toBe(900);
    expect(log.item.amountText).toBe("2 serving (1 bowl)");
    const day = await json<Day>(req(app, "GET", `${base}/day?date=${today}`, a.headers));
    expect(day.totals.macrosComplete).toBe(false);

    // Changing the food later never rewrites the logged day.
    await req(app, "PATCH", `${base}/foods/${food.id}`, a.headers, { kcal: 300 });
    expect((await req(app, "PATCH", `${base}/foods/${food.id}`, a.headers, {})).status).toBe(200);
    const again = await json<Day>(req(app, "GET", `${base}/day?date=${today}`, a.headers));
    expect(again.totals.kcal).toBe(900);

    // Someone else can't see, log or change it.
    const bBase = `/api/w/${b.personalId}/food`;
    const s = await json<{ foods: Food[] }>(req(app, "GET", `${bBase}/search?q=kare-kare`, b.headers));
    // Shared products may match the word; the other person's own food must not.
    expect(s.foods.some((x) => x.id === food.id || x.mine)).toBe(false);
    const steal = await req(app, "POST", `${bBase}/logs`, b.headers, {
      date: today,
      meal: "dinner",
      foodId: food.id,
      quantity: 1,
    });
    expect(steal.status).toBe(400);
    expect((await req(app, "PATCH", `${bBase}/foods/${food.id}`, b.headers, { kcal: 1 })).status).toBe(404);
    // Nor reach A's log.
    expect((await req(app, "GET", `${base}/day?date=${today}`, b.headers)).status).toBe(404);

    // Recent foods come back for an empty search.
    const recent = await json<{ recent: boolean; foods: Food[] }>(req(app, "GET", `${base}/search?q=`, a.headers));
    expect(recent.recent).toBe(true);
    expect(recent.foods[0]!.id).toBe(food.id);
  });

  it("goals, copy yesterday and undo", async () => {
    const u = await signUpWithWorkspace(app, `fc-${uniq()}`);
    const base = `/api/w/${u.personalId}/food`;
    const s = await json<{ calorieGoal: number }>(
      req(app, "PUT", `${base}/settings`, u.headers, {
        calorieGoal: 1800,
        proteinGoal: 90,
        carbsGoal: 225,
        fatGoal: 60,
      }),
    );
    expect(s.calorieGoal).toBe(1800);
    const banana = (await json<{ foods: Food[] }>(req(app, "GET", `${base}/search?q=banana`, u.headers))).foods[0]!;
    const yesterday = addDays(today, -1);
    const y = await json<{ xp: number }>(
      req(app, "POST", `${base}/logs`, u.headers, {
        date: yesterday,
        meal: "breakfast",
        foodId: banana.id,
        quantity: 118,
      }),
    );
    expect(y.xp).toBe(0); // only today's logs earn XP
    const copy = await json<{ copied: number; ids: string[] }>(
      req(app, "POST", `${base}/copy`, u.headers, { from: yesterday, to: today }),
    );
    expect(copy.copied).toBe(1);
    const d = await json<Day>(req(app, "GET", `${base}/day?date=${today}`, u.headers));
    expect(d.count).toBe(1);
    expect(d.goals.calorieGoal).toBe(1800);
    // No future days, and no runaway copies.
    const tomorrow = addDays(today, 1);
    expect(
      (
        await req(app, "POST", `${base}/logs`, u.headers, {
          date: tomorrow,
          meal: "lunch",
          foodId: banana.id,
          quantity: 1,
        })
      ).status,
    ).toBe(400);
    expect((await req(app, "POST", `${base}/copy`, u.headers, { from: today, to: tomorrow })).status).toBe(400);
    await db.insert(schema.foodLogs).values(
      Array.from({ length: 99 }, () => ({
        workspaceId: u.personalId,
        createdBy: u.userId,
        localDate: yesterday,
        meal: "snack",
        name: "Filler",
        source: "usda",
        quantity: 1,
        unitLabel: "g",
        kcal: 1,
      })),
    );
    expect((await req(app, "POST", `${base}/copy`, u.headers, { from: yesterday, to: today })).status).toBe(400);
    expect(
      (
        await req(app, "POST", `${base}/logs`, u.headers, {
          date: yesterday,
          meal: "lunch",
          foodId: banana.id,
          quantity: 1,
        })
      ).status,
    ).toBe(400);
    await req(app, "POST", `${base}/logs/remove`, u.headers, { ids: copy.ids });
    expect((await json<Day>(req(app, "GET", `${base}/day?date=${today}`, u.headers))).count).toBe(0);
  });

  it("is personal only", async () => {
    const owner = await signUpWithWorkspace(app, `fs-${uniq()}`);
    const org = await json<{ id: string }>(
      req(app, "POST", "/api/auth/organization/create", owner.headers, { name: "Home", slug: `home-f-${Date.now()}` }),
    );
    expect((await req(app, "GET", `/api/w/${org.id}/food/day?date=${today}`, owner.headers)).status).toBe(403);
  });
});

describe("food, part 2", () => {
  afterEach(() => vi.restoreAllMocks());
  const off = (body: unknown, status = 200) =>
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify(body), { status }));

  it("looks up a barcode once, caches it with its source, and only trusts label servings in grams", async () => {
    const u = await signUpWithWorkspace(app, `fbc-${uniq()}`);
    const base = `/api/w/${u.personalId}/food`;
    const code = `48${Date.now().toString().slice(-11)}`;
    const spy = off({
      code,
      status: 1,
      product: {
        product_name: "Test crackers",
        brands: "Acme, Acme Foods",
        serving_size: "25 g",
        serving_quantity: 25,
        nutriments: { "energy-kcal_100g": 480, proteins_100g: 9, carbohydrates_100g: 70, fat_100g: 18 },
      },
    });
    const f = await json<Food & { brand: string; sourceRef: string }>(
      req(app, "GET", `${base}/barcode/${code}`, u.headers),
    );
    expect(f.source).toBe("off");
    expect(f.brand).toBe("Acme");
    expect(f.sourceRef).toBe(code);
    expect(f.portions).toEqual([expect.objectContaining({ label: "1 serving (25 g)", grams: 25 })]);
    const url = String(spy.mock.calls[0]![0]);
    expect(url.startsWith(`https://world.openfoodfacts.org/api/v2/product/${code}.json`)).toBe(true);
    expect((spy.mock.calls[0]![1]!.headers as Record<string, string>)["User-Agent"]).toMatch(/^Gawi\//);
    // Second lookup comes from the cache.
    await req(app, "GET", `${base}/barcode/${code}`, u.headers);
    expect(spy).toHaveBeenCalledTimes(1);
    const log = await json<{ item: Item }>(
      req(app, "POST", `${base}/logs`, u.headers, {
        date: today,
        meal: "snack",
        foodId: f.id,
        portionId: f.portions[0]!.id,
        quantity: 2,
      }),
    );
    expect(log.item.kcal).toBe(240);
  });

  it("says plainly when a barcode is unknown, lacks calories, or the service is down", async () => {
    const u = await signUpWithWorkspace(app, `fbd-${uniq()}`);
    const base = `/api/w/${u.personalId}/food`;
    expect((await req(app, "GET", `${base}/barcode/12ab`, u.headers)).status).toBe(400);
    off({ status: 0, status_verbose: "product not found" });
    expect((await req(app, "GET", `${base}/barcode/00000000017`, u.headers)).status).toBe(404);
    vi.restoreAllMocks();
    off({ status: 1, code: "4800000000019", product: { product_name: "No numbers", nutriments: {} } });
    const r = await req(app, "GET", `${base}/barcode/4800000000019`, u.headers);
    expect(r.status).toBe(404);
    expect(await r.text()).toContain("not its calories");
    vi.restoreAllMocks();
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("offline"));
    expect((await req(app, "GET", `${base}/barcode/4800000000026`, u.headers)).status).toBe(502);
  });

  it("saved meals, log again, and the week", async () => {
    const u = await signUpWithWorkspace(app, `fsm-${uniq()}`);
    const base = `/api/w/${u.personalId}/food`;
    const rice = (await json<{ foods: Food[] }>(req(app, "GET", `${base}/search?q=rice%20white%20cooked`, u.headers)))
      .foods[0]!;
    const egg = (await json<{ foods: Food[] }>(req(app, "GET", `${base}/search?q=egg%20fried`, u.headers))).foods[0]!;
    const y = addDays(today, -1);
    const first = await json<{ item: Item }>(
      req(app, "POST", `${base}/logs`, u.headers, {
        date: y,
        meal: "breakfast",
        foodId: rice.id,
        portionId: rice.portions[0]!.id,
        quantity: 1,
      }),
    );
    await req(app, "POST", `${base}/logs`, u.headers, {
      date: y,
      meal: "breakfast",
      foodId: egg.id,
      portionId: egg.portions[0]!.id,
      quantity: 2,
    });
    expect(
      (await req(app, "POST", `${base}/meals`, u.headers, { name: "Empty", date: y, meal: "dinner" })).status,
    ).toBe(400);
    const saved = await json<{ id: string; count: number }>(
      req(app, "POST", `${base}/meals`, u.headers, { name: "Silog breakfast", date: y, meal: "breakfast" }),
    );
    expect(saved.count).toBe(2);
    const list = await json<{ name: string; kcal: number }[]>(req(app, "GET", `${base}/meals`, u.headers));
    expect(list[0]!.name).toBe("Silog breakfast");
    const logged = await json<{ items: Item[]; xp: number }>(
      req(app, "POST", `${base}/meals/${saved.id}/log`, u.headers, { date: today, meal: "breakfast" }),
    );
    expect(logged.items.length).toBe(2);
    expect(logged.xp).toBe(5); // one action, one award
    expect(logged.items.reduce((s, i) => s + i.kcal, 0)).toBeCloseTo(list[0]!.kcal, 0);

    // Log again repeats the same portion and amount.
    const again = await json<{ item: Item }>(
      req(app, "POST", `${base}/logs/${first.item.id}/repeat`, u.headers, { date: today, meal: "lunch" }),
    );
    expect(again.item.amountText).toBe("1 cup");
    expect(again.item.grams).toBe(158);

    const w = await json<{ days: { date: string; kcal: number }[]; average: number | null; top: { times: number }[] }>(
      req(app, "GET", `${base}/week?end=${today}`, u.headers),
    );
    expect(w.days.length).toBe(7);
    expect(w.days[6]!.date).toBe(today);
    // Today is still in progress, so only yesterday counts toward the average.
    expect(w.average).toBe(w.days[5]!.kcal);
    expect(w.top[0]!.times).toBeGreaterThanOrEqual(2);

    // Another user can't touch the saved meal.
    const other = await signUpWithWorkspace(app, `fso-${uniq()}`);
    expect(
      (
        await req(app, "POST", `/api/w/${other.personalId}/food/meals/${saved.id}/log`, other.headers, {
          date: today,
          meal: "lunch",
        })
      ).status,
    ).toBe(404);
    expect((await req(app, "DELETE", `${base}/meals/${saved.id}`, u.headers)).status).toBe(204);
  });
});

// Local demo data for Mika (and a shared "Santos Home" with Paolo). Goes through the real API, so every row
// passes the same validation and services as the app. Past days earn no XP in the app (no XP for back-filling),
// so the XP those days would have earned is written at the end, by the same rules, to give Progress a history.
// Invented people and numbers only. Food comes from the shared reference dataset, never made up.
import { and, type Db, eq, gte, inArray, isTable, lt, schema } from "@gawi/db";
import { createApp } from "./app.ts";
import type { createAuth } from "./auth.ts";
import { addDays, localDateOf } from "./lib/dates.ts";
import { LOG_XP_PER_TRACKER_PER_DAY, XP } from "./lib/xp.ts";
import { dayValue, goalMet, hasDailyGoal } from "./modules/trackers/logic.ts";

const TZ = "Asia/Manila";
const ORIGIN = "http://localhost:3000";
const DAYS = 120;
/** Days ago with nothing logged at all. */
const SICK = new Set([47, 48]);

type Json = Record<string, unknown>;

/** Same numbers on every run. */
function rng(seed: number) {
  let a = seed;
  const next = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    chance: (p: number) => next() < p,
    int: (lo: number, hi: number) => lo + Math.floor(next() * (hi - lo + 1)),
    pick: <T>(xs: readonly T[]) => xs[Math.floor(next() * xs.length)]!,
  };
}

const doc = (...paras: string[]) => ({
  type: "doc",
  content: paras.map((t) => (t ? { type: "paragraph", content: [{ type: "text", text: t }] } : { type: "paragraph" })),
});
const at = (day: string, time: string) => `${day}T${time}:00+08:00`;
const weekday = (day: string) => new Date(`${day}T00:00:00Z`).getUTCDay();
const pesos = (n: number) => Math.round(n * 100);

export async function seedDemo(opts: {
  db: Db;
  auth: ReturnType<typeof createAuth>;
  mika: { email: string; password: string };
  paolo: { email: string; password: string };
  reset: boolean;
}) {
  const { db } = opts;
  const app = createApp({ db, auth: opts.auth, push: null });
  const today = localDateOf(new Date(), TZ);
  const R = rng(20261225);

  async function signIn(a: { email: string; password: string }) {
    const res = await app.request("/api/auth/sign-in/email", {
      method: "POST",
      headers: { "content-type": "application/json", origin: ORIGIN },
      body: JSON.stringify(a),
    });
    if (res.status !== 200) throw new Error(`sign-in ${a.email} failed: ${res.status} ${await res.text()}`);
    const cookie = res.headers
      .getSetCookie()
      .map((c) => c.split(";")[0])
      .join("; ");
    return async <T = Json>(method: string, path: string, body?: unknown): Promise<T> => {
      const r = await app.request(path, {
        method,
        headers: { cookie, origin: ORIGIN, ...(body === undefined ? {} : { "content-type": "application/json" }) },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      const text = await r.text();
      if (r.status >= 300) throw new Error(`${method} ${path} -> ${r.status}: ${text.slice(0, 300)}`);
      return (text ? JSON.parse(text) : null) as T;
    };
  }

  const userId = async (email: string) =>
    (await db.select({ id: schema.user.id }).from(schema.user).where(eq(schema.user.email, email)))[0]!.id;
  const mikaId = await userId(opts.mika.email);
  const paoloId = await userId(opts.paolo.email);

  const mine = await db
    .select({ id: schema.organization.id, kind: schema.organization.kind, name: schema.organization.name })
    .from(schema.member)
    .innerJoin(schema.organization, eq(schema.organization.id, schema.member.organizationId))
    .where(eq(schema.member.userId, mikaId));
  const personal = mine.find((w) => w.kind === "personal")!.id;
  const oldHome = mine.find((w) => w.kind !== "personal" && w.name === "Santos Home");

  const [hasData] = await db
    .select({ id: schema.trackerDefinitions.id })
    .from(schema.trackerDefinitions)
    .where(eq(schema.trackerDefinitions.workspaceId, personal))
    .limit(1);
  if (hasData && !opts.reset) {
    console.info("kept Mika's demo data (run `pnpm db:seed --reset` to rebuild it)");
    return;
  }

  if (opts.reset) {
    // Only the demo account's own data: its personal workspace content, the demo shared workspace, its XP.
    const contentTables = (Object.values(schema) as unknown[]).filter(
      (t): t is typeof schema.tasks => isTable(t) && "workspaceId" in t,
    );
    await db.transaction(async (tx) => {
      for (const t of contentTables) await tx.delete(t).where(eq(t.workspaceId, personal));
      if (oldHome) await tx.delete(schema.organization).where(eq(schema.organization.id, oldHome.id));
      await tx.delete(schema.xpEvents).where(inArray(schema.xpEvents.userId, [mikaId, paoloId]));
      await tx.delete(schema.userBadges).where(inArray(schema.userBadges.userId, [mikaId, paoloId]));
    });
    console.info("cleared Mika's demo data");
  }

  const api = await signIn(opts.mika);
  const w = (path: string) => `/api/w/${personal}${path}`;
  await api("PATCH", "/api/me/preferences", { showXp: true, celebrations: true });

  // ── Trackers: 120 days of history ────────────────────────────────────────────────────────────────
  type Tracker = { id: string };
  const preset = async (key: string, extra: Json = {}) => {
    const { PRESETS } = await import("@gawi/validation");
    return api<Tracker>("POST", w("/trackers"), { ...PRESETS[key as keyof typeof PRESETS], ...extra });
  };
  const water = await preset("water", { goalValue: 2500 });
  const weight = await preset("weight", { goalValue: 64 });
  const sleep = await preset("sleep", { goalValue: 450 });
  const exercise = await preset("exercise");
  const reading = await preset("habit", { name: "Read 20 pages", icon: "book" });
  const guitar = await preset("skill", { name: "Guitar", schedule: "weekly" });

  const entry = (t: Tracker, body: Json) => api("POST", w(`/trackers/${t.id}/entries`), body);
  let kg = 68.6;
  for (let i = DAYS; i >= 0; i--) {
    const d = addDays(today, -i);
    if (SICK.has(i)) continue; // a sick weekend: nothing logged, so streaks reset once
    const recent = i < 21; // a better last few weeks, so streaks show
    if (i > 0 || R.chance(0.6)) {
      const glasses = R.int(recent ? 7 : 4, 11);
      for (let g = 0; g < Math.min(glasses, 4); g++)
        await entry(water, {
          value: Math.round((glasses * 250) / Math.min(glasses, 4)),
          occurredAt: at(d, `${String(8 + g * 3).padStart(2, "0")}:15`),
        });
    }
    if (i % R.pick([2, 3]) === 0) {
      kg = Math.max(65.4, kg - R.next() * 0.12 + (R.chance(0.25) ? 0.15 : 0));
      await entry(weight, { value: Math.round(kg * 10) / 10, occurredAt: at(d, "07:00") });
    }
    {
      const mins = R.int(recent ? 400 : 330, 500);
      const wake = new Date(`${d}T06:30:00+08:00`);
      await entry(sleep, {
        value: mins,
        occurredAt: new Date(wake.getTime() - mins * 60_000).toISOString(),
        endedAt: wake.toISOString(),
      });
    }
    const wd = weekday(d);
    if (wd >= 1 && wd <= 5 && R.chance(recent ? 0.85 : 0.6) && i > 0)
      await entry(exercise, { value: R.pick([20, 30, 30, 35, 45]), occurredAt: at(d, "18:00") });
    if (i > 0 && (i <= 12 || R.chance(0.7))) await entry(reading, { value: 1, occurredAt: at(d, "21:30") });
    if (wd === 6 && i > 0)
      await entry(guitar, { value: Math.min(7, 3 + Math.floor((DAYS - i) / 30)), occurredAt: at(d, "15:00") });
  }

  // ── Tasks ────────────────────────────────────────────────────────────────────────────────────────
  const home = await api<{ id: string }>("POST", w("/task-lists"), { name: "Home", color: "habit" });
  const work = await api<{ id: string }>("POST", w("/task-lists"), { name: "Work", color: "task" });
  const task = (body: Json) => api<{ id: string }>("POST", w("/tasks"), body);
  const doneTasks: { id: string; day: string }[] = [];
  for (const [title, listId, ago] of [
    ["Renew passport appointment", home.id, 18],
    ["Send Q4 report draft", work.id, 9],
    ["Pay condo association dues", home.id, 6],
    ["Book flights to Cebu", home.id, 4],
    ["Review onboarding deck", work.id, 2],
    ["Buy noche buena groceries", home.id, 1],
  ] as const) {
    const t = await task({ title, listId, dueDate: addDays(today, -ago) });
    await api("PATCH", w(`/tasks/${t.id}`), { status: "done" });
    doneTasks.push({ id: t.id, day: addDays(today, -ago) });
  }
  await task({ title: "Call Lola for her birthday", listId: home.id, dueDate: today, dueTime: "18:00", priority: 2 });
  await task({ title: "Wrap gifts for the cousins", listId: home.id, dueDate: today, priority: 1 });
  await task({ title: "Water the plants", listId: home.id, dueDate: today, recurrence: "FREQ=WEEKLY;BYDAY=WE,SA" });
  await task({ title: "Return the borrowed tripod", listId: home.id, dueDate: addDays(today, -2) });
  await task({
    title: "Plan 2027 budget",
    listId: home.id,
    dueDate: addDays(today, 5),
    priority: 2,
    subtasks: [
      { id: "s1", title: "List fixed bills", done: true },
      { id: "s2", title: "Set savings target", done: false },
      { id: "s3", title: "Pick spending limits", done: false },
    ],
  });
  await task({ title: "Year-end retro notes", listId: work.id, dueDate: addDays(today, 3), priority: 1 });
  await task({
    title: "Weekly 1:1 prep",
    listId: work.id,
    dueDate: addDays(today, 1),
    recurrence: "FREQ=WEEKLY;BYDAY=FR",
  });
  await task({ title: "Look into a standing desk" });

  // ── Notes ────────────────────────────────────────────────────────────────────────────────────────
  const note = (body: Json) => api<{ id: string }>("POST", w("/notes"), body);
  const ideas = await note({
    title: "Ideas for 2027",
    tags: ["planning"],
    content: doc("Learn to make proper sinigang from Mama.", "Try a 10K in March.", "Weekend market stall with Paolo?"),
  });
  await api("PATCH", w(`/notes/${ideas.id}`), { pinned: true });
  await note({ title: "Adobo (Lola's way)", templateId: "recipe", tags: ["recipes"] });
  await note({ title: "Baguio trip, February", templateId: "trip", tags: ["travel"] });
  await note({ title: "Team sync, Dec 22", templateId: "meeting", tags: ["work"] });
  await note({
    title: "Books to read",
    tags: ["reading"],
    content: doc("Atomic Habits", "Noli Me Tangere (again)", "The Psychology of Money"),
  });

  // ── Diary: about 55 of the last 70 days ───────────────────────────────────────────────────────────
  const lines = [
    ["Long day at work but the run after helped.", 4, ["work", "exercise"]],
    ["Rainy. Stayed in, read, made champorado.", 4, ["home"]],
    ["Felt tired and a bit low. Early night.", 2, ["tired"]],
    ["Lunch with Paolo and the barkada. Laughed a lot.", 5, ["friends"]],
    ["Budget check: on track this month.", 4, ["money"]],
    ["Traffic on EDSA was terrible. Podcast saved me.", 3, ["commute"]],
    ["Guitar practice finally clicked on the F chord.", 5, ["guitar"]],
    ["Skipped the workout. Tomorrow.", 3, []],
  ] as const;
  for (let i = 70; i >= 0; i--) {
    if ((i > 0 && !R.chance(0.78)) || SICK.has(i)) continue;
    const [text, mood, tags] =
      i === 0 ? (["Christmas with the family. Full and happy.", 5, ["family"]] as const) : R.pick(lines);
    await api("PUT", w(`/diary/${addDays(today, -i)}`), { mood, tags: [...tags], content: doc(text) });
  }

  // ── Money ────────────────────────────────────────────────────────────────────────────────────────
  type Cat = { id: string; name: string; kind: string; parentId: string | null };
  const account = (body: Json) => api<{ id: string }>("POST", w("/money/accounts"), body);
  const cash = await account({ name: "Wallet", kind: "cash", openingBalance: pesos(1800) });
  const gcash = await account({
    name: "GCash",
    kind: "ewallet",
    institutionOther: "GCash",
    openingBalance: pesos(3200),
  });
  const bank = await account({
    name: "Payroll account",
    kind: "bank",
    institutionOther: "Demo Bank",
    openingBalance: pesos(42000),
  });
  const card = await account({
    name: "Credit card",
    kind: "credit_card",
    institutionOther: "Demo Bank",
    openingBalance: 0,
  });
  const cats = await api<Cat[]>("GET", w("/money/categories"));
  const cat = (name: string) => {
    const c = cats.find((x) => x.name.toLowerCase() === name.toLowerCase());
    if (!c) throw new Error(`no category "${name}" (have: ${cats.map((x) => x.name).join(", ")})`);
    return c.id;
  };
  const tx = (body: Json) => api("POST", w("/money/transactions"), body);
  // From the 1st of a month, so the first month in Review isn't a partial one.
  let moneyFrom = addDays(today, -DAYS);
  while (moneyFrom.slice(8) !== "01") moneyFrom = addDays(moneyFrom, 1);
  let cardOwed = 0;
  for (let i = DAYS; i >= 0; i--) {
    const d = addDays(today, -i);
    if (d < moneyFrom) continue;
    const dom = Number(d.slice(8));
    if (dom === 1 || dom === 16) {
      await tx({
        type: "transfer",
        amount: pesos(1000),
        accountId: bank.id,
        toAccountId: cash.id,
        occurredOn: d,
        note: "ATM",
      });
      await tx({ type: "transfer", amount: pesos(2500), accountId: bank.id, toAccountId: gcash.id, occurredOn: d });
    }
    if (dom === 20 && cardOwed > 0) {
      await tx({
        type: "transfer",
        amount: cardOwed,
        accountId: bank.id,
        toAccountId: card.id,
        occurredOn: d,
        note: "Card payment",
      });
      cardOwed = 0;
    }
    if (dom === 15 || dom === 30)
      await tx({
        type: "income",
        amount: pesos(32500),
        accountId: bank.id,
        categoryId: cat("Salary"),
        occurredOn: d,
        payee: "Employer",
      });
    if (dom === 5)
      await tx({
        type: "expense",
        amount: pesos(14000),
        accountId: bank.id,
        categoryId: cat("Rent and housing"),
        occurredOn: d,
        payee: "Landlord",
      });
    const grocery = pesos(R.int(1800, 3400));
    if (weekday(d) === 6) cardOwed += grocery;
    if (weekday(d) === 6)
      await tx({
        type: "expense",
        amount: grocery,
        accountId: card.id,
        categoryId: cat("Groceries"),
        occurredOn: d,
        payee: R.pick(["Puregold", "SM Supermarket", "Palengke"]),
      });
    if (R.chance(0.55))
      await tx({
        type: "expense",
        amount: pesos(R.int(90, 380)),
        accountId: R.chance(0.6) ? gcash.id : cash.id,
        categoryId: cat("Dining out"),
        occurredOn: d,
        payee: R.pick(["Jollibee", "Karinderya", "Coffee shop", "Mang Inasal"]),
      });
    if (weekday(d) >= 1 && weekday(d) <= 5 && R.chance(0.7))
      await tx({
        type: "expense",
        amount: pesos(R.int(60, 240)),
        accountId: gcash.id,
        categoryId: cat("Transport"),
        occurredOn: d,
        payee: R.pick(["Grab", "Jeep and MRT", "Angkas"]),
      });
  }
  await api("POST", w("/money/budgets"), { categoryId: cat("Dining out"), monthlyLimit: pesos(5000), alertAt80: true });
  await api("POST", w("/money/budgets"), { categoryId: cat("Groceries"), monthlyLimit: pesos(12000), alertAt80: true });
  await api("POST", w("/money/budgets"), { categoryId: cat("Transport"), monthlyLimit: pesos(3500) });
  const nextDom = (dom: number) => {
    let d = today;
    while (Number(d.slice(8)) !== dom) d = addDays(d, 1);
    return d;
  };
  await api("POST", w("/money/bills"), {
    name: "Electricity",
    amount: pesos(2400),
    recurrence: "FREQ=MONTHLY;BYMONTHDAY=12",
    nextDue: nextDom(12),
    accountId: gcash.id,
    categoryId: cat("Bills and utilities"),
  });
  await api("POST", w("/money/bills"), {
    name: "Internet",
    amount: pesos(1699),
    recurrence: "FREQ=MONTHLY;BYMONTHDAY=28",
    nextDue: nextDom(28),
    accountId: bank.id,
    categoryId: cat("Bills and utilities"),
  });
  await api("POST", w("/money/bills"), {
    name: "Rent",
    amount: pesos(14000),
    recurrence: "FREQ=MONTHLY;BYMONTHDAY=5",
    nextDue: nextDom(5),
    accountId: bank.id,
    categoryId: cat("Rent and housing"),
  });
  const emergency = await api<{ id: string }>("POST", w("/money/savings"), {
    name: "Emergency fund",
    target: pesos(100000),
  });
  const japan = await api<{ id: string }>("POST", w("/money/savings"), {
    name: "Japan trip",
    target: pesos(80000),
    targetDate: `${Number(today.slice(0, 4)) + 1}-10-01`,
  });
  for (let m = 4; m >= 0; m--) {
    const d = addDays(today, -m * 30);
    await api("POST", w(`/money/savings/${emergency.id}/contributions`), { amount: pesos(8000), madeOn: d });
    if (m < 3) await api("POST", w(`/money/savings/${japan.id}/contributions`), { amount: pesos(5000), madeOn: d });
  }

  // ── Goals ────────────────────────────────────────────────────────────────────────────────────────
  type Goal = { id: string; steps: { id: string; title: string }[] };
  const goal = async (body: Json) => (await api<{ goal: Goal }>("POST", w("/goals"), body)).goal;
  const year = Number(today.slice(0, 4)) + 1;
  const run = await goal({
    title: "Run a 10K",
    why: "Feel strong again and finish a race with Paolo.",
    size: "big",
    dueDate: `${year}-03-29`,
    steps: [
      { title: "Exercise 4 days a week for a month" },
      { title: "Run 5K without stopping" },
      { title: "Sign up for the race", dueDate: `${year}-02-01` },
      { title: "Get down to 64 kg", link: { type: "tracker", id: weight.id, target: 64 } },
    ],
  });
  await api("PATCH", w(`/goals/${run.id}/steps/${run.steps[0]!.id}`), { done: true });
  await goal({
    title: "Build a 3-month emergency fund",
    size: "medium",
    dueDate: `${year}-06-30`,
    steps: [
      { title: "Save ₱100,000", link: { type: "savings", id: emergency.id, target: pesos(100000) } },
      { title: "Move it to a separate account" },
    ],
  });
  const books = await goal({
    title: "Read 4 books before the year ends",
    size: "small",
    startDate: addDays(today, -DAYS),
    dueDate: `${today.slice(0, 4)}-12-31`,
    steps: [
      { title: "Atomic Habits" },
      { title: "The Psychology of Money" },
      { title: "Noli Me Tangere" },
      { title: "One more, my pick" },
    ],
  });
  for (const st of books.steps.slice(0, 3)) await api("PATCH", w(`/goals/${books.id}/steps/${st.id}`), { done: true });

  // ── Calendar ─────────────────────────────────────────────────────────────────────────────────────
  const event = (body: Json) => api("POST", w("/calendar/events"), body);
  await event({ title: "Lola's 80th birthday", startDate: today, allDay: true, location: "Lola's house, Marikina" });
  await event({ title: "Dentist", startDate: addDays(today, 6), allDay: false, startTime: "10:00", endTime: "11:00" });
  await event({
    title: "Badminton with the barkada",
    startDate: addDays(today, 2),
    allDay: false,
    startTime: "19:00",
    endTime: "21:00",
    recurrence: "FREQ=WEEKLY",
  });
  await event({ title: "New Year's Eve at Tita's", startDate: addDays(today, 6), allDay: true });

  // ── Food: the last 5 days, from the reference dataset ─────────────────────────────────────────────
  type Food = { id: string; name: string };
  // Exact dataset names; a food the dataset doesn't have is left out rather than made up.
  const find = async (name: string) =>
    (await api<{ foods: Food[] }>("GET", w(`/food/search?q=${encodeURIComponent(name)}`))).foods.find(
      (f) => f.name === name,
    );
  const RICE = "Rice, white, cooked (kanin)";
  const menu = {
    breakfast: ["Egg, fried", RICE],
    lunch: [RICE, "Chicken thigh, meat only, stewed"],
    dinner: [RICE, "Milkfish, cooked (bangus)"],
    snack: ["Banana, raw (saging)"],
  } as const;
  const grams: Record<string, number> = {
    "Egg, fried": 50,
    [RICE]: 180,
    "Chicken thigh, meat only, stewed": 120,
    "Milkfish, cooked (bangus)": 120,
    "Banana, raw (saging)": 100,
  };
  const foods = new Map<string, Food>();
  for (const q of new Set(Object.values(menu).flat())) {
    const f = await find(q);
    if (f) foods.set(q, f);
    else console.warn(`skipped food "${q}": not in the dataset`);
  }
  for (let i = 4; i >= 0; i--)
    for (const [meal, qs] of Object.entries(menu))
      for (const q of qs) {
        const f = foods.get(q);
        if (f && (i > 0 || meal === "breakfast" || meal === "lunch"))
          await api("POST", w("/food/logs"), { date: addDays(today, -i), meal, foodId: f.id, quantity: grams[q] });
      }

  // ── Reminders ────────────────────────────────────────────────────────────────────────────────────
  await api("POST", w("/reminders"), {
    kind: "tracker",
    targetId: water.id,
    time: "10:00",
    days: [1, 2, 3, 4, 5],
  }).catch((e) => console.warn(`skipped a reminder: ${(e as Error).message}`));

  // ── Shared workspace with Paolo ──────────────────────────────────────────────────────────────────
  const shared = await api<{ id: string }>("POST", "/api/auth/organization/create", {
    name: "Santos Home",
    slug: `santos-home-${mikaId.slice(0, 8)}`,
    keepCurrentActiveOrganization: true,
  });
  await db
    .insert(schema.member)
    .values({ organizationId: shared.id, userId: paoloId, role: "member", createdAt: new Date() });
  const s = (path: string) => `/api/w/${shared.id}${path}`;
  const groceries = await api<{ id: string }>("POST", s("/task-lists"), { name: "Groceries" });
  for (const title of ["Rice (25 kg)", "Cooking oil", "Eggs", "Dish soap"])
    await api("POST", s("/tasks"), { title, listId: groceries.id });
  await api("POST", s("/tasks"), { title: "Fix the kitchen faucet", dueDate: addDays(today, 3), assigneeId: paoloId });
  const houseCash = await api<{ id: string }>("POST", s("/money/accounts"), {
    name: "House fund",
    kind: "cash",
    openingBalance: pesos(6000),
  });
  const sharedCats = await api<Cat[]>("GET", s("/money/categories"));
  const groc = sharedCats.find((c) => c.name === "Groceries")?.id ?? null;
  for (let i = 3; i >= 0; i--)
    await api("POST", s("/money/transactions"), {
      type: "expense",
      amount: pesos(R.int(900, 2200)),
      accountId: houseCash.id,
      categoryId: groc,
      occurredOn: addDays(today, -i * 7),
      payee: "Palengke",
      paidBy: i % 2 ? paoloId : mikaId,
    });
  await api("POST", s("/notes"), {
    title: "House rules and Wi-Fi",
    content: doc("Wi-Fi: SantosHome / ask Paolo", "Trash: Tuesday and Friday mornings"),
  });

  // ── XP for past days (the app gives none for back-filled days) ───────────────────────────────────
  const from = addDays(today, -DAYS);
  const defs = await db
    .select()
    .from(schema.trackerDefinitions)
    .where(eq(schema.trackerDefinitions.workspaceId, personal));
  const entries = await db
    .select()
    .from(schema.trackerEntries)
    .where(
      and(
        eq(schema.trackerEntries.workspaceId, personal),
        gte(schema.trackerEntries.localDate, from),
        lt(schema.trackerEntries.localDate, today),
      ),
    );
  const rows: (typeof schema.xpEvents.$inferInsert)[] = [];
  const xp = (amount: number, sourceType: string, sourceId: string, localDate: string) =>
    rows.push({
      userId: mikaId,
      amount,
      sourceType,
      sourceId,
      localDate,
      createdAt: new Date(`${localDate}T20:00:00+08:00`),
    });
  for (const def of defs) {
    const byDay = new Map<string, typeof entries>();
    for (const e of entries.filter((x) => x.trackerId === def.id))
      byDay.set(e.localDate, [...(byDay.get(e.localDate) ?? []), e]);
    for (const [day, es] of byDay) {
      for (const e of es.slice(0, LOG_XP_PER_TRACKER_PER_DAY)) xp(XP.log, "tracker_entry", e.id, day);
      if (hasDailyGoal(def) && goalMet(def, dayValue(def, es))) xp(XP.dailyGoal, "goal_met", `${def.id}:${day}`, day);
    }
  }
  const diary = await db
    .select({ localDate: schema.diaryEntries.localDate })
    .from(schema.diaryEntries)
    .where(and(eq(schema.diaryEntries.workspaceId, personal), lt(schema.diaryEntries.localDate, today)));
  for (const d of diary) xp(XP.diary, "diary", d.localDate, d.localDate);
  for (let i = 0; i < rows.length; i += 500)
    await db
      .insert(schema.xpEvents)
      .values(rows.slice(i, i + 500))
      .onConflictDoNothing();
  // Tasks finished "on their day" rather than all today.
  for (const t of doneTasks) {
    const when = new Date(`${t.day}T17:00:00+08:00`);
    await db.update(schema.tasks).set({ completedAt: when }).where(eq(schema.tasks.id, t.id));
    await db
      .update(schema.xpEvents)
      .set({ localDate: t.day, createdAt: when })
      .where(and(eq(schema.xpEvents.userId, mikaId), eq(schema.xpEvents.sourceId, t.id)));
  }
  // Trackers, accounts and the like were "made" when the history starts, not today.
  const madeAt = new Date(`${from}T09:00:00+08:00`);
  for (const t of [
    schema.trackerDefinitions,
    schema.moneyAccounts,
    schema.moneySavingsGoals,
    schema.moneyBudgets,
    schema.moneyBills,
    schema.taskLists,
  ])
    await db.update(t).set({ createdAt: madeAt }).where(eq(t.workspaceId, personal));
  // Badges are worked out from the ledger the next time Progress loads.
  await api("GET", "/api/progress/page");
  console.info(
    `seeded Mika's demo data (${DAYS} days of history, ${rows.length} past XP awards) and "Santos Home" with Paolo`,
  );
}

import { test } from "@playwright/test";
import { BASE, launch, SHOTS, verdict } from "./support.mjs";

test("today", async () => {
  const B = BASE;
  const SS = SHOTS;
  const b = await launch();
  const errs = [],
    results = [];
  const ok = (n, c) => results.push(`${c ? "PASS" : "FAIL"} ${n}`);
  const step = async (n, fn) => {
    try {
      await fn();
    } catch (e) {
      ok(`${n}: ${e.message.split("\n").slice(0, 4).join(" / ")}`, false);
    }
  };
  const watch = (p) => {
    p.on(
      "console",
      (m) =>
        m.type() === "error" &&
        !m.location().url.includes("favicon") &&
        errs.push(m.text().split("\n")[0].slice(0, 200)),
    );
    p.on("pageerror", (e) => errs.push(`pageerror ${e.message.slice(0, 200)} @ ${p.url()}`));
    p.on("response", (r) => r.status() >= 400 && !r.url().includes("favicon") && errs.push(`${r.status()} ${r.url()}`));
  };
  const vis = (l) => l.filter({ visible: true });
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila" }).format(new Date());
  const ctx = await b.newContext({ viewport: { width: 1384, height: 900 } });
  const p = await ctx.newPage();
  watch(p);
  await p.goto(`${B}/sign-up`);
  await p.fill("#name", "Mika Santos");
  await p.fill("#email", `today-${Date.now()}@example.com`);
  await p.fill("#password", "correct-horse-1");
  await p.click("button[type=submit]");
  await p.waitForURL("**/today", { timeout: 90000 });
  const api = (path, method = "GET", body) =>
    p.evaluate(
      async ([path, method, body]) => {
        const me = await (await fetch("/api/me")).json();
        const ws = me.workspaces.find((w) => w.kind === "personal").id;
        const r = await fetch(`/api/w/${ws}${path}`, {
          method,
          headers: { "content-type": "application/json" },
          body: body ? JSON.stringify(body) : undefined,
        });
        return { status: r.status, json: await r.json().catch(() => null) };
      },
      [path, method, body],
    );
  await step("new user empty state", async () => {
    await vis(p.getByText("Your day starts here")).waitFor({ timeout: 30000 });
    ok("empty state with actions", (await vis(p.getByRole("link", { name: "Add a tracker" })).count()) === 1);
    await p.screenshot({ path: `${SS}/td-empty.png` });
  });
  await step("seed", async () => {
    const water = await api("/trackers", "POST", {
      name: "Water",
      type: "number",
      unit: "ml",
      aggregation: "sum",
      goalValue: 1000,
      quickAdd: [250],
      color: "water",
    });
    await api(`/trackers/${water.json.id}/entries`, "POST", { value: 750 });
    await api("/trackers", "POST", {
      name: "Sleep",
      type: "duration",
      aggregation: "sum",
      goalValue: 480,
      color: "sleep",
    });
    await api("/trackers", "POST", {
      name: "Stretch",
      type: "yes_no",
      aggregation: "sum",
      goalValue: 1,
      color: "habit",
    });
    await api("/food/settings", "PUT", { calorieGoal: 1800, proteinGoal: null, carbsGoal: null, fatGoal: null });
    await api("/tasks", "POST", { title: "Call the bank", dueDate: today, dueTime: "14:00" });
    await api("/money/bills", "POST", { name: "Internet", amount: 169900, recurrence: "FREQ=MONTHLY", nextDue: today });
    const g = await api("/goals", "POST", {
      title: "Run a 5K",
      why: "Feel fit",
      size: "small",
      dueDate: `${today.slice(0, 4)}-12-31`,
      steps: [{ title: "Run 2K" }, { title: "Run 5K" }],
    });
    ok("seeded", g.status === 201);
  });
  await p.reload();
  await step("cards", async () => {
    await vis(p.getByRole("link", { name: "Water" })).waitFor({ timeout: 30000 });
    const water = vis(p.locator("p", { hasText: "Goal 1,000 ml a day" }));
    ok("water card value", (await water.count()) === 1 && (await water.innerText()).includes("· 75%"));
    ok("food card", (await vis(p.getByText("Goal 1,800 kcal · 0%")).count()) === 1);
    ok("goals card", (await vis(p.getByText("Next: Run 2K")).count()) === 1);
    ok("bills card", (await vis(p.getByText("Internet")).count()) === 1);
    await p.screenshot({ path: `${SS}/td-full.png`, fullPage: true });
  });
  await step("quick add meets goal", async () => {
    await vis(p.getByRole("button", { name: "250 ml" })).click();
    await vis(p.getByText("Goal met", { exact: true })).waitFor({ timeout: 10000 });
    ok("goal met badge", true);
    ok("xp toast", (await p.getByText(/\+25 XP|daily goal met/).count()) >= 1);
  });
  await step("habit, task, mood", async () => {
    await vis(p.getByRole("checkbox", { name: "Stretch" })).click();
    await vis(p.getByRole("checkbox", { name: "Stretch, done today" })).waitFor({ timeout: 10000 });
    ok("habit ticked", true);
    await vis(p.getByRole("checkbox", { name: "Mark done: Call the bank" })).click();
    await vis(p.getByRole("checkbox", { name: "Mark not done: Call the bank" })).waitFor({ timeout: 10000 });
    ok(
      "task ticked stays visible",
      (await vis(p.locator(".line-through", { hasText: "Call the bank" })).count()) === 1,
    );
    await vis(p.getByRole("radio", { name: "Good" })).click();
    await vis(p.getByText("Saved to today's diary.")).waitFor({ timeout: 10000 });
    const diary = await api(`/diary/${today}`);
    ok("mood saved to diary", diary.json.entry?.mood === 4);
  });
  await step("quick log", async () => {
    await vis(p.getByRole("button", { name: "Quick log" }))
      .first()
      .click();
    const dlg = p.getByRole("dialog", { name: "Quick log" });
    await dlg.waitFor();
    ok("quick log lists trackers", (await dlg.getByRole("button", { name: /Water/ }).count()) === 1);
    await p.screenshot({ path: `${SS}/td-quicklog.png` });
    await dlg.getByRole("button", { name: /Sleep/ }).click();
    await vis(p.getByRole("dialog")).first().waitFor();
    ok("tracker log dialog opens", (await vis(p.getByRole("dialog")).filter({ hasText: "Sleep" }).count()) >= 1);
    await p.keyboard.press("Escape");
    await p.getByRole("dialog").waitFor({ state: "detached" });
    await vis(p.getByRole("button", { name: "Quick log" }))
      .first()
      .click();
    await p
      .getByRole("dialog", { name: "Quick log" })
      .getByRole("button", { name: /Expense or income/ })
      .click();
    await vis(p.getByRole("dialog")).first().waitFor();
    ok("expense dialog opens", (await vis(p.getByRole("dialog")).count()) === 1);
    await p.keyboard.press("Escape");
    await p.getByRole("dialog").waitFor({ state: "detached" });
  });
  await step("quick log on another page", async () => {
    await p.goto(`${B}/notes`);
    await vis(p.getByRole("button", { name: "Quick log" }))
      .first()
      .click();
    await p.getByRole("dialog", { name: "Quick log" }).waitFor();
    ok("quick log everywhere", true);
    await p.keyboard.press("Escape");
  });
  await step("dark + phone", async () => {
    await p.emulateMedia({ colorScheme: "dark" });
    await p.goto(`${B}/today`);
    await vis(p.getByRole("link", { name: "Water" })).waitFor({ timeout: 20000 });
    await p.screenshot({ path: `${SS}/td-dark.png`, fullPage: true });
    await p.emulateMedia({ colorScheme: "light" });
    await p.setViewportSize({ width: 390, height: 844 });
    await p.goto(`${B}/today`);
    await vis(p.getByRole("link", { name: "Water" })).waitFor({ timeout: 20000 });
    ok("phone no overflow", (await p.evaluate(() => document.documentElement.scrollWidth - innerWidth)) <= 0);
    await p.screenshot({ path: `${SS}/td-phone.png`, fullPage: true });
    await vis(p.locator("nav").last().getByRole("button"))
      .filter({ hasNotText: /Today|Track|Money|More/ })
      .first()
      .click();
    await p.getByRole("dialog", { name: "Quick log" }).waitFor({ timeout: 5000 });
    ok("tab bar opens quick log", true);
  });
  await b.close();
  verdict(results, errs);
});

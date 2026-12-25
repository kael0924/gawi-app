import { test } from "@playwright/test";
import { BASE, launch, SHOTS, verdict } from "./support.mjs";

test("food-plans", async () => {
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
      ok(`${n}: ${e.message.split("\n")[0]}`, false);
    }
  };
  const watch = (p) => {
    p.on("console", (m) => m.type() === "error" && errs.push(m.text().split("\n")[0].slice(0, 200)));
    p.on("pageerror", (e) => errs.push(`pageerror ${e.message.slice(0, 200)} @ ${p.url()}`));
    p.on("dialog", (d) => {
      errs.push(`native dialog: ${d.message()}`);
      d.dismiss();
    });
  };
  const vis = (l) => l.filter({ visible: true });
  const ctx = await b.newContext({ viewport: { width: 1384, height: 900 } });
  const p = await ctx.newPage();
  watch(p);
  await p.goto(`${B}/sign-up`);
  await p.fill("#name", "Food Two");
  await p.fill("#email", `food2-${Date.now()}@example.com`);
  await p.fill("#password", "correct-horse-1");
  await p.click("button[type=submit]");
  await p.waitForURL("**/today");
  const api = (path, method = "GET", body) =>
    p.evaluate(
      async ([path, method, body]) => {
        const me = await (await fetch("/api/me")).json();
        const ws = me.workspaces.find((w) => w.kind === "personal").id;
        const r = await fetch(`/api/w/${ws}/food${path}`, {
          method,
          headers: { "content-type": "application/json" },
          body: body ? JSON.stringify(body) : undefined,
        });
        return { status: r.status, json: await r.json().catch(() => null) };
      },
      [path, method, body],
    );
  await step("seed 4 past days", async () => {
    const today = await p.evaluate(() => {
      const d = new Date();
      return d.toISOString().slice(0, 10);
    });
    const rice = (await api("/search?q=rice%20white%20cooked")).json.foods[0];
    const egg = (await api("/search?q=egg%20fried")).json.foods[0];
    for (let i = 1; i <= 4; i++) {
      const d = new Date(Date.now() - i * 864e5).toLocaleDateString("en-CA", { timeZone: "Asia/Manila" });
      await api("/logs", "POST", {
        date: d,
        meal: "breakfast",
        foodId: rice.id,
        portionId: rice.portions[0].id,
        quantity: 1 + i * 0.5,
      });
      await api("/logs", "POST", {
        date: d,
        meal: "breakfast",
        foodId: egg.id,
        portionId: egg.portions[0].id,
        quantity: 2,
      });
    }
    await api("/settings", "PUT", { calorieGoal: 700, proteinGoal: null, carbsGoal: null, fatGoal: null });
    ok("seeded", !!today);
  });
  await p.goto(`${B}/food`);
  await step("copy yesterday then save as meal", async () => {
    await vis(p.getByRole("button", { name: "Copy yesterday" })).click();
    await vis(p.getByText("2 items logged")).waitFor({ timeout: 8000 });
    ok("copied in browser", true);
    await vis(p.getByRole("button", { name: "Save Breakfast as a meal" })).click();
    await vis(p.getByLabel("Name")).fill("Silog breakfast");
    await vis(p.getByRole("button", { name: "Save meal" })).click();
    await p.getByText(/Saved “Silog breakfast”/).waitFor({ timeout: 5000 });
    ok("meal saved", true);
  });
  await step("log saved meal from Add food", async () => {
    await vis(p.getByRole("button", { name: "Add food" }))
      .first()
      .click();
    const row = vis(p.getByRole("button", { name: /Silog breakfast/ }));
    await row.waitFor({ timeout: 8000 });
    await p.screenshot({ path: `${SS}/fd2-saved.png` });
    await row.click();
    await vis(p.getByText("4 items logged")).waitFor({ timeout: 8000 });
    ok("4 items after saved meal", true);
  });
  await step("barcode lookup (Open Food Facts)", async () => {
    await vis(p.getByRole("button", { name: "Add food" }))
      .first()
      .click();
    await vis(p.getByRole("button", { name: "Barcode" })).click();
    await vis(p.getByLabel("Barcode number")).fill("12ab");
    await vis(p.getByRole("button", { name: "Look up" })).click();
    ok("digits only", await vis(p.getByText(/A barcode is 8 to 14 digits/)).isVisible());
    await vis(p.getByLabel("Barcode number")).fill("3017620422003");
    await vis(p.getByRole("button", { name: "Look up" })).click();
    await vis(p.getByRole("link", { name: "Open Food Facts" }))
      .first()
      .waitFor({ timeout: 15000 });
    ok("attribution link in dialog", true);
    await p.screenshot({ path: `${SS}/fd2-barcode.png` });
    await vis(p.getByRole("button", { name: "Back to results" })).click();
    await p.keyboard.press("Escape");
  });
  await step("week view", async () => {
    await vis(p.getByRole("link", { name: "Week" })).click();
    await p.waitForURL("**/food/week");
    await vis(p.getByText("Calories per day")).waitFor({ timeout: 8000 });
    ok("chart card", true);
    ok("average shown", await vis(p.getByText("average kcal a day")).isVisible());
    await vis(p.getByRole("button", { name: /Log .* again/ }).first()).click();
    await p
      .getByText(/Added|XP/)
      .first()
      .waitFor({ timeout: 5000 });
    ok("log again", true);
    await p.waitForTimeout(1200);
    await p.screenshot({ path: `${SS}/fd2-week.png`, fullPage: true });
    await vis(p.getByRole("button", { name: "Previous week" })).click();
    await vis(p.getByText("Your week appears after 3 logged days")).waitFor({ timeout: 8000 });
    ok("older week empty state", true);
  });
  await step("phone week", async () => {
    const ph = await b.newContext({
      viewport: { width: 390, height: 844 },
      storageState: await ctx.storageState(),
      isMobile: true,
      hasTouch: true,
    });
    const q = await ph.newPage();
    watch(q);
    await q.goto(`${B}/food/week`);
    await vis(q.getByText("Calories per day")).waitFor({ timeout: 8000 });
    const sw = await q.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    ok(`no sideways scroll week (${sw})`, sw <= 0);
    await q.waitForTimeout(1200);
    await q.screenshot({ path: `${SS}/fd2-phone-week.png` });
    await q.goto(`${B}/food`);
    await vis(q.getByText("Meals", { exact: true })).waitFor({ timeout: 8000 });
    const sw2 = await q.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    ok(`no sideways scroll day (${sw2})`, sw2 <= 0);
    await q.screenshot({ path: `${SS}/fd2-phone-day.png`, fullPage: true });
    await ph.close();
  });
  await step("shared workspace shows Personal only", async () => {
    const org = await p.evaluate(
      async () =>
        await (
          await fetch("/api/auth/organization/create", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ name: "Home", slug: `home-${Date.now()}` }),
          })
        ).json(),
    );
    await p.evaluate((id) => localStorage.setItem("gawi.workspace", id), org.id);
    await p.goto(`${B}/food`);
    await vis(p.getByText("Meals and calories")).first().waitFor({ timeout: 8000 });
    ok("personal-only screen in shared workspace", !(await vis(p.getByRole("button", { name: "Add food" })).count()));
    await p.screenshot({ path: `${SS}/fd2-shared.png` });
    await p.evaluate(() => localStorage.removeItem("gawi.workspace"));
  });
  await b.close();
  verdict(results, errs);
});

import { execFileSync } from "node:child_process";
import { test } from "@playwright/test";
import { BASE, DATABASE_URL, launch, SHOTS, verdict } from "./support.mjs";

test("review", async () => {
  const B = BASE;
  const SS = SHOTS;
  const psql = (sql) => execFileSync("psql", [DATABASE_URL, "-v", "ON_ERROR_STOP=1", "-qAtc", sql]).toString().trim();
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
    p.on("console", (m) => m.type() === "error" && errs.push(m.text().split("\n")[0].slice(0, 200)));
    p.on("pageerror", (e) => errs.push(`pageerror ${e.message.slice(0, 200)} @ ${p.url()}`));
    p.on("response", (r) => r.status() >= 400 && !r.url().includes("favicon") && errs.push(`${r.status()} ${r.url()}`));
  };
  const vis = (l) => l.filter({ visible: true });
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila" }).format(new Date());
  const Y = Number(today.slice(0, 4));
  const ctx = await b.newContext({ viewport: { width: 1384, height: 900 } });
  const p = await ctx.newPage();
  watch(p);
  await p.goto(`${B}/sign-up`);
  await p.fill("#name", "Mika Santos");
  await p.fill("#email", `review-${Date.now()}@example.com`);
  await p.fill("#password", "correct-horse-1");
  await p.click("button[type=submit]");
  await p.waitForURL("**/today", { timeout: 90000 });
  const me = await p.evaluate(async () => (await fetch("/api/me")).json());
  const uid = me.user.id;
  const ws = me.workspaces.find((w) => w.kind === "personal").id;
  if (!/^[0-9a-f-]{36}$/.test(uid) || !/^[0-9a-f-]{36}$/.test(ws)) throw new Error("bad ids");

  await step("not enough data", async () => {
    await p.goto(`${B}/review`);
    await vis(p.getByText("Not enough data yet")).waitFor({ timeout: 30000 });
    ok("sparse state", (await p.getByRole("img", { name: "0 of 14 days logged" }).count()) === 1);
    await p.screenshot({ path: `${SS}/rv-sparse.png` });
  });

  await step("seed", async () => {
    const py = Y - 1;
    psql(`
      insert into xp_events (user_id, amount, source_type, source_id, local_date)
        select '${uid}', 10, 'seed', 's' || g, date '${py}-01-01' + g from generate_series(0, 40) g;
      with t as (insert into tracker_definitions (workspace_id, created_by, name, type, unit, aggregation, goal_value, direction, color)
        values ('${ws}', '${uid}', 'Weight', 'number', 'kg', 'latest', 80, 'decrease', 'water') returning id)
      insert into tracker_entries (workspace_id, created_by, tracker_id, value, occurred_at, local_date)
        select '${ws}', '${uid}', t.id, v.val, (v.d || ' 08:00+08')::timestamptz, v.d::date from t,
        (values (98, '${py}-01-05'), (93, '${py}-06-05'), (88, '${py}-12-05')) v(val, d);
      with t as (insert into tracker_definitions (workspace_id, created_by, name, type, aggregation, goal_value, category)
        values ('${ws}', '${uid}', 'Coding', 'rating', 'latest', 10, 'skill') returning id)
      insert into tracker_entries (workspace_id, created_by, tracker_id, value, occurred_at, local_date)
        select '${ws}', '${uid}', t.id, v.val, (v.d || ' 08:00+08')::timestamptz, v.d::date from t,
        (values (3, '${py}-01-10'), (6, '${py}-12-10')) v(val, d);
      with a as (insert into money_accounts (workspace_id, created_by, name, kind) values ('${ws}', '${uid}', 'Wallet', 'cash') returning id)
      insert into money_transactions (workspace_id, created_by, type, amount, account_id, occurred_on)
        select '${ws}', '${uid}', v.t, v.amt, a.id, v.d::date from a,
        (values ('income', 5000000, '${py}-01-15'), ('expense', 4500000, '${py}-01-20'), ('income', 5000000, '${py}-12-15'), ('expense', 3000000, '${py}-12-20')) v(t, amt, d);
      insert into diary_entries (workspace_id, created_by, local_date, mood) values ('${ws}', '${uid}', '${py}-03-01', 4), ('${ws}', '${uid}', '${py}-03-02', 5);
    `);
    ok("seeded", true);
  });

  await step("finished year", async () => {
    await p.goto(`${B}/review?year=${Y - 1}`);
    await vis(p.getByRole("heading", { name: `Your ${Y - 1} in Gawi` })).waitFor({ timeout: 30000 });
    ok("finished framing", (await vis(p.getByText("This year is finished.", { exact: false })).count()) === 1);
    const hl = p.getByRole("list", { name: "Biggest changes" });
    ok("weight headline", (await hl.getByText("98 kg").count()) === 1 && (await hl.getByText("88 kg").count()) >= 1);
    ok("savings headline", (await hl.getByText("Savings rate").count()) === 1);
    ok("skill headline", (await hl.getByText("Coding").count()) === 1);
    ok("streak headline", (await hl.getByText("41 days").count()) === 1);
    ok("money block", (await vis(p.getByText("25% of income saved")).count()) === 1);
    ok(
      "mood block",
      (await vis(p.getByText("Most common: Good")).count()) === 1 ||
        (await vis(p.getByText("Most common: Great")).count()) === 1,
    );
    await p.screenshot({ path: `${SS}/rv-year.png`, fullPage: true });
  });

  await step("month + nav", async () => {
    await vis(p.getByRole("radio", { name: "Month" })).click();
    await p.waitForURL(/month=/);
    await vis(p.getByRole("button", { name: "Previous month" })).waitFor();
    ok("month view", await vis(p.getByRole("button", { name: "Next month" })).isDisabled());
    await p.goto(`${B}/review?month=${Y - 1}-12`);
    await vis(p.getByText(`December ${Y - 1}`, { exact: true })).waitFor({ timeout: 20000 });
    await vis(p.getByText("This month is finished.", { exact: false })).waitFor({ timeout: 20000 });
    ok("past month finished", true);
  });

  await step("compare", async () => {
    await p.goto(`${B}/review/compare?p=custom&a=${Y - 1}-01-01..${Y - 1}-01-31&b=${Y - 1}-12-01..${Y - 1}-12-31`);
    await vis(p.getByRole("columnheader", { name: "Change" })).waitFor({ timeout: 30000 });
    const row = vis(p.getByRole("row", { name: /Spending/ }));
    ok("spending good", (await row.getByText("Good").count()) === 1);
    ok(
      "savings rate row",
      (await vis(p.getByRole("row", { name: /Savings rate/ }))
        .getByText("+30 pts")
        .count()) === 1,
    );
    ok(
      "no data row",
      (await vis(p.getByRole("row", { name: /Average mood/ }))
        .getByText("No data")
        .count()) >= 1,
    );
    await p.screenshot({ path: `${SS}/rv-compare.png`, fullPage: true });
    await vis(p.getByRole("radio", { name: "This year vs last" })).click();
    await p.waitForURL(/p=year/);
    await vis(p.getByRole("columnheader", { name: "Change" })).waitFor();
    ok("preset switch", true);
  });

  await step("dark + phone", async () => {
    await p.emulateMedia({ colorScheme: "dark" });
    await p.goto(`${B}/review?year=${Y - 1}`);
    await vis(p.getByRole("heading", { name: `Your ${Y - 1} in Gawi` })).waitFor({ timeout: 20000 });
    await p.screenshot({ path: `${SS}/rv-dark.png`, fullPage: true });
    await p.emulateMedia({ colorScheme: "light" });
    await p.setViewportSize({ width: 390, height: 844 });
    await p.reload();
    await vis(p.getByRole("heading", { name: `Your ${Y - 1} in Gawi` })).waitFor({ timeout: 20000 });
    ok("phone no overflow", (await p.evaluate(() => document.documentElement.scrollWidth - innerWidth)) <= 0);
    await p.screenshot({ path: `${SS}/rv-phone.png`, fullPage: true });
    await p.goto(`${B}/review/compare?p=custom&a=${Y - 1}-01-01..${Y - 1}-01-31&b=${Y - 1}-12-01..${Y - 1}-12-31`);
    await p.locator("ul li", { hasText: "Lower is better" }).first().waitFor({ timeout: 20000 });
    ok("compare phone cards", (await p.evaluate(() => document.documentElement.scrollWidth - innerWidth)) <= 0);
    await p.screenshot({ path: `${SS}/rv-compare-phone.png`, fullPage: true });
  });
  await b.close();
  verdict(results, errs);
});

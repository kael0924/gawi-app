import { test } from "@playwright/test";
import { BASE, launch, SHOTS, verdict } from "./support.mjs";

test("money-plans", async () => {
  const B = BASE;
  const SHOT = SHOTS;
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
  await p.fill("#name", "Plans Smoke");
  await p.fill("#email", `plans-${Date.now()}@example.com`);
  await p.fill("#password", "correct-horse-1");
  await p.click("button[type=submit]");
  await p.waitForURL("**/today");
  const ws = await p.evaluate(
    async () => (await (await fetch("/api/me")).json()).workspaces.find((w) => w.kind === "personal").id,
  );
  await p.evaluate(async (ws) => {
    await fetch(`/api/w/${ws}/money/accounts`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: "GCash", kind: "ewallet", institutionId: "gcash", openingBalance: 5000000 }),
    });
  }, ws);
  const dialog = () => vis(p.getByRole("dialog"));
  const acctBal = async () =>
    p.evaluate(async (ws) => (await (await fetch(`/api/w/${ws}/money/accounts`)).json())[0].balance, ws);

  await p.goto(`${B}/money/bills`);
  await step("empty sections", async () => {
    await vis(p.getByText("No bills yet", { exact: false })).waitFor({ timeout: 10000 });
    ok("bills empty", true);
    ok(
      "tab active",
      (await vis(p.getByRole("link", { name: "Bills and loans" })).getAttribute("aria-current")) === "page",
    );
  });
  await step("add and pay bill", async () => {
    await vis(p.getByRole("button", { name: "Add bill" }))
      .first()
      .click();
    await vis(p.locator("#bill-name")).fill("Meralco");
    await vis(p.locator("#bill-amount")).fill("2,500");
    ok("monthly default", /Monthly on the/.test(await vis(p.locator("#bill-repeat")).innerText()));
    await dialog().getByRole("button", { name: "Save" }).click();
    await vis(p.getByText("Meralco")).first().waitFor();
    await vis(p.getByText(/due today/))
      .first()
      .waitFor({ timeout: 6000 });
    ok("due today", true);
    await vis(p.getByRole("button", { name: "Mark paid" })).click();
    await vis(p.locator("#pay-amount")).fill("2,384.50");
    await dialog().getByRole("button", { name: "Mark paid" }).click();
    await p.getByText("+5 XP").first().waitFor({ timeout: 6000 });
    await vis(p.getByText(/Last paid ₱2,384.50/)).waitFor({ timeout: 6000 });
    ok("paid and moved on", !(await vis(p.getByText(/due today/)).count()));
    ok("balance", (await acctBal()) === 5000000 - 238450);
  });
  await step("add loan with preview", async () => {
    await vis(p.getByRole("button", { name: "Add", exact: true }).nth(1)).click();
    await vis(p.locator("#loan-name")).fill("Pag-IBIG salary loan");
    await vis(p.locator("#loan-principal")).fill("100,000");
    await vis(p.locator("#loan-rate")).fill("12");
    await vis(p.locator("#loan-months")).fill("12");
    ok("preview", await vis(p.getByText("₱8,884.88")).isVisible());
    await dialog().getByRole("button", { name: "Add loan" }).click();
    await vis(p.getByText(/Payment 1 of 12/)).waitFor({ timeout: 6000 });
    await vis(p.getByRole("button", { name: "Record payment" }))
      .first()
      .click();
    await dialog().getByRole("button", { name: "Record payment" }).click();
    await vis(p.getByText(/Payment 2 of 12/)).waitFor({ timeout: 6000 });
    ok("loan paid once", true);
  });
  await step("loan schedule page", async () => {
    await vis(p.getByRole("link", { name: /Pag-IBIG salary loan/ }))
      .first()
      .click();
    await p.waitForURL("**/money/loans/**");
    await vis(p.getByText("1 of 12 payments made")).waitFor({ timeout: 8000 });
    ok("schedule rows", (await vis(p.locator("tbody tr")).count()) === 12);
    ok("next marked", await vis(p.locator("tbody tr").nth(1).getByText("Next")).isVisible());
    await p.screenshot({ path: `${SHOT}/mo-loan.png`, fullPage: true });
    await vis(p.getByRole("link", { name: "Bills and loans" }))
      .first()
      .click();
    await p.waitForURL("**/money/bills");
  });
  await step("debt with part payment", async () => {
    await vis(p.getByRole("button", { name: "Add", exact: true }).nth(2)).click();
    await vis(p.locator("#debt-person")).fill("Paolo");
    await vis(p.locator("#debt-amount")).fill("2,000");
    await vis(p.locator("#debt-note")).fill("Concert tickets");
    await vis(p.locator("#debt-account")).click();
    await vis(p.getByRole("option", { name: "GCash" })).click();
    await dialog().getByRole("button", { name: "Add", exact: true }).click();
    await vis(p.getByText("Paolo owes you")).waitFor({ timeout: 6000 });
    await vis(p.getByRole("button", { name: "Record payment received" }))
      .first()
      .click();
    await vis(p.locator("#dpay-amount")).fill("750");
    await dialog().getByRole("button", { name: "Record payment" }).click();
    await vis(p.getByText("₱750.00 of ₱2,000.00 received")).waitFor({ timeout: 6000 });
    ok("part payment", true);
  });
  await p.screenshot({ path: `${SHOT}/mo-bills.png`, fullPage: true });
  await step("debts not spending", async () => {
    await p.goto(`${B}/money`);
    await vis(p.getByText("Net worth")).waitFor();
    await p.waitForTimeout(800);
    const spent = await vis(p.getByText(/^Spent in/))
      .locator("xpath=../..")
      .innerText();
    ok(`spent is bill + loan only`, spent.includes("₱11,269.38"));
    ok("upcoming card", await vis(p.getByText("Upcoming", { exact: true })).isVisible());
  });
  await step("savings goal", async () => {
    await vis(p.getByRole("link", { name: "Savings", exact: true }))
      .first()
      .click();
    await p.waitForURL("**/money/savings");
    await vis(p.getByRole("button", { name: "New goal" }))
      .first()
      .click();
    await vis(p.locator("#goal-name")).fill("Laptop");
    await vis(p.locator("#goal-target")).fill("60,000");
    await dialog().getByRole("button", { name: "Save" }).click();
    await vis(p.getByText("Laptop")).waitFor();
    await vis(p.getByRole("button", { name: "Add money" })).click();
    await vis(p.locator("#contrib-amount")).fill("15,000");
    await dialog().getByRole("button", { name: "Save" }).click();
    await vis(p.getByText("₱45,000.00 to go")).waitFor({ timeout: 6000 });
    ok("manual goal", true);
    await vis(p.getByRole("button", { name: "New goal" }))
      .first()
      .click();
    await vis(p.locator("#goal-name")).fill("Emergency fund");
    await vis(p.locator("#goal-target")).fill("100,000");
    await vis(p.locator("#goal-account")).click();
    await vis(p.getByRole("option", { name: "GCash" })).click();
    await dialog().getByRole("button", { name: "Save" }).click();
    await vis(p.getByText("Follows GCash")).waitFor();
    ok("linked goal", true);
  });
  await p.screenshot({ path: `${SHOT}/mo-savings.png`, fullPage: true });
  await step("phone", async () => {
    const ph = await b.newContext({ viewport: { width: 390, height: 844 }, storageState: await ctx.storageState() });
    const q = await ph.newPage();
    watch(q);
    for (const [path, name] of [
      ["/money/bills", "mo-phone-bills"],
      ["/money/savings", "mo-phone-savings"],
    ]) {
      await q.goto(`${B}${path}`);
      await q.waitForTimeout(2500);
      const sx = await q.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      ok(`${path} no sideways scroll (${sx})`, sx <= 0);
      await q.screenshot({ path: `${SHOT}/${name}.png`, fullPage: true });
    }
    await q.goto(`${B}/money/bills`);
    await q
      .getByRole("link", { name: /Pag-IBIG salary loan/ })
      .filter({ visible: true })
      .first()
      .click();
    await q.waitForTimeout(2000);
    const sx = await q.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    ok(`loan page no sideways scroll (${sx})`, sx <= 0);
    await q.screenshot({ path: `${SHOT}/mo-phone-loan.png`, fullPage: true });
    await ph.close();
  });
  await b.close();
  verdict(results, errs);
});

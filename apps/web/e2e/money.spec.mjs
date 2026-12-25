import { test } from "@playwright/test";
import { BASE, launch, SHOTS, verdict } from "./support.mjs";

test("money", async () => {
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
  await p.fill("#name", "Money Smoke");
  await p.fill("#email", `money-${Date.now()}@example.com`);
  await p.fill("#password", "correct-horse-1");
  await p.click("button[type=submit]");
  await p.waitForURL("**/today");
  await p.goto(`${B}/money`);
  const pick = async (trigger, option) => {
    await vis(p.locator(trigger)).click();
    await vis(p.getByRole("option", { name: option, exact: true })).click();
  };
  const dialog = () => vis(p.getByRole("dialog"));

  await step("empty state", async () => {
    await vis(p.getByText("No accounts yet")).waitFor({ timeout: 10000 });
    ok("empty", true);
  });
  await step("add GCash", async () => {
    await vis(p.getByRole("button", { name: "Add your first account" })).click();
    await vis(p.locator("#acct-inst")).click();
    await p.keyboard.type("g-cash");
    await vis(p.getByRole("option", { name: /GCash/ }))
      .first()
      .click();
    ok("name filled from institution", (await vis(p.locator("#acct-name")).inputValue()) === "GCash");
    ok("type suggested", /E-wallet/.test(await vis(p.locator("#acct-kind")).innerText()));
    await vis(p.locator("#acct-bal")).fill("5,000");
    await dialog().getByRole("button", { name: "Add account" }).click();
    await vis(p.getByText("Net worth")).waitFor();
    await p.waitForTimeout(500);
    ok("net worth 5,000", await vis(p.getByText("₱5,000.00")).first().isVisible());
  });
  await step("add credit card", async () => {
    await vis(p.getByRole("button", { name: "Add account" }))
      .first()
      .click();
    await vis(p.locator("#acct-inst")).click();
    await p.keyboard.type("bpi");
    await vis(p.getByRole("option", { name: /Bank of the Philippine Islands/ })).click();
    await vis(p.locator("#acct-name")).fill("BPI card");
    await pick("#acct-kind", "Credit card");
    ok("owe label", await vis(p.getByText("What you owe today")).isVisible());
    await vis(p.locator("#acct-bal")).fill("1000");
    await dialog().getByRole("button", { name: "Add account" }).click();
    await vis(p.getByText("BPI card")).first().waitFor();
    await p.waitForTimeout(600);
    const card = await vis(p.getByText("Net worth")).locator("xpath=..").innerText();
    ok(`net worth 4,000 (${card.replace(/\n/g, " ")})`, card.includes("₱4,000.00") && card.includes("₱1,000.00"));
  });
  await step("add expense", async () => {
    await vis(p.getByRole("button", { name: "Add transaction" }))
      .first()
      .click();
    await vis(p.locator("#tx-amount")).fill("1,250.50");
    await pick("#tx-cat", "Groceries");
    await vis(p.locator("#tx-payee")).fill("SM Supermarket");
    await dialog().getByRole("button", { name: "Add", exact: true }).click();
    await p.getByText("+5 XP").first().waitFor({ timeout: 6000 });
    ok("+5 XP", true);
    await p.waitForTimeout(600);
    const spent = await vis(p.getByText(/^Spent in/))
      .locator("xpath=../..")
      .innerText();
    ok("spent 1,250.50", spent.includes("₱1,250.50"));
    ok("category bar", await vis(p.getByText("Groceries")).first().isVisible());
  });
  await step("card payment is a transfer", async () => {
    await vis(p.getByRole("button", { name: "Add transaction" }))
      .first()
      .click();
    await vis(p.getByRole("radio", { name: "Transfer" })).click();
    ok("transfer note", await vis(p.getByText("never counted as spending")).isVisible());
    await vis(p.locator("#tx-amount")).fill("500");
    await pick("#tx-to", "BPI card (you owe)");
    await dialog().getByRole("button", { name: "Add", exact: true }).click();
    await vis(p.getByText("Payment to BPI card")).first().waitFor({ timeout: 6000 });
    await p.waitForTimeout(500);
    const spent = await vis(p.getByText(/^Spent in/))
      .locator("xpath=../..")
      .innerText();
    ok("spending unchanged", spent.includes("₱1,250.50"));
    const card = await vis(p.getByText("Net worth")).locator("xpath=..").innerText();
    ok("owe now 500", card.includes("₱500.00"));
  });
  await p.screenshot({ path: `${SHOT}/mo-overview.png`, fullPage: true });
  await step("transactions page", async () => {
    await vis(p.getByRole("link", { name: "Transactions", exact: true }))
      .first()
      .click();
    await p.waitForURL("**/money/transactions");
    await vis(p.getByText(/transfer not counted/)).waitFor({ timeout: 8000 });
    ok(
      "summary excludes transfer",
      (
        await vis(p.getByText(/^Spent/))
          .first()
          .innerText()
      ).includes("₱1,250.50"),
    );
    await vis(p.getByLabel("Search transactions")).fill("supermarket");
    await p.waitForTimeout(900);
    ok(
      "search finds 1",
      (await vis(p.getByText("1 transaction", { exact: false })).count()) > 0 &&
        !(await vis(p.getByText("Payment to BPI card")).count()),
    );
    await vis(p.getByLabel("Search transactions")).fill("zzzz");
    await vis(p.getByText("Nothing matches")).waitFor({ timeout: 5000 });
    ok("no match state", true);
    await vis(p.getByRole("button", { name: "Clear filters" }))
      .first()
      .click();
    await vis(p.getByText("Payment to BPI card")).waitFor();
    ok("cleared", true);
  });
  await step("type filter in URL", async () => {
    await pick("[aria-label=Type]", "Transfers");
    await p.waitForURL(/type=transfer/);
    await p.waitForTimeout(600);
    ok("only transfers", !(await vis(p.getByText("SM Supermarket")).count()));
    await vis(p.getByRole("button", { name: "Clear filters" }))
      .first()
      .click();
    await p.waitForURL((u) => !u.search.includes("type="));
  });
  await step("delete and undo", async () => {
    await vis(p.getByText("SM Supermarket")).first().click();
    await dialog().getByRole("button", { name: "Delete" }).click();
    await p.getByText("Transaction deleted").waitFor();
    await p.waitForTimeout(500);
    ok("gone", !(await vis(p.getByText("SM Supermarket")).count()));
    await p.getByRole("button", { name: "Undo" }).click();
    await vis(p.getByText("SM Supermarket")).first().waitFor({ timeout: 6000 });
    ok("restored", true);
  });
  await step("budget over limit", async () => {
    await vis(p.getByRole("link", { name: "Budgets", exact: true }))
      .first()
      .click();
    await p.waitForURL("**/money/budgets");
    await vis(p.getByText("No budgets yet")).waitFor();
    await vis(p.getByRole("button", { name: "New budget" }))
      .first()
      .click();
    await pick("#bud-cat", "Groceries");
    await vis(p.locator("#bud-limit")).fill("1,000");
    await dialog().getByRole("button", { name: "Save" }).click();
    await vis(p.getByText("₱250.50 over")).waitFor({ timeout: 6000 });
    ok("over in words", true);
  });
  await p.screenshot({ path: `${SHOT}/mo-budgets.png` });
  await step("phone", async () => {
    const ph = await b.newContext({ viewport: { width: 390, height: 844 }, storageState: await ctx.storageState() });
    const q = await ph.newPage();
    watch(q);
    for (const [path, name] of [
      ["/money", "mo-phone"],
      ["/money/transactions", "mo-phone-tx"],
    ]) {
      await q.goto(`${B}${path}`);
      await q.waitForTimeout(2500);
      const sx = await q.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      ok(`${path} no sideways scroll (${sx})`, sx <= 0);
      await q.screenshot({ path: `${SHOT}/${name}.png`, fullPage: true });
    }
    await q.getByRole("button", { name: "Add transaction" }).filter({ visible: true }).first().click();
    await q.waitForTimeout(700);
    await q.screenshot({ path: `${SHOT}/mo-phone-add.png` });
    await ph.close();
  });
  await step("dark", async () => {
    const dk = await b.newContext({
      viewport: { width: 1384, height: 900 },
      colorScheme: "dark",
      storageState: await ctx.storageState(),
    });
    const q = await dk.newPage();
    watch(q);
    await q.goto(`${B}/money`);
    await q.waitForTimeout(2500);
    await q.screenshot({ path: `${SHOT}/mo-dark.png`, fullPage: true });
    await dk.close();
  });
  await b.close();
  verdict(results, errs);
});

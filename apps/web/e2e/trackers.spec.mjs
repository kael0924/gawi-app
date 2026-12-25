import { test } from "@playwright/test";
import { BASE, launch, SHOTS, verdict } from "./support.mjs";

test("trackers", async () => {
  const B = BASE;
  const b = await launch();
  const errs = [];
  const results = [];
  const ok = (name, cond) => results.push(`${cond ? "PASS" : "FAIL"} ${name}`);
  const ctx = await b.newContext({ viewport: { width: 1384, height: 900 } });
  const p = await ctx.newPage();
  p.on("console", (m) => m.type() === "error" && errs.push(m.text().split("\n")[0].slice(0, 200)));
  p.on("pageerror", (e) => errs.push(`pageerror ${e.message.slice(0, 200)} @ ${p.url()}`));
  const email = `smoke-${Date.now()}@example.com`;
  await p.goto(`${B}/sign-up`);
  await p.fill("#name", "Smoke Test");
  await p.fill("#email", email);
  await p.fill("#password", "correct-horse-1");
  await p.click("button[type=submit]");
  await p.waitForURL("**/today");
  await p.goto(`${B}/trackers`);
  await p.getByText("Nothing tracked yet").waitFor();
  ok("empty state shows", true);
  await p.screenshot({ path: `${SHOTS}/tr-empty.png` });

  // Create Water preset
  await p.getByRole("button", { name: "Add your first tracker" }).click();
  await p.getByRole("dialog").getByRole("button", { name: "Add tracker" }).click();
  await p.getByRole("link", { name: "Water" }).waitFor();
  // Create habit
  await p.getByRole("button", { name: "New tracker" }).click();
  await p.getByRole("dialog").getByRole("radio", { name: "Habit" }).click();
  await p.fill("#tf-name", "No soda");
  await p.getByRole("dialog").getByRole("button", { name: "Add tracker" }).click();
  await p.getByRole("link", { name: "No soda" }).waitFor();
  // Create weight
  await p.getByRole("button", { name: "New tracker" }).click();
  await p.getByRole("dialog").getByRole("radio", { name: "Weight" }).click();
  await p.fill("#tf-goal", "85");
  await p.getByRole("dialog").getByRole("button", { name: "Add tracker" }).click();
  await p.getByRole("link", { name: "Weight" }).waitFor();
  // Skill
  await p.getByRole("button", { name: "New tracker" }).click();
  await p.getByRole("dialog").getByRole("radio", { name: "Skill rating" }).click();
  await p.fill("#tf-name", "Coding");
  await p.getByRole("dialog").getByRole("button", { name: "Add tracker" }).click();
  await p.getByRole("link", { name: "Coding" }).waitFor();
  ok("four trackers created", true);

  // Quick add water x6 to reach 3000 (250,500 buttons)
  for (let i = 0; i < 6; i++) {
    await p.getByRole("button", { name: "+500 ml" }).click();
    await p.waitForTimeout(350);
  }
  await p.getByText("Goal met").first().waitFor({ timeout: 8000 });
  ok("water goal met after 3000 ml", true);
  // Habit
  p.on("response", (r) => r.url().includes("/entries") && console.log("RESP", r.request().method(), r.status()));
  await p.getByLabel("Done today").click();
  await p.waitForTimeout(1500);
  console.log("aria", await p.getByLabel("Done today").getAttribute("aria-checked"));
  await p.screenshot({ path: `${SHOTS}/tr-habit-debug.png` });
  ok("habit checked", await p.getByLabel("Done today").isChecked());
  // HUD
  const hud = await p.locator("header a[href='/progress']").getAttribute("title");
  ok(`HUD shows XP (${hud})`, /Level/.test(hud ?? "") && !/(^|\s)0\/100/.test(hud ?? ""));
  await p.screenshot({ path: `${SHOTS}/tr-list.png`, fullPage: true });

  // Rate skill
  await p.getByRole("button", { name: "Rate" }).click();
  await p.getByRole("dialog").getByRole("radio", { name: "3" }).click();
  await p.fill("#log-n", "Finished the first tutorial");
  await p.getByRole("dialog").getByRole("button", { name: "Save" }).click();
  await p.getByText("Rated 3/10").waitFor();
  ok("skill rated", true);

  // Weight: backfill old entry then today
  await p.getByRole("link", { name: "Weight" }).click();
  await p.waitForURL(/trackers\/.+/);
  await p.getByRole("button", { name: "Log", exact: true }).click();
  await p.fill("#log-v", "110");
  await p.fill("#log-d", "2026-01-05");
  await p.getByRole("dialog").getByRole("button", { name: "Save" }).click();
  await p.waitForTimeout(600);
  await p.getByRole("button", { name: "Log", exact: true }).click();
  await p.fill("#log-v", "90");
  await p.getByRole("dialog").getByRole("button", { name: "Save" }).click();
  await p.getByText("Better, toward your goal").waitFor({ timeout: 8000 });
  ok("then vs now 110 → 90 is better", true);
  await p.getByRole("radio", { name: "Year", exact: true }).click();
  await p.waitForTimeout(500);
  await p.screenshot({ path: `${SHOTS}/tr-detail.png`, fullPage: true });
  // Delete entry
  const before = await p.locator("li button[aria-label='Delete entry']").count();
  await p.locator("li button[aria-label='Delete entry']").first().click();
  await p.waitForTimeout(800);
  ok("entry deleted", (await p.locator("li button[aria-label='Delete entry']").count()) === before - 1);

  // Phone + dark
  const ph = await b.newContext({
    viewport: { width: 390, height: 844 },
    colorScheme: "dark",
    storageState: await ctx.storageState(),
  });
  const pp = await ph.newPage();
  pp.on("console", (m) => m.type() === "error" && errs.push(m.text().split("\n")[0].slice(0, 200)));
  await pp.goto(`${B}/trackers`);
  await pp.getByRole("link", { name: "No soda" }).waitFor();
  await pp.waitForTimeout(600);
  const ow = await pp.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  ok(`phone no sideways overflow (${ow})`, ow <= 0);
  await pp.screenshot({ path: `${SHOTS}/tr-phone-dark.png`, fullPage: true });
  await pp.getByRole("button", { name: "New tracker" }).click();
  await pp.waitForTimeout(600);
  await pp.screenshot({ path: `${SHOTS}/tr-phone-sheet.png` });
  await b.close();
  verdict(results, errs);
});

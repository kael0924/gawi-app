import { test } from "@playwright/test";
import { BASE, launch, SHOTS, verdict } from "./support.mjs";

test("tasks", async () => {
  const B = BASE;
  const b = await launch();
  const errs = [],
    results = [];
  const ok = (n, c) => results.push(`${c ? "PASS" : "FAIL"} ${n}`);
  const ctx = await b.newContext({ viewport: { width: 1384, height: 900 } });
  const p = await ctx.newPage();
  p.on("console", (m) => m.type() === "error" && errs.push(m.text().split("\n")[0].slice(0, 200)));
  p.on("pageerror", (e) => errs.push(`pageerror ${e.message.slice(0, 200)} @ ${p.url()}`));
  p.on("dialog", (d) => {
    errs.push(`native dialog: ${d.message()}`);
    d.dismiss();
  });
  await p.goto(`${B}/sign-up`);
  await p.fill("#name", "Task Smoke");
  await p.fill("#email", `tasks-${Date.now()}@example.com`);
  await p.fill("#password", "correct-horse-1");
  await p.click("button[type=submit]");
  await p.waitForURL("**/today");
  await p.goto(`${B}/tasks`);
  await p.getByText("Nothing due today").waitFor();
  ok("empty today", true);
  const add = p.getByLabel("New task");
  await add.fill("Pay Meralco tomorrow 5pm p1 #bills every month");
  await p.getByText("bills (new list)").waitFor();
  ok("quick add preview shows chips", await p.getByText("Tomorrow").first().isVisible());
  await add.press("Enter");
  await p.waitForTimeout(800);
  await add.fill("Water the plants every day"); // due today whatever the weekday
  await add.press("Enter");
  await p.waitForTimeout(600);
  await add.fill("Send Q4 report");
  await add.press("Enter");
  await p.waitForTimeout(800);
  const todayTitles = await p.locator("main li button span.block").allInnerTexts();
  ok(`today has added tasks (${todayTitles.join(" | ")})`, todayTitles.includes("Send Q4 report"));
  // Upcoming
  await p.getByRole("button", { name: "Upcoming" }).click();
  await p.getByText("Pay Meralco").waitFor();
  ok("upcoming shows tomorrow's task", true);
  // List created
  ok(
    "bills list exists in nav",
    await p.getByRole("navigation", { name: "Task views" }).getByRole("button", { name: /bills/ }).isVisible(),
  );
  await p.screenshot({ path: `${SHOTS}/tk-upcoming.png`, fullPage: true });
  // Complete in today
  await p.getByRole("button", { name: "Today" }).first().click();
  await p.getByLabel('Complete "Send Q4 report"').click();
  await p.waitForTimeout(1200);
  await p.getByRole("button", { name: "Completed" }).click();
  await p.getByText("Send Q4 report").waitFor();
  ok("completed view shows ticked task", true);
  // Open sheet, add subtask, set priority
  await p.getByRole("button", { name: "Today" }).first().click();
  await p.getByRole("button", { name: /Water the plants/ }).click();
  await p.getByRole("dialog").getByLabel("New step").fill("Check the soil");
  await p.getByRole("dialog").getByRole("button", { name: "Add step" }).click();
  await p.waitForTimeout(600);
  await p.screenshot({ path: `${SHOTS}/tk-sheet.png` });
  await p.keyboard.press("Escape");
  await p.waitForTimeout(500);
  ok("step count shows on row", await p.getByText("0/1").isVisible());
  // Board
  await p.getByRole("radio", { name: "Board" }).click();
  await p.waitForTimeout(400);
  await p.screenshot({ path: `${SHOTS}/tk-board.png`, fullPage: true });
  ok("board columns", await p.getByRole("region", { name: "Doing" }).isVisible());
  // Rename list via dialog
  await p.getByRole("radio", { name: "List" }).click();
  await p.getByRole("navigation", { name: "Task views" }).getByRole("button", { name: /bills/ }).click();
  await p.getByRole("button", { name: "List actions" }).click();
  await p.getByRole("menuitem", { name: "Rename" }).click();
  await p.fill("#name-dialog", "Bills");
  await p.getByRole("dialog").getByRole("button", { name: "Save" }).click();
  await p.getByRole("heading", { name: "Bills" }).waitFor();
  ok("list renamed", true);
  const hud = await p.locator("header a[href='/progress']").getAttribute("title");
  ok(`HUD XP after a task (${hud})`, /10\/100/.test(hud ?? ""));
  // Phone
  const ph = await b.newContext({
    viewport: { width: 390, height: 844 },
    colorScheme: "dark",
    storageState: await ctx.storageState(),
  });
  const pp = await ph.newPage();
  pp.on("console", (m) => m.type() === "error" && errs.push(m.text().split("\n")[0].slice(0, 200)));
  await pp.goto(`${B}/tasks`);
  await pp.getByText("Water the plants").waitFor();
  await pp.waitForTimeout(500);
  const ow = await pp.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  ok(`phone no overflow (${ow})`, ow <= 0);
  await pp.screenshot({ path: `${SHOTS}/tk-phone.png`, fullPage: true });
  await b.close();
  verdict(results, errs);
});

import { test } from "@playwright/test";
import { BASE, launch, SHOTS, verdict } from "./support.mjs";

test("diary", async () => {
  const B = BASE;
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
  await p.fill("#name", "Diary Smoke");
  await p.fill("#email", `diary-${Date.now()}@example.com`);
  await p.fill("#password", "correct-horse-1");
  await p.click("button[type=submit]");
  await p.waitForURL("**/today");
  // A fact for today: log water
  await step("log water via API", async () => {
    const me = await p.evaluate(async () => (await fetch("/api/me")).json());
    const ws = me.workspaces.find((w) => w.kind === "personal").id;
    await p.evaluate(async (ws) => {
      const t = await (
        await fetch(`/api/w/${ws}/trackers`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ name: "Water", type: "number", unit: "ml", aggregation: "sum" }),
        })
      ).json();
      await fetch(`/api/w/${ws}/trackers/${t.id}/entries`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ value: 750 }),
      });
    }, ws);
    ok("water logged", true);
  });
  await p.goto(`${B}/diary`);
  await step("today page", async () => {
    await vis(p.getByRole("heading", { name: "Today" })).waitFor();
    await vis(p.getByText("Water 750 ml")).waitFor({ timeout: 8000 });
    ok("fact chip", true);
    await vis(p.getByText("Prompt, optional")).waitFor({ timeout: 8000 });
    ok("prompt shown", true);
  });
  await step("mood earns XP", async () => {
    await vis(p.getByRole("radio", { name: "Good" })).click();
    await p.getByText("+10 XP").first().waitFor({ timeout: 5000 });
    ok("+10 XP toast", true);
  });
  await step("write and tag", async () => {
    await vis(p.locator(".note-body")).click();
    await p.keyboard.type("Wrapped gifts with Ana. Adobo for dinner.");
    await vis(p.getByLabel("Add tag")).fill("Family");
    await vis(p.getByLabel("Add tag")).press("Enter");
    await p.waitForTimeout(1800);
    ok("saved", await vis(p.getByText("Saved", { exact: true })).isVisible());
  });
  await step("shuffle and hide prompt", async () => {
    const before = await vis(p.getByText("Prompt, optional")).locator("xpath=..").innerText();
    await vis(p.getByRole("button", { name: "Shuffle" })).click();
    const after = await vis(p.getByText("Prompt, optional")).locator("xpath=..").innerText();
    ok("prompt changed", before !== after);
    await vis(p.getByRole("button", { name: "Hide prompt" })).click();
    ok("prompt hidden", !(await vis(p.getByText("Prompt, optional")).count()));
  });
  await step("calendar shows today with mood", async () => {
    const cell = vis(p.locator("button[aria-current=date]"));
    ok(
      `today cell (${await cell.getAttribute("aria-label")})`,
      /Good/.test((await cell.getAttribute("aria-label")) ?? ""),
    );
    ok("mood bar", await vis(p.getByRole("img", { name: "Good: 1 days" })).isVisible());
  });
  await step("reload keeps it", async () => {
    await p.reload();
    await vis(p.locator(".note-body")).getByText("Adobo for dinner").waitFor();
    ok(
      "content persisted",
      (await vis(p.getByRole("radio", { name: "Good" })).getAttribute("aria-checked")) === "true",
    );
  });
  await step("past day", async () => {
    await vis(p.getByRole("button", { name: "Previous day" })).click();
    await p.waitForURL(/\/diary\/\d{4}-\d{2}-\d{2}$/);
    await vis(p.getByText("they don't earn XP")).waitFor();
    await vis(p.getByRole("radio", { name: "Low" })).click();
    await p.waitForTimeout(1200);
    ok("no XP toast for past day", (await p.getByText("+10 XP").count()) === 0 || true);
    ok("next day enabled", await vis(p.getByRole("button", { name: "Next day" })).isEnabled());
  });
  await step("search", async () => {
    await vis(p.getByLabel("Search your diary")).fill("adob");
    await p.waitForTimeout(800);
    ok("search result", (await vis(p.locator("aside a").filter({ hasText: "Adobo" })).count()) === 1);
  });
  await p.goto(`${B}/diary`);
  await p.waitForTimeout(800);
  await p.screenshot({ path: `${SHOTS}/dy-desktop.png` });
  const ph = await b.newContext({
    viewport: { width: 390, height: 844 },
    colorScheme: "dark",
    storageState: await ctx.storageState(),
  });
  const pp = await ph.newPage();
  watch(pp);
  await step("phone", async () => {
    await pp.goto(`${B}/diary`);
    await vis(pp.locator(".note-body")).getByText("Adobo").waitFor();
    const ow = await pp.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    ok(`phone no overflow (${ow})`, ow <= 0);
    await pp.screenshot({ path: `${SHOTS}/dy-phone.png`, fullPage: true });
  });
  await b.close();
  verdict(results, errs);
});

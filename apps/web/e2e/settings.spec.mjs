import { test } from "@playwright/test";
import { BASE, launch, noVaultYet, SHOTS, signUp, verdict } from "./support.mjs";

test("settings", async () => {
  const B = BASE;
  const SS = SHOTS;
  const b = await launch();
  const errs = [],
    results = [];
  const ok = (n, c) => results.push(`${c ? "PASS" : "FAIL"} ${n}`);
  let p;
  const step = async (n, fn) => {
    try {
      await fn();
    } catch (e) {
      ok(`${n}: ${e.message.split("\n").slice(0, 4).join(" / ")}`, false);
      await p?.screenshot({ path: `${SS}/FAIL-settings-${n.replace(/\W+/g, "-")}.png` }).catch(() => {});
    }
  };
  const watch = (p) => {
    p.on(
      "console",
      (m) =>
        m.type() === "error" &&
        !m.location().url.includes("favicon") &&
        !noVaultYet(m) &&
        errs.push(m.text().split("\n")[0].slice(0, 200)),
    );
    p.on("pageerror", (e) => errs.push(`pageerror ${e.message.slice(0, 200)} @ ${p.url()}`));
    p.on(
      "response",
      (r) =>
        r.status() >= 400 &&
        !r.url().includes("favicon") &&
        !noVaultYet(r.url(), r.status()) &&
        errs.push(`${r.status()} ${r.url()}`),
    );
  };
  const vis = (l) => l.filter({ visible: true });
  const ctx = await b.newContext({ viewport: { width: 1384, height: 900 }, colorScheme: "light" });
  p = await ctx.newPage();
  watch(p);
  await signUp(p, { name: "Mika Santos", email: `set-${Date.now()}@example.com`, password: "correct-horse-1" });

  await step("menu + profile on /settings", async () => {
    await p.goto(`${B}/settings`);
    await vis(p.getByRole("heading", { name: "Profile" })).waitFor({ timeout: 30000 });
    const menu = await vis(p.getByRole("navigation", { name: "Settings" }).getByRole("link")).allInnerTexts();
    const pages = [
      "Profile",
      "Appearance",
      "Game & celebrations",
      "Notifications",
      "Quick log",
      "Workspaces",
      "Security",
      "Data & account",
    ];
    ok(
      `desktop menu (${menu.length})`,
      menu.length === pages.length && pages.every((n) => menu.some((m) => m.includes(n))),
    );
    await p
      .locator("nav[aria-label=Settings] a[aria-current=page]", { hasText: "Profile" })
      .waitFor({ timeout: 10000 });
    ok("profile active", true);
    await p.fill("#pf-name", "Mika S. Santos");
    await vis(p.getByRole("combobox")).first().click();
    await p.keyboard.type("Tokyo");
    await vis(p.getByRole("option", { name: /Asia\/Tokyo|Asia Tokyo/ })).click();
    ok("picker shows offset", (await vis(p.getByRole("combobox")).first().innerText()).includes("UTC+9"));
    await p.screenshot({ path: `${SS}/set-profile.png` });
    await vis(p.getByRole("button", { name: "Save changes" })).click();
    await vis(p.getByText("Profile saved")).waitFor({ timeout: 10000 });
    const me = await p.evaluate(async () => (await (await fetch("/api/me")).json()).user);
    ok(`saved (${me.name}, ${me.timezone})`, me.name === "Mika S. Santos" && me.timezone === "Asia/Tokyo");
    ok("sidebar name updated", (await vis(p.getByText("Mika S. Santos")).count()) >= 1);
  });
  await step("appearance follows the account", async () => {
    await p.goto(`${B}/settings/appearance`);
    await vis(p.getByRole("radio", { name: "Dark" })).click();
    await p.waitForTimeout(800);
    ok("dark applied", await p.evaluate(() => document.documentElement.classList.contains("dark")));
    // Another device: fresh browser storage, same account.
    const other = await b.newContext({
      viewport: { width: 1200, height: 800 },
      storageState: { cookies: (await ctx.storageState()).cookies, origins: [] },
    });
    const q = await other.newPage();
    watch(q);
    await q.goto(`${B}/today`);
    await q.waitForFunction(() => document.documentElement.classList.contains("dark"), null, { timeout: 20000 });
    ok("other device turns dark", true);
    await p.screenshot({ path: `${SS}/set-appearance-dark.png` });
    await other.close();
  });
  await step("game: XP off hides it everywhere", async () => {
    await p.goto(`${B}/settings/game`);
    await vis(p.getByRole("link", { name: /Lv 1/ })).waitFor({ timeout: 10000 });
    ok("XP chip shown first", true);
    await vis(p.getByRole("switch", { name: "Show XP and levels" })).click();
    await vis(p.getByText("XP is off. Gawi hides XP")).waitFor({ timeout: 10000 });
    ok("celebrations disabled", await vis(p.getByRole("switch", { name: "Celebrations" })).isDisabled());
    ok("chip gone", (await vis(p.getByRole("link", { name: /Lv 1/ })).count()) === 0);
    ok("Progress nav gone", (await vis(p.getByRole("link", { name: "Progress", exact: true })).count()) === 0);
    await p.screenshot({ path: `${SS}/set-game-off.png` });
    await p.goto(`${B}/progress`);
    await vis(p.getByText("XP is off")).waitFor({ timeout: 20000 });
    ok("progress page explains", true);
    await p.goto(`${B}/tasks`);
    await vis(p.getByRole("button", { name: "Completed" }).or(p.getByRole("link", { name: "Completed" })))
      .first()
      .click();
    await p.waitForTimeout(800);
    ok("no XP copy on tasks", (await vis(p.getByText(/XP/)).count()) === 0);
    await p.goto(`${B}/settings/game`);
    // The switch is only meaningful once the account has loaded and shows XP as off.
    await vis(p.getByText("XP is off. Gawi hides XP")).waitFor({ timeout: 10000 });
    await vis(p.getByRole("switch", { name: "Show XP and levels" })).click();
    await vis(p.getByRole("link", { name: /Lv 1/ })).waitFor({ timeout: 10000 });
    ok("XP back on", true);
  });
  await step("notifications + workspaces in layout", async () => {
    await p.goto(`${B}/settings/notifications`);
    await vis(p.getByRole("heading", { name: "Notifications" })).waitFor({ timeout: 20000 });
    await p
      .locator("nav[aria-label=Settings] a[aria-current=page]", { hasText: "Notifications" })
      .waitFor({ timeout: 10000 });
    ok("notifications in layout", true);
    await p.goto(`${B}/settings/workspaces`);
    await vis(p.getByRole("heading", { name: "What each role can do" })).waitFor({ timeout: 20000 });
    await vis(p.getByText("Private. Health, food and diary")).waitFor({ timeout: 10000 });
    ok("personal listed", true);
    await p.screenshot({ path: `${SS}/set-workspaces.png`, fullPage: true });
  });
  await step("phone list", async () => {
    const ph = await b.newContext({ viewport: { width: 390, height: 844 }, storageState: await ctx.storageState() });
    const q = await ph.newPage();
    watch(q);
    await q.goto(`${B}/settings`);
    await vis(q.getByRole("heading", { name: "Settings" })).waitFor({ timeout: 20000 });
    ok("phone shows list, not menu", (await vis(q.getByRole("navigation", { name: "Settings" })).count()) === 0);
    await vis(q.getByText("Mika S. Santos · Asia/Tokyo")).waitFor({ timeout: 10000 });
    ok("summary line", true);
    await q.screenshot({ path: `${SS}/set-phone-list.png` });
    await vis(q.getByRole("link", { name: /Game & celebrations/ })).click();
    await vis(q.getByRole("link", { name: "Settings" }).filter({ hasText: "Settings" }))
      .first()
      .waitFor({ timeout: 10000 });
    await q.screenshot({ path: `${SS}/set-phone-game.png` });
    await vis(q.getByRole("main").getByRole("link", { name: "Settings" })).click();
    await q.waitForURL("**/settings", { timeout: 10000 });
    ok("back to list", true);
    ok("no sideways overflow", !(await q.evaluate(() => document.documentElement.scrollWidth > innerWidth)));
  });
  await b.close();
  verdict(results, errs);
});

import { test } from "@playwright/test";
import { BASE, launch, SHOTS, verdict } from "./support.mjs";

test("status", async () => {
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
      ok(`${n}: ${e.message.split("\n").slice(0, 3).join(" / ")}`, false);
    }
  };
  const vis = (l) => l.filter({ visible: true });
  for (const scheme of ["light", "dark"]) {
    const ctx = await b.newContext({ viewport: { width: 1384, height: 900 }, colorScheme: scheme });
    const p = await ctx.newPage();
    p.on(
      "console",
      (m) => m.type() === "error" && !/404|Failed to load resource/.test(m.text()) && errs.push(m.text().slice(0, 200)),
    );
    p.on("pageerror", (e) => errs.push(`pageerror ${e.message.slice(0, 200)} @ ${p.url()}`));
    await p.goto(`${B}/sign-up`);
    await p.fill("#name", "Status Tester");
    await p.fill("#email", `status-${scheme}-${Date.now()}@example.com`);
    await p.fill("#password", "correct-horse-1");
    await p.click("button[type=submit]");
    await p.waitForURL("**/today", { timeout: 90000 });
    await step(`${scheme} 404`, async () => {
      const r = await p.goto(`${B}/no-such-page`);
      await vis(p.getByText("This page isn't here")).waitFor({ timeout: 20000 });
      ok(
        `${scheme} 404 status ${r.status()} + art`,
        r.status() === 404 && (await p.getByRole("img", { name: "Page not found" }).count()) === 1,
      );
      await p.screenshot({ path: `${SS}/st-404-${scheme}.png` });
    });
    await step(`${scheme} empty`, async () => {
      await p.goto(`${B}/goals`);
      await vis(p.getByText("Start your year with one goal")).waitFor({ timeout: 20000 });
      ok(`${scheme} goals empty art`, (await p.getByRole("img", { name: "Nothing here yet" }).count()) >= 1);
      await p.screenshot({ path: `${SS}/st-empty-${scheme}.png` });
      await p.goto(`${B}/notes`);
      await p.getByRole("img", { name: "Nothing here yet" }).first().waitFor({ timeout: 20000 });
      ok(`${scheme} notes empty art`, true);
    });
    await step(`${scheme} goal missing`, async () => {
      await p.goto(`${B}/goals/00000000-0000-4000-8000-000000000000`);
      await vis(p.getByText("This goal isn't here")).waitFor({ timeout: 20000 });
      ok(`${scheme} goal missing art`, (await p.getByRole("img", { name: "Page not found" }).count()) === 1);
    });
    await step(`${scheme} offline`, async () => {
      await p.goto(`${B}/today`);
      await p.waitForLoadState("networkidle");
      await ctx.setOffline(true);
      await vis(p.getByText("You're offline")).waitFor({ timeout: 5000 });
      ok(`${scheme} offline notice`, (await p.getByRole("img", { name: "No internet connection" }).count()) === 1);
      await p.screenshot({ path: `${SS}/st-offline-${scheme}.png` });
      await ctx.setOffline(false);
      await vis(p.getByText("You're offline")).waitFor({ state: "detached", timeout: 5000 });
      ok(`${scheme} offline notice goes away`, true);
    });
    if (scheme === "light")
      await step("phone 404", async () => {
        await p.setViewportSize({ width: 390, height: 844 });
        await p.goto(`${B}/no-such-page`);
        await vis(p.getByText("This page isn't here")).waitFor({ timeout: 20000 });
        ok("phone no overflow", (await p.evaluate(() => document.documentElement.scrollWidth - innerWidth)) <= 0);
        await p.screenshot({ path: `${SS}/st-404-phone.png` });
      });
    await ctx.close();
  }
  await b.close();
  verdict(results, errs);
});

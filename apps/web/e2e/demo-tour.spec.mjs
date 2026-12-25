import { test } from "@playwright/test";
import { BASE, launch, SHOTS, verdict } from "./support.mjs";

// Needs the demo data: run `pnpm db:seed` first.
test("demo-tour", async () => {
  const B = BASE,
    SS = `${SHOTS}/demo`;
  const b = await launch();
  const errs = [],
    results = [];
  const ctx = await b.newContext({ viewport: { width: 1384, height: 900 } });
  const p = await ctx.newPage();
  p.on("console", (m) => m.type() === "error" && !/favicon/.test(m.text()) && errs.push(m.text().slice(0, 200)));
  p.on("pageerror", (e) => errs.push(`pageerror ${e.message.slice(0, 200)} @ ${p.url()}`));
  p.on("response", (r) => r.status() >= 400 && errs.push(`${r.status()} ${r.url()}`));
  await p.goto(`${B}/sign-in`);
  await p.fill("#email", "mika@example.com");
  await p.fill("#password", "gawi-demo-2026");
  await p.click("button[type=submit]");
  await p.waitForURL("**/today", { timeout: 90000 });
  for (const path of [
    "today",
    "progress",
    "trackers",
    "tasks",
    "notes",
    "diary",
    "money",
    "food",
    "goals",
    "calendar",
    "review",
  ]) {
    await p.goto(`${B}/${path}`);
    await p.waitForLoadState("networkidle");
    await p.waitForTimeout(1200);
    await p.screenshot({ path: `${SS}-${path}.png` });
    results.push(`PASS ${path} loads`);
  }
  await b.close();
  verdict(results, errs);
});

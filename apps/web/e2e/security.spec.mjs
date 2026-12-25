import { readFileSync } from "node:fs";
import { test } from "@playwright/test";
import { BASE, launch, SHOTS, verdict } from "./support.mjs";

test("security", async () => {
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
      ok(`${n}: ${e.message.split("\n").slice(0, 4).join(" / ")}`, false);
    }
  };
  const expected = new Set();
  const watch = (p) => {
    p.on(
      "console",
      (m) =>
        m.type() === "error" &&
        !/favicon|status of 4\d\d/.test(m.text()) &&
        errs.push(m.text().split("\n")[0].slice(0, 200)),
    );
    p.on("pageerror", (e) => errs.push(`pageerror ${e.message.slice(0, 200)} @ ${p.url()}`));
    p.on(
      "response",
      (r) =>
        r.status() >= 400 &&
        !expected.has(r.status() + new URL(r.url()).pathname) &&
        !r.url().includes("favicon") &&
        errs.push(`${r.status()} ${r.url()}`),
    );
  };
  const vis = (l) => l.filter({ visible: true });
  const email = `sec-${Date.now()}@example.com`;
  const PW1 = "correct-horse-1",
    PW2 = "battery-staple-2";
  const ctx = await b.newContext({ viewport: { width: 1384, height: 900 }, acceptDownloads: true });
  const p = await ctx.newPage();
  watch(p);
  await p.goto(`${B}/sign-up`);
  await p.fill("#name", "Mika Santos");
  await p.fill("#email", email);
  await p.fill("#password", PW1);
  await p.click("button[type=submit]");
  await p.waitForURL("**/today", { timeout: 90000 });
  // A second device, as a phone.
  const phone = await b.newContext({
    viewport: { width: 390, height: 844 },
    userAgent:
      "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1",
  });
  const q = await phone.newPage();
  watch(q);
  await q.goto(`${B}/sign-in`);
  await q.fill("#email", email);
  await q.fill("#password", PW1);
  await q.click("button[type=submit]");
  await q.waitForURL("**/today", { timeout: 60000 });

  await step("sessions list", async () => {
    await p.goto(`${B}/settings/security`);
    await vis(p.getByText("This device")).waitFor({ timeout: 20000 });
    ok("two sessions", (await vis(p.getByRole("button", { name: "Sign out", exact: true })).count()) === 2);
    ok("phone recognised", (await vis(p.getByText("Safari on iOS")).count()) === 1);
    ok(
      "this device first",
      await vis(p.getByText(/Chrome on macOS/))
        .first()
        .isVisible(),
    );
    await p.screenshot({ path: `${SS}/sec-security.png`, fullPage: true });
  });
  await step("change password", async () => {
    await p.fill("#pw-current", PW1);
    await p.fill("#pw-new", PW2);
    await p.fill("#pw-confirm", "nope-nope-3");
    await vis(p.getByRole("button", { name: "Change password" })).click();
    await vis(p.getByText("The new passwords don't match.")).waitFor({ timeout: 5000 });
    ok("mismatch caught", true);
    expected.add("400/api/auth/change-password");
    await p.fill("#pw-current", "wrong-pass-9");
    await p.fill("#pw-confirm", PW2);
    await vis(p.getByRole("button", { name: "Change password" })).click();
    const al = p.locator("p[role=alert]");
    await al.waitFor({ timeout: 10000 });
    const t = await al.innerText();
    ok(`wrong current shown (${t.slice(0, 40)})`, t.length > 3);
    await p.fill("#pw-current", PW1);
    await vis(p.getByRole("button", { name: "Change password" })).click();
    await vis(p.getByText("Password changed.")).waitFor({ timeout: 10000 });
    await p.waitForTimeout(800);
    ok(
      "other device signed out (list)",
      (await vis(p.getByRole("button", { name: "Sign out", exact: true })).count()) === 1,
    );
    expected.add("401/api/me");
    const r = await q.evaluate(async () => (await fetch("/api/me")).status);
    ok(`phone session gone (${r})`, r === 401);
  });
  await step("export", async () => {
    await p.goto(`${B}/settings/data`);
    const [dl] = await Promise.all([
      p.waitForEvent("download", { timeout: 20000 }),
      vis(p.getByRole("button", { name: "Download" })).click(),
    ]);
    const path = `${SS}/sec-export.json`;
    await dl.saveAs(path);
    const out = JSON.parse(readFileSync(path, "utf8"));
    ok(
      `export file (${dl.suggestedFilename()})`,
      /^gawi-export-\d{4}-\d{2}-\d{2}\.json$/.test(dl.suggestedFilename()) && out.account.email === email,
    );
    ok("no secrets in export", !/password|token|p256dh/i.test(readFileSync(path, "utf8")));
  });
  await step("delete account", async () => {
    await vis(p.getByRole("button", { name: "Delete account" })).click();
    await p.waitForTimeout(400);
    await p.screenshot({ path: `${SS}/sec-delete.png` });
    expected.add("400/api/me/delete");
    await p.fill("#del-pw", "wrong-pass-9");
    await vis(p.getByRole("button", { name: "Delete for good" })).click();
    await vis(p.getByText("That password isn't right.")).waitFor({ timeout: 10000 });
    ok("wrong password refused", true);
    await p.fill("#del-pw", PW2);
    await vis(p.getByRole("button", { name: "Delete for good" })).click();
    await p.waitForURL("**/sign-in**", { timeout: 20000 });
    ok("back at sign-in", true);
    await p.waitForTimeout(800);
    await p.screenshot({ path: `${SS}/sec-after-delete.png` });
    ok(
      "delete dialog gone",
      (await vis(p.getByText("That password isn't right.")).count()) === 0 &&
        (await vis(p.getByRole("dialog")).count()) === 0,
    );
    const cookies = (await ctx.cookies()).filter((c) => c.name.includes("session_token"));
    ok(`session cookie cleared (${cookies.length})`, cookies.length === 0);
    await p.fill("#email", email);
    await p.fill("#password", PW2);
    expected.add("401/api/auth/sign-in/email");
    await p.click("button[type=submit]");
    await vis(p.getByText("Invalid email or password")).waitFor({ timeout: 10000 });
    ok("can't sign in again", p.url().includes("/sign-in"));
  });
  await step("phone layout", async () => {
    const c2 = await b.newContext({ viewport: { width: 390, height: 844 } });
    const r = await c2.newPage();
    watch(r);
    await r.goto(`${B}/sign-up`);
    await r.fill("#name", "Mika Santos");
    await r.fill("#email", `sec2-${Date.now()}@example.com`);
    await r.fill("#password", PW1);
    await r.click("button[type=submit]");
    await r.waitForURL("**/today", { timeout: 90000 });
    for (const s of ["security", "data"]) {
      await r.goto(`${B}/settings/${s}`);
      await r.waitForTimeout(1500);
      ok(`${s} phone no overflow`, !(await r.evaluate(() => document.documentElement.scrollWidth > innerWidth)));
      await r.screenshot({ path: `${SS}/sec-phone-${s}.png`, fullPage: true });
    }
  });
  await b.close();
  verdict(results, errs);
});

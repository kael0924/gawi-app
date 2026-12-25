import { createHmac } from "node:crypto";
import { test } from "@playwright/test";
import { BASE, launch, SHOTS, verdict } from "./support.mjs";

test("twofactor", async () => {
  const B = BASE;
  const SS = SHOTS;
  function totp(secret, at = Date.now()) {
    const A = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
    let bits = "";
    for (const ch of secret.replace(/[\s=]+/g, "").toUpperCase()) bits += A.indexOf(ch).toString(2).padStart(5, "0");
    const key = Buffer.from(bits.match(/.{8}/g).map((b) => Number.parseInt(b, 2)));
    const c = Buffer.alloc(8);
    c.writeBigUInt64BE(BigInt(Math.floor(at / 30000)));
    const h = createHmac("sha1", key).update(c).digest();
    const o = h[h.length - 1] & 0xf;
    return String((h.readUInt32BE(o) & 0x7fffffff) % 1e6).padStart(6, "0");
  }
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
  const allowed = [/401 .*\/api\/auth\/two-factor\/verify-totp/, /400 .*\/api\/auth\/two-factor/];
  const watch = (p) => {
    p.on(
      "console",
      (m) =>
        m.type() === "error" &&
        !/favicon|status of 4\d\d/.test(m.text()) &&
        errs.push(m.text().split("\n")[0].slice(0, 200)),
    );
    p.on("pageerror", (e) => errs.push(`pageerror ${e.message.slice(0, 200)} @ ${p.url()}`));
    p.on("response", (r) => {
      const t = `${r.status()} ${r.url()}`;
      r.status() >= 400 && !allowed.some((a) => a.test(t)) && errs.push(t);
    });
  };
  const vis = (l) => l.filter({ visible: true });
  const email = `tfs-${Date.now()}@example.com`,
    PW = "correct-horse-1";
  const ctx = await b.newContext({ viewport: { width: 1384, height: 900 } });
  await ctx.grantPermissions(["clipboard-read", "clipboard-write"], { origin: B });
  const p = await ctx.newPage();
  watch(p);
  await p.goto(`${B}/sign-up`);
  await p.fill("#name", "Mika Santos");
  await p.fill("#email", email);
  await p.fill("#password", PW);
  await p.click("button[type=submit]");
  await p.waitForURL("**/today", { timeout: 90000 });
  let secret = "",
    codes = [];
  const signOut = async () => {
    await vis(p.getByText(email.slice(0, 12)))
      .first()
      .click();
    await vis(p.getByRole("menuitem", { name: "Sign out" })).click();
    await p.waitForURL("**/sign-in**", { timeout: 20000 });
  };
  const signIn = async () => {
    await p.fill("#email", email);
    await p.fill("#password", PW);
    await p.click("button[type=submit]");
    await p.waitForURL("**/two-factor**", { timeout: 20000 });
  };

  const other = await b.newContext({ viewport: { width: 1200, height: 800 } });
  const o = await other.newPage();
  await o.goto(`${B}/sign-in`);
  await o.fill("#email", email);
  await o.fill("#password", PW);
  await o.click("button[type=submit]");
  await o.waitForURL("**/today", { timeout: 60000 });
  allowed.push(/401 .*\/api\/me$/);
  await step("turn on", async () => {
    await p.goto(`${B}/settings/security`);
    await vis(p.getByRole("button", { name: "Turn on" })).click();
    await p.fill("#tf-pw", PW);
    await vis(p.getByRole("button", { name: "Continue" })).click();
    await vis(p.getByRole("img", { name: "QR code for your authenticator app" })).waitFor({ timeout: 10000 });
    secret = (await vis(p.locator("code")).first().innerText()).replace(/\s+/g, "");
    ok(`key shown (${secret.length} chars)`, secret.length >= 16);
    await p.waitForTimeout(400);
    await p.screenshot({ path: `${SS}/tf-scan-light.png` });
    await p.fill("#tf-code", "000000");
    await vis(p.getByRole("button", { name: "Turn on" }).last()).click();
    await vis(p.locator("p[role=alert]")).waitFor({ timeout: 10000 });
    ok("wrong code refused", true);
    await p.fill("#tf-code", totp(secret));
    await vis(p.getByRole("button", { name: "Turn on" }).last()).click();
    await vis(p.getByText("Two-step sign-in is on")).waitFor({ timeout: 10000 });
    codes = await vis(p.locator("ul.font-mono li")).allInnerTexts();
    ok(`backup codes shown (${codes.length})`, codes.length >= 8);
    await p.screenshot({ path: `${SS}/tf-codes.png` });
    await vis(p.getByRole("button", { name: "I've saved them" })).click();
    await vis(p.getByRole("button", { name: "Make new codes" })).waitFor({ timeout: 10000 });
    const me = await p.evaluate(async () => (await (await fetch("/api/me")).json()).user.twoFactorEnabled);
    ok("account says on", me === true);
    const st = await o.evaluate(async () => (await fetch("/api/me")).status);
    ok(`other device signed out (${st})`, st === 401);
  });
  await step("sign in with app code", async () => {
    await signOut();
    await signIn();
    await p.screenshot({ path: `${SS}/tf-verify.png` });
    await p.fill("#code", "000000");
    await p.click("button[type=submit]");
    await vis(p.locator("p[role=alert]")).waitFor({ timeout: 10000 });
    ok("wrong sign-in code shown", true);
    await p.fill("#code", totp(secret));
    await p.click("button[type=submit]");
    await p.waitForURL("**/today", { timeout: 20000 });
    ok("signed in with code", true);
  });
  await step("sign in with backup code, keeps next", async () => {
    await signOut();
    await p.goto(`${B}/notes`);
    await p.waitForURL("**/sign-in?next=%2Fnotes", { timeout: 20000 });
    await signIn();
    ok("next carried", p.url().includes("next=%2Fnotes"));
    await vis(p.getByRole("button", { name: "Use a backup code" })).click();
    await p.fill("#code", codes[0]);
    await p.click("button[type=submit]");
    await p.waitForURL("**/notes", { timeout: 20000 });
    ok("signed in with backup code to /notes", true);
  });
  await step("new codes + turn off", async () => {
    await p.goto(`${B}/settings/security`);
    await vis(p.getByRole("button", { name: "Make new codes" })).click();
    await p.fill("#pa-pw", PW);
    await vis(p.getByRole("button", { name: "Make new codes" }).last()).click();
    await vis(p.getByText("Your new backup codes")).waitFor({ timeout: 10000 });
    const fresh = await vis(p.locator("ul.font-mono li")).allInnerTexts();
    ok("new set differs", fresh.length >= 8 && fresh[0] !== codes[0]);
    await vis(p.getByRole("button", { name: "I've saved them" })).click();
    await vis(p.getByRole("button", { name: "Turn off" })).click();
    await p.fill("#pa-pw", "wrong-pass-9");
    await vis(p.getByRole("button", { name: "Turn off" }).last()).click();
    await vis(p.locator("p[role=alert]")).waitFor({ timeout: 10000 });
    ok("turn off needs right password", true);
    await p.fill("#pa-pw", PW);
    await vis(p.getByRole("button", { name: "Turn off" }).last()).click();
    await vis(p.getByRole("button", { name: "Turn on" })).waitFor({ timeout: 10000 });
    await signOut();
    await p.fill("#email", email);
    await p.fill("#password", PW);
    await p.click("button[type=submit]");
    await p.waitForURL("**/today", { timeout: 20000 });
    ok("password-only sign-in again", true);
  });
  await step("dark + phone scan step", async () => {
    const ph = await b.newContext({
      viewport: { width: 390, height: 844 },
      colorScheme: "dark",
      storageState: await ctx.storageState(),
    });
    const q = await ph.newPage();
    watch(q);
    await q.goto(`${B}/settings/security`);
    await vis(q.getByRole("button", { name: "Turn on" })).click();
    await q.fill("#tf-pw", PW);
    await vis(q.getByRole("button", { name: "Continue" })).click();
    await vis(q.getByRole("img", { name: "QR code for your authenticator app" })).waitFor({ timeout: 10000 });
    await q.waitForTimeout(500);
    await q.screenshot({ path: `${SS}/tf-scan-phone-dark.png` });
    ok("phone no overflow", !(await q.evaluate(() => document.documentElement.scrollWidth > innerWidth)));
  });
  await b.close();
  verdict(results, errs);
});

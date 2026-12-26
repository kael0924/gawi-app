import { test } from "@playwright/test";
import { BASE, launch, mailLink, SHOTS, verdict } from "./support.mjs";

test("workspaces", async () => {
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
  const allowed = [/403 .*list-user-invitations/, /403 .*get-invitation/, /400 .*get-invitation/];
  const watch = (p, who) => {
    p.on(
      "console",
      (m) =>
        m.type() === "error" &&
        !/favicon|status of 4\d\d/.test(m.text()) &&
        errs.push(`${who}: ${m.text().split("\n")[0].slice(0, 200)}`),
    );
    p.on("pageerror", (e) => errs.push(`${who} pageerror ${e.message.slice(0, 200)} @ ${p.url()}`));
    p.on("response", (r) => {
      const t = `${r.status()} ${r.url()}`;
      r.status() >= 400 && !allowed.some((a) => a.test(t)) && errs.push(`${who}: ${t}`);
    });
  };
  const vis = (l) => l.filter({ visible: true });
  const PW = "correct-horse-1";
  async function person(name, email, opts = {}) {
    const ctx = await b.newContext({ viewport: { width: 1384, height: 900 }, ...opts });
    await ctx.grantPermissions(["clipboard-read", "clipboard-write"], { origin: B });
    const p = await ctx.newPage();
    watch(p, name);
    await p.goto(`${B}/sign-up`);
    await p.fill("#name", name);
    await p.fill("#email", email);
    await p.fill("#password", PW);
    await p.click("button[type=submit]");
    await p.waitForURL("**/today", { timeout: 90000 });
    return { ctx, p };
  }

  const t = Date.now();
  const aEmail = `ws-a-${t}@example.com`,
    bEmail = `ws-b-${t}@example.com`,
    cEmail = `ws-c-${t}@example.com`;
  const A = await person("Mika Santos", aEmail);
  const Bp = await person("Paolo Santos", bEmail);
  let link = "",
    wsId = "";

  await step("create from switcher", async () => {
    const p = A.p;
    await vis(p.getByRole("button", { name: /Personal/ }))
      .first()
      .click();
    await vis(p.getByRole("menuitem", { name: "New shared workspace" })).click();
    await p.fill("#ws-name", "Santos Home");
    await vis(p.getByRole("button", { name: "Create workspace" })).click();
    await p.waitForURL("**/settings/workspaces/*", { timeout: 20000 });
    wsId = p.url().split("/").pop();
    await vis(p.getByRole("heading", { name: "Santos Home" })).waitFor({ timeout: 10000 });
    ok("switched to new workspace", (await vis(p.getByText("Shared workspace", { exact: true })).count()) >= 1);
  });
  await step("invite", async () => {
    const p = A.p;
    // Invites go out by email, so the inviter verifies their own address first.
    await vis(p.getByText("verify your own email first")).waitFor({ timeout: 10000 });
    ok("unverified owner asked to verify before inviting", (await p.locator("#inv-email").count()) === 0);
    await vis(p.getByRole("button", { name: "Send verification link" })).click();
    await p.waitForTimeout(800);
    await p.goto(await mailLink(aEmail));
    await p.waitForURL(`**/settings/workspaces/${wsId}`, { timeout: 20000 });
    await p.fill("#inv-email", bEmail);
    await vis(p.getByRole("button", { name: "Invite", exact: true })).click();
    await vis(p.getByText("Invitation emailed to")).waitFor({ timeout: 10000 });
    link = (await vis(p.locator("code")).first().innerText()).trim();
    ok(`invite link (${link.replace(B, "")})`, link.startsWith(`${B}/invite/`));
    ok("emailed link matches", (await mailLink(bEmail)) === link);
    await vis(p.getByText("Waiting to join")).waitFor({ timeout: 10000 });
    await p.screenshot({ path: `${SS}/ws-manage.png`, fullPage: true });
  });
  await step("wrong person", async () => {
    const C = await person("Bea Cruz", cEmail);
    await C.p.goto(link);
    await vis(C.p.getByText("This invitation is for someone else")).waitFor({ timeout: 20000 });
    ok("other account refused", true);
    await C.ctx.close();
  });
  await step("verify + join", async () => {
    const p = Bp.p;
    await p.goto(link);
    await vis(p.getByText("Verify your email to see it")).waitFor({ timeout: 20000 });
    ok("workspace hidden until verified", (await vis(p.getByText("Santos Home")).count()) === 0);
    await p.screenshot({ path: `${SS}/ws-invite-unverified.png` });
    await vis(p.getByRole("button", { name: "Send verification link" })).click();
    const v = await mailLink(bEmail, "Confirm your email");
    ok("verification mail", v.includes("/api/auth/verify-email?token="));
    await p.goto(v);
    await p.waitForURL(`**/invite/**`, { timeout: 20000 });
    await vis(p.getByRole("button", { name: "Join Santos Home" })).waitFor({ timeout: 20000 });
    ok("verified", !(await vis(p.getByRole("button", { name: "Join Santos Home" })).isDisabled()));
    await vis(p.getByRole("button", { name: "Join Santos Home" })).click();
    await p.waitForURL("**/today", { timeout: 20000 });
    await vis(p.getByRole("button", { name: /Santos Home/ }))
      .first()
      .waitFor({ timeout: 10000 });
    ok("joined and switched", true);
  });
  await step("owner manages member", async () => {
    const p = A.p;
    await p.reload();
    await vis(p.getByText("Paolo Santos")).waitFor({ timeout: 20000 });
    ok("waiting list cleared", (await vis(p.getByText("Waiting to join")).count()) === 0);
    await vis(p.getByRole("combobox", { name: "Role for Paolo Santos" })).click();
    await vis(p.getByRole("option", { name: "Viewer" })).click();
    await vis(p.getByText("Paolo Santos is now viewer")).waitFor({ timeout: 10000 });
    const r = await Bp.p.evaluate(
      async (id) => (await (await fetch("/api/me")).json()).workspaces.find((w) => w.id === id)?.role,
      wsId,
    );
    ok(`member sees new role (${r})`, r === "viewer");
  });
  await step("member leaves", async () => {
    const p = Bp.p;
    await p.goto(`${B}/settings/workspaces/${wsId}`);
    ok("viewer sees no emails", (await vis(p.getByText(aEmail)).count()) === 0);
    ok("viewer can't invite", (await vis(p.getByText("Invite someone")).count()) === 0);
    await vis(p.getByRole("button", { name: "Leave", exact: true })).click();
    await vis(p.getByRole("button", { name: "Leave", exact: true }).last()).click();
    await p.waitForURL("**/settings/workspaces", { timeout: 20000 });
    await p.waitForTimeout(800);
    ok("gone from list", (await vis(p.getByText("Santos Home", { exact: true })).count()) === 0);
  });
  await step("owner deletes", async () => {
    const p = A.p;
    await p.reload();
    ok("only owner can't leave", await vis(p.getByRole("button", { name: "Leave", exact: true })).isDisabled());
    await vis(p.getByRole("button", { name: "Delete", exact: true })).click();
    const del = vis(p.getByRole("button", { name: "Delete workspace" }));
    ok("needs the name typed", await del.isDisabled());
    await p.fill("#confirm-name", "Santos Home");
    await del.click();
    await p.waitForURL("**/settings/workspaces", { timeout: 20000 });
    await vis(p.getByText("Santos Home was deleted")).waitFor({ timeout: 10000 });
    ok("deleted; back to Personal", (await vis(p.getByRole("button", { name: /Personal/ })).count()) >= 1);
  });
  await step("phone", async () => {
    const ph = await b.newContext({
      viewport: { width: 390, height: 844 },
      colorScheme: "dark",
      storageState: await A.ctx.storageState(),
    });
    const q = await ph.newPage();
    watch(q, "phone");
    await q.goto(`${B}/settings/workspaces`);
    await vis(q.getByRole("button", { name: "New shared workspace" })).waitFor({ timeout: 20000 });
    await vis(q.getByRole("button", { name: "New shared workspace" })).click();
    await q.fill("#ws-name", "Barkada");
    await vis(q.getByRole("button", { name: "Create workspace" })).click();
    await q.waitForURL("**/settings/workspaces/*", { timeout: 20000 });
    await q.waitForTimeout(800);
    ok("phone no overflow", !(await q.evaluate(() => document.documentElement.scrollWidth > innerWidth)));
    await q.screenshot({ path: `${SS}/ws-manage-phone-dark.png`, fullPage: true });
  });
  await b.close();
  verdict(results, errs);
});

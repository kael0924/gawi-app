import { test } from "@playwright/test";
import { BASE, launch, SHOTS, verdict } from "./support.mjs";

test("reminders", async () => {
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
  const watch = (p) => {
    p.on(
      "console",
      (m) =>
        m.type() === "error" &&
        !m.location().url.includes("favicon") &&
        errs.push(m.text().split("\n")[0].slice(0, 200)),
    );
    p.on("pageerror", (e) => errs.push(`pageerror ${e.message.slice(0, 200)} @ ${p.url()}`));
    p.on("response", (r) => r.status() >= 400 && !r.url().includes("favicon") && errs.push(`${r.status()} ${r.url()}`));
  };
  const vis = (l) => l.filter({ visible: true });
  const fmt = (o) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila", ...o });
  const now = new Date();
  const today = fmt({}).format(now);
  const soon = new Date(now.getTime() + 2 * 60_000);
  const dueTime = fmt({ hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(soon);
  const ctx = await b.newContext({ viewport: { width: 1384, height: 900 } });
  const p = await ctx.newPage();
  watch(p);
  await p.goto(`${B}/sign-up`);
  await p.fill("#name", "Mika Santos");
  await p.fill("#email", `rem-${Date.now()}@example.com`);
  await p.fill("#password", "correct-horse-1");
  await p.click("button[type=submit]");
  await p.waitForURL("**/today", { timeout: 90000 });
  const api = (path, method = "GET", body, raw = false) =>
    p.evaluate(
      async ([path, method, body, raw]) => {
        const me = await (await fetch("/api/me")).json();
        const ws = me.workspaces.find((w) => w.kind === "personal").id;
        const r = await fetch(raw ? path : `/api/w/${ws}${path}`, {
          method,
          headers: { "content-type": "application/json" },
          body: body ? JSON.stringify(body) : undefined,
        });
        return { status: r.status, json: await r.json().catch(() => null) };
      },
      [path, method, body, raw],
    );

  let task, water;
  await step("seed", async () => {
    task = (await api("/tasks", "POST", { title: "Call the bank", dueDate: today, dueTime })).json;
    water = (
      await api("/trackers", "POST", {
        name: "Water",
        type: "number",
        unit: "ml",
        aggregation: "sum",
        goalValue: 2000,
        color: "water",
      })
    ).json;
    ok(`seeded (due ${today} ${dueTime})`, !!task?.id && !!water?.id);
  });
  await step("task deep link + reminder", async () => {
    await p.goto(`${B}/tasks?task=${task.id}`);
    await vis(p.getByRole("combobox", { name: "Add reminder" })).waitFor({ timeout: 30000 });
    ok(
      "sheet opened from link",
      await p.locator("input").evaluateAll((els) => els.some((e) => e.value === "Call the bank")),
    );
    await p.waitForURL((u) => !u.search.includes("task="), { timeout: 5000 });
    ok("url tidied", true);
    await vis(p.getByRole("combobox", { name: "Add reminder" })).click();
    const opts = await vis(p.getByRole("option")).allInnerTexts();
    ok(
      `timed task offers minute options (${opts.length})`,
      opts.includes("30 minutes before") && opts.includes("At the due time"),
    );
    await vis(p.getByRole("option", { name: "At the due time" })).click();
    await vis(p.getByRole("button", { name: "Remove reminder: At the due time" })).waitFor({ timeout: 10000 });
    ok("reminder chip", true);
    await p.screenshot({ path: `${SS}/rem-task.png` });
    await p.keyboard.press("Escape");
  });
  await step("tracker reminder", async () => {
    await p.goto(`${B}/trackers/${water.id}`);
    await vis(p.getByRole("heading", { name: "Reminders" })).waitFor({ timeout: 30000 });
    await p.fill("#rem-time", "08:00");
    for (const d of ["Mon", "Wed", "Fri"])
      await vis(p.getByRole("radio", { name: d }).or(p.getByRole("button", { name: d })))
        .first()
        .click();
    await vis(p.getByRole("button", { name: "Add reminder" })).click();
    const chip = "Remove reminder: 8:00 AM on Mon, Wed, Fri, unless already hit your goal";
    await vis(p.getByRole("button", { name: chip })).waitFor({ timeout: 10000 });
    ok("tracker chip", true);
    await vis(p.getByRole("heading", { name: "Reminders" })).scrollIntoViewIfNeeded();
    await p.screenshot({ path: `${SS}/rem-tracker.png` });
  });
  await step("settings + test", async () => {
    await p.goto(`${B}/settings/notifications`);
    await vis(p.getByRole("heading", { name: "Notifications" })).waitFor({ timeout: 30000 });
    // innerText on purpose: only visible text counts.
    // biome-ignore lint/performance/useDomNodeTextContent: visible text only
    await p.waitForFunction(() => !document.body.innerText.includes("Checking this browser"), null, { timeout: 10000 });
    const hint = await vis(p.getByText(/this browser|Push isn't set up/))
      .first()
      .innerText();
    ok(`push hint: "${hint}"`, !hint.includes("Push isn't set up"));
    await vis(p.getByRole("button", { name: "Send a test" })).click();
    await vis(p.getByText(/Test added to the bell|Test sent/)).waitFor({ timeout: 10000 });
    ok("test toast", true);
    await vis(p.getByRole("button", { name: /Reminders, 1 unread/ })).waitFor({ timeout: 10000 });
    ok("bell shows unread", true);
    await vis(p.getByRole("switch", { name: "Bills due" })).click();
    await p.waitForTimeout(800);
    await p.reload();
    await vis(p.getByRole("switch", { name: "Bills due" })).waitFor({ timeout: 30000 });
    ok(
      "bills off persisted",
      (await vis(p.getByRole("switch", { name: "Bills due" })).getAttribute("aria-checked")) === "false",
    );
    await vis(p.getByRole("switch", { name: "Bills due" })).click();
    await p.screenshot({ path: `${SS}/rem-settings.png`, fullPage: true });
  });
  await step("tick puts the task reminder in the bell", async () => {
    const t0 = Date.now();
    let found = null;
    while (Date.now() - t0 < 240_000 && !found) {
      const c0 = Date.now();
      const r = await api("/api/notifications", "GET", undefined, true);
      if (Date.now() - c0 > 2000) console.log(`slow poll ${Date.now() - c0}ms status ${r.status}`);
      found = r.json?.items?.find((i) => i.title === "Call the bank");
      if (!found) await p.waitForTimeout(10_000);
    }
    ok(`reminder arrived after ${Math.round((Date.now() - t0) / 1000)}s (body "${found?.body}")`, !!found);
    await p.reload();
    await vis(p.getByRole("button", { name: /Reminders, 2 unread/ })).waitFor({ timeout: 30000 });
    await vis(p.getByRole("button", { name: /Reminders, 2 unread/ })).click();
    await vis(p.getByRole("button", { name: /Call the bank/ })).waitFor({ timeout: 10000 });
    await p.waitForTimeout(400);
    await p.screenshot({ path: `${SS}/rem-bell.png` });
    await vis(p.getByRole("button", { name: /Call the bank/ })).click();
    await p.waitForURL("**/tasks**", { timeout: 15000 });
    await vis(
      p
        .getByRole("combobox", { name: "Add reminder" })
        .or(p.getByRole("button", { name: "Remove reminder: At the due time" })),
    )
      .first()
      .waitFor({ timeout: 20000 });
    ok("bell click opens the task", true);
    // The open sheet is modal (header hidden from the a11y tree), so check the count through the API.
    await p.waitForTimeout(1000);
    const after = await api("/api/notifications", "GET", undefined, true);
    ok(
      `read after click (unread ${after.json.unread})`,
      after.json.unread === 1 && after.json.items.find((i) => i.title === "Call the bank").readAt,
    );
  });
  await step("phone + dark", async () => {
    const ph = await b.newContext({
      viewport: { width: 390, height: 844 },
      storageState: await ctx.storageState(),
      colorScheme: "dark",
    });
    const q = await ph.newPage();
    watch(q);
    await q.goto(`${B}/today`);
    await vis(q.getByRole("button", { name: /Reminders/ })).click();
    await vis(q.getByText("Mark all read")).waitFor({ timeout: 20000 });
    await q.waitForTimeout(400);
    await q.screenshot({ path: `${SS}/rem-phone-bell.png` });
    await vis(q.getByText("Mark all read")).click();
    await vis(q.getByRole("button", { name: "Reminders", exact: true })).waitFor({ timeout: 10000 });
    ok("mark all read clears badge", true);
    await q.goto(`${B}/settings/notifications`);
    await vis(q.getByRole("heading", { name: "Notifications" })).waitFor({ timeout: 30000 });
    await q.waitForTimeout(800);
    await q.screenshot({ path: `${SS}/rem-phone-settings.png`, fullPage: true });
    const overflow = await q.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    ok("no sideways overflow on phone", !overflow);
    const sw = await q.request.get(`${B}/sw.js`);
    ok(
      `sw.js served no-cache (${sw.headers()["cache-control"]})`,
      sw.ok() && (sw.headers()["cache-control"] ?? "").includes("no-cache"),
    );
    const mf = await q.request.get(`${B}/manifest.webmanifest`);
    ok("manifest", mf.ok() && (await mf.json()).display === "standalone");
  });
  await step("bill target + sign out", async () => {
    await p.goto(`${B}/money/bills`);
    await p.waitForLoadState("networkidle");
    ok("bill notification target loads", !(await p.getByText(/couldn.t find|404/i).count()));
    await p
      .getByRole("button", { name: /Mika Santos/ })
      .last()
      .click();
    await vis(p.getByRole("menuitem", { name: /Sign out/ })).click();
    await p.waitForURL("**/sign-in", { timeout: 20000 });
    ok("signed out", true);
  });
  await b.close();
  verdict(results, errs);
});

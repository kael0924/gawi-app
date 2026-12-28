import { test } from "@playwright/test";
import { BASE, launch, noVaultYet, SHOTS, signUp, verdict } from "./support.mjs";

test("search", async () => {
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
  const ctx = await b.newContext({ viewport: { width: 1384, height: 900 } });
  const p = await ctx.newPage();
  watch(p);
  const email = `search-${Date.now()}@example.com`;
  await signUp(p, { name: "Mika Santos", email, password: "correct-horse-1" });
  const api = (path, method = "GET", body) =>
    p.evaluate(
      async ([path, method, body]) => {
        const me = await (await fetch("/api/me")).json();
        const ws = me.workspaces.find((w) => w.kind === "personal").id;
        const r = await fetch(`/api/w/${ws}${path}`, {
          method,
          headers: { "content-type": "application/json" },
          body: body ? JSON.stringify(body) : undefined,
        });
        return { status: r.status, json: await r.json().catch(() => null) };
      },
      [path, method, body],
    );
  const dialog = () => p.getByRole("dialog", { name: "Search" });
  let searchCalls = 0;
  p.on("request", (r) => r.url().includes("/search?") && searchCalls++);

  await step("seed", async () => {
    for (const title of ["Call Lola for her birthday", "Pick up Lola's cake", "Buy rice"])
      await api("/tasks", "POST", { title });
    const para = (text) => ({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] });
    await api("/notes", "POST", { title: "Gift ideas", content: para("A photo book for Lola.") });
    const acct = await api("/money/accounts", "POST", { name: "Cash", kind: "cash" });
    await api("/money/transactions", "POST", {
      type: "expense",
      amount: 125000,
      accountId: acct.json.id,
      payee: "Cake for Lola",
    });
    await api("/calendar/events", "POST", { title: "Lola's 80th birthday dinner", startDate: "2027-01-03" });
    await api("/goals", "POST", {
      title: "Visit Lola every month",
      size: "small",
      dueDate: "2027-06-30",
      steps: [{ title: "January visit" }],
    });
    await api("/trackers", "POST", { name: "Calls to Lola", type: "number", unit: "", aggregation: "sum" });
    ok("seeded", true);
  });

  await step("opens with the shortcut, no request until typing", async () => {
    await p.goto(`${BASE}/today`);
    await p
      .getByRole("button", { name: /^Search/ })
      .first()
      .waitFor({ timeout: 30000 });
    await p.waitForTimeout(800);
    await p.keyboard.press("ControlOrMeta+k");
    await dialog().waitFor({ timeout: 5000 });
    ok("shortcut opens search", true);
    ok("page shortcuts shown", (await dialog().getByRole("option", { name: "Notes", exact: true }).count()) === 1);
    ok("no request before typing", searchCalls === 0);
    await p.screenshot({ path: `${SHOTS}/search-idle.png` });
  });

  await step("results grouped and highlighted", async () => {
    await p.keyboard.type("lola");
    await dialog()
      .getByRole("option", { name: /Call Lola for her birthday/ })
      .waitFor({ timeout: 10000 });
    for (const g of ["Tasks", "Calendar", "Goals", "Notes", "Trackers", "Money"])
      ok(`group ${g}`, (await dialog().getByText(g, { exact: true }).count()) > 0);
    ok("event date", (await dialog().getByText("Jan 3").filter({ visible: true }).count()) === 1);
    ok("goal due", (await dialog().getByText("Due Jun 30").filter({ visible: true }).count()) === 1);
    ok(
      "note snippet",
      (await dialog()
        .getByText(/photo book for/)
        .count()) === 1,
    );
    ok("amount", (await dialog().getByText("−₱1,250.00").count()) === 1);
    ok("match highlighted", (await dialog().locator("mark").count()) >= 3);
    ok("debounced (few requests)", searchCalls <= 2);
    ok("unrelated left out", (await dialog().getByText("Buy rice").count()) === 0);
    await p.screenshot({ path: `${SHOTS}/search-results.png` });
  });

  await step("goal and calendar results open their pages", async () => {
    await dialog()
      .getByRole("option", { name: /Visit Lola every month/ })
      .click();
    await p.waitForURL(/\/goals\/[0-9a-f-]{36}/, { timeout: 10000 });
    ok("goal page", true);
    await p.keyboard.press("ControlOrMeta+k");
    await dialog().waitFor({ timeout: 5000 });
    await p.keyboard.type("lola");
    await dialog()
      .getByRole("option", { name: /80th birthday dinner/ })
      .click();
    await p.waitForURL((u) => u.pathname === "/calendar" && u.searchParams.get("date") === "2027-01-03", {
      timeout: 10000,
    });
    await p.getByText("Lola's 80th birthday dinner").first().waitFor({ timeout: 10000 });
    ok("calendar on that day", true);
    await p.keyboard.press("ControlOrMeta+k");
    await dialog().waitFor({ timeout: 5000 });
    await p.keyboard.type("lola");
    await dialog()
      .getByRole("option", { name: /Call Lola for her birthday/ })
      .waitFor({ timeout: 10000 });
  });

  await step("opens a task and remembers it", async () => {
    await dialog()
      .getByRole("option", { name: /Call Lola for her birthday/ })
      .click();
    await p.waitForURL(/\/tasks/);
    const sheet = p.getByRole("dialog", { name: "Task" });
    await sheet.waitFor({ timeout: 10000 });
    ok("task opened", (await sheet.getByRole("textbox").first().inputValue()) === "Call Lola for her birthday");
    await p.keyboard.press("Escape");
    await p.waitForTimeout(400);
    await p
      .getByRole("button", { name: /^Search/ })
      .first()
      .click();
    await dialog().getByText("Recent").waitFor({ timeout: 5000 });
    ok(
      "recent item",
      (await dialog()
        .getByRole("option", { name: /Call Lola for her birthday/ })
        .count()) === 1,
    );
    await p.keyboard.press("Escape");
  });

  await step("nothing found offers to create, and creating works", async () => {
    await p.keyboard.press("ControlOrMeta+k");
    await dialog().waitFor({ timeout: 5000 });
    await p.keyboard.type("karaoke night");
    await dialog().getByText("Nothing matches").waitFor({ timeout: 10000 });
    ok("empty state", true);
    await dialog()
      .getByRole("option", { name: /New note/ })
      .click();
    await p.waitForURL(/\/notes\/[0-9a-f-]{36}/, { timeout: 10000 });
    const notes = await api("/notes");
    ok("note created with the words", JSON.stringify(notes.json).includes("karaoke night"));
  });

  await step("see all opens the list filtered", async () => {
    await api("/tasks", "POST", { title: "Lola card" });
    await api("/tasks", "POST", { title: "Lola flowers" });
    await api("/tasks", "POST", { title: "Lola dinner" });
    await p.goto(`${BASE}/today`);
    await p
      .getByRole("button", { name: /^Search/ })
      .first()
      .waitFor({ timeout: 30000 });
    await p.waitForTimeout(800);
    await p.keyboard.press("ControlOrMeta+k");
    await dialog().waitFor({ timeout: 5000 });
    await p.keyboard.type("lola");
    await p.waitForTimeout(2500);
    await p.screenshot({ path: `${SHOTS}/search-seeall.png` });
    await dialog()
      .getByRole("option", { name: /See all 5 in Tasks/ })
      .click();
    await p.waitForURL((u) => u.pathname === "/tasks");
    await p.getByText("Lola dinner").first().waitFor({ timeout: 10000 });
    ok("filtered list", (await p.getByText("Buy rice").count()) === 0);
    await p.waitForURL((u) => !u.searchParams.has("q"), { timeout: 5000 });
    ok("url tidied", true);
  });

  await step("phone: full screen with cancel", async () => {
    await p.setViewportSize({ width: 390, height: 844 });
    await p.goto(`${BASE}/today`);
    await p.getByRole("button", { name: "Search", exact: true }).waitFor({ timeout: 30000 });
    await p.getByRole("button", { name: "Search", exact: true }).click();
    await dialog().waitFor({ timeout: 5000 });
    // The dialog zooms in from 95%: measure once it has settled, not mid-animation.
    let box = await dialog().boundingBox();
    for (let i = 0; i < 20 && !(box && box.width >= 389 && box.height >= 840); i++) {
      await p.waitForTimeout(100);
      box = await dialog().boundingBox();
    }
    ok("fills the screen", box && box.width >= 389 && box.height >= 840);
    ok("phone no overflow", (await p.evaluate(() => document.documentElement.scrollWidth - innerWidth)) <= 0);
    await p.screenshot({ path: `${SHOTS}/search-phone.png` });
    await dialog().getByRole("button", { name: "Cancel" }).click();
    await dialog().waitFor({ state: "hidden", timeout: 5000 });
    ok("cancel closes", true);
  });

  await step("sign-out forgets recent searches", async () => {
    const recentKeys = () =>
      p.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("gawi.search.recent.")).length);
    ok("recent saved while signed in", (await recentKeys()) === 1);
    await p.setViewportSize({ width: 1384, height: 900 });
    await p.getByText(email.slice(0, 12)).filter({ visible: true }).first().click();
    await p.getByRole("menuitem", { name: "Sign out" }).filter({ visible: true }).click();
    await p.waitForURL("**/sign-in**", { timeout: 20000 });
    ok("recent cleared on sign-out", (await recentKeys()) === 0);
  });

  await b.close();
  verdict(results, errs);
});

import { test } from "@playwright/test";
import { BASE, launch, SHOTS, verdict } from "./support.mjs";

test("progress", async () => {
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
    p.on("console", (m) => m.type() === "error" && errs.push(m.text().split("\n")[0].slice(0, 200)));
    p.on("pageerror", (e) => errs.push(`pageerror ${e.message.slice(0, 200)} @ ${p.url()}`));
    p.on("response", (r) => r.status() >= 400 && !r.url().includes("favicon") && errs.push(`${r.status()} ${r.url()}`));
  };
  const vis = (l) => l.filter({ visible: true });
  const ctx = await b.newContext({ viewport: { width: 1384, height: 900 } });
  const p = await ctx.newPage();
  watch(p);
  await p.goto(`${B}/sign-up`);
  await p.fill("#name", "Mika Santos");
  await p.fill("#email", `prog-${Date.now()}@example.com`);
  await p.fill("#password", "correct-horse-1");
  await p.click("button[type=submit]");
  await p.waitForURL("**/today", { timeout: 90000 });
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
  await step("new user", async () => {
    await p.goto(`${B}/progress`);
    await vis(p.getByText("Your progress starts with your first log.")).waitFor({ timeout: 30000 });
    ok("new user prompt", true);
    ok("all badges locked", (await vis(p.getByRole("button", { name: /locked, 0 of/ })).count()) >= 10);
    await p.screenshot({ path: `${SS}/pg-new.png`, fullPage: true });
  });
  await step("earn xp", async () => {
    const w = await api("/trackers", "POST", {
      name: "Water",
      type: "number",
      unit: "ml",
      aggregation: "sum",
      goalValue: 500,
    });
    await api(`/trackers/${w.json.id}/entries`, "POST", { value: 500 });
    const t = await api("/tasks", "POST", { title: "Call the bank" });
    await api(`/tasks/${t.json.id ?? t.json.task?.id}`, "PATCH", { status: "done" });
    await p.reload();
    await vis(p.getByText(/XP in total/)).waitFor({ timeout: 20000 });
    ok("total xp shown", (await vis(p.getByText("35 XP in total")).count()) === 1);
    ok("first badge earned", (await vis(p.getByRole("button", { name: /^First step, earned/ })).count()) === 1);
    ok("level ring", (await p.getByRole("img", { name: /^Level 1, 35% to level 2/ }).count()) === 1);
    ok("activity grid", (await p.getByRole("img", { name: /Activity in \d{4}: 1 days with XP/ }).count()) === 1);
    ok("history", (await vis(p.getByText("35 XP", { exact: true })).count()) >= 1);
    await p.screenshot({ path: `${SS}/pg-full.png`, fullPage: true });
  });
  await step("dialogs", async () => {
    await vis(p.getByRole("button", { name: "How XP works" })).click();
    const d = p.getByRole("dialog", { name: "How XP works" });
    await d.waitFor();
    ok("xp rules", (await d.getByText("Small +100, Medium +300, Big +750").count()) === 1);
    await p.keyboard.press("Escape");
    await d.waitFor({ state: "detached" });
    await vis(p.getByRole("button", { name: /^Task finisher, locked/ })).click();
    const bd = p.getByRole("dialog", { name: "Task finisher" });
    await bd.waitFor();
    ok("badge detail progress", (await bd.getByText("1 / 100").count()) === 1);
    await p.keyboard.press("Escape");
  });
  await step("year param", async () => {
    const y = new Date().getFullYear() - 1;
    await p.goto(`${B}/progress?year=${y}`);
    await vis(p.getByText(`0 active days in ${y}`)).waitFor({ timeout: 20000 });
    ok("past year view + switch", (await vis(p.getByRole("radio", { name: String(y + 1) })).count()) === 1);
    await vis(p.getByRole("radio", { name: String(y + 1) })).click();
    await vis(p.getByText(`1 active day in ${y + 1}`)).waitFor({ timeout: 10000 });
    ok("switch back", true);
  });
  await step("dark + phone", async () => {
    await p.emulateMedia({ colorScheme: "dark" });
    await p.goto(`${B}/progress`);
    await vis(p.getByText(/XP in total/)).waitFor({ timeout: 20000 });
    await p.screenshot({ path: `${SS}/pg-dark.png`, fullPage: true });
    await p.emulateMedia({ colorScheme: "light" });
    await p.setViewportSize({ width: 390, height: 844 });
    await p.reload();
    await vis(p.getByText(/XP in total/)).waitFor({ timeout: 20000 });
    ok("phone no overflow", (await p.evaluate(() => document.documentElement.scrollWidth - innerWidth)) <= 0);
    await p.screenshot({ path: `${SS}/pg-phone.png`, fullPage: true });
  });
  await b.close();
  verdict(results, errs);
});

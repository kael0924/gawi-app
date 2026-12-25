import { test } from "@playwright/test";
import { BASE, launch, SHOTS, verdict } from "./support.mjs";

test("goals", async () => {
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
    p.on("dialog", (d) => {
      errs.push(`native dialog: ${d.message()}`);
      d.dismiss();
    });
    p.on("response", (r) => r.status() >= 400 && errs.push(`${r.status()} ${r.url()}`));
  };
  const vis = (l) => l.filter({ visible: true });
  const ctx = await b.newContext({ viewport: { width: 1384, height: 900 } });
  const p = await ctx.newPage();
  watch(p);
  await p.goto(`${B}/sign-up`);
  await p.fill("#name", "Goal Tester");
  await p.fill("#email", `goals-${Date.now()}@example.com`);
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
  let weightId;
  await step("seed tracker", async () => {
    const w = await api("/trackers", "POST", {
      name: "Weight",
      type: "number",
      unit: "kg",
      aggregation: "latest",
      direction: "decrease",
    });
    weightId = w.json.id;
    await api(`/trackers/${weightId}/entries`, "POST", { value: 92 });
    ok("tracker seeded", !!weightId);
  });
  await p.goto(`${B}/goals`);
  await step("empty state", async () => {
    await vis(p.getByText("Start your year with one goal")).waitFor({ timeout: 10000 });
    await p.screenshot({ path: `${SS}/gl-empty.png` });
    ok("empty state", true);
  });
  await step("new goal with a linked step", async () => {
    await vis(p.getByRole("button", { name: "New goal" }))
      .first()
      .click();
    await vis(p.getByLabel("Title")).fill("Reach 85 kg");
    await vis(p.getByLabel(/Why/)).fill("Keep up on the stairs.");
    await vis(p.getByLabel("Step 1", { exact: true })).fill("Reach 90 kg");
    await vis(p.getByRole("radiogroup", { name: "Step 1 kind" }).getByRole("radio", { name: "Linked" })).click();
    await vis(p.getByLabel("Follows")).click();
    await p.getByRole("option", { name: "Weight" }).click();
    await vis(p.getByLabel("Ticks at or under")).fill("90");
    ok("big needs steps hint", await vis(p.getByText("needs 5+ steps")).isVisible());
    await p.screenshot({ path: `${SS}/gl-new.png` });
    ok("medium disabled with 2 steps", await vis(p.getByRole("radio", { name: /Medium/ })).isDisabled());
    await vis(p.getByRole("button", { name: "Create goal" })).click();
    await p.waitForURL(/\/goals\/[0-9a-f-]{36}/, { timeout: 10000 });
    await vis(p.getByText("Ticks itself when Weight drops to 90 kg · Now 92 kg")).waitFor({ timeout: 8000 });
    ok("detail with link sentence", true);
  });
  await step("tick manual step, add/edit/move/remove step", async () => {
    await vis(p.getByRole("checkbox", { name: "Tick Finish" })).click();
    await p.getByText("+20 XP").first().waitFor({ timeout: 6000 });
    ok("+20 XP toast", true);
    await vis(p.getByRole("button", { name: "Add step" })).click();
    await vis(p.getByLabel("Step", { exact: true })).fill("Buy a scale");
    await vis(p.getByRole("button", { name: "Add step" }).last()).click();
    await vis(p.getByText("Buy a scale")).first().waitFor({ timeout: 6000 });
    ok("step added", true);
    await vis(p.getByRole("button", { name: "Actions for Buy a scale" })).click();
    await p.getByRole("menuitem", { name: "Move up" }).click();
    await p.waitForTimeout(800);
    const order = await p.locator("main li span.text-sm").allTextContents();
    ok(`moved up (${order.join(" | ")})`, order.indexOf("Buy a scale") < order.indexOf("Finish"));
    await vis(p.getByRole("button", { name: "Actions for Buy a scale" })).click();
    await p.getByRole("menuitem", { name: "Remove step" }).click();
    await p.waitForTimeout(800);
    ok("step removed", !(await vis(p.locator("main li", { hasText: "Buy a scale" })).count()));
  });
  await step("linked step ticks itself and goal finishes", async () => {
    await api(`/trackers/${weightId}/entries`, "POST", { value: 89 });
    await p.reload();
    await vis(p.getByText(/Done .*, by itself/)).waitFor({ timeout: 8000 });
    ok("auto ticked", true);
    ok(
      "goal done",
      (await vis(p.getByText(/· Done$/)).count()) > 0 || (await vis(p.getByText(/Done/).first()).isVisible()),
    );
    ok("bonus waits (2 steps: small bonus)", await vis(p.getByText(/Bonus \+100 arrives/)).isVisible());
    ok("activity ticked itself", await vis(p.getByText(/Reach 90 kg ticked itself · \+20 XP/)).isVisible());
    await p.screenshot({ path: `${SS}/gl-detail.png`, fullPage: true });
  });
  await step("finish by ticking celebrates", async () => {
    await p.goto(`${B}/goals`);
    await vis(p.getByRole("button", { name: "New goal" }))
      .first()
      .click();
    await vis(p.getByLabel("Title")).fill("Run a 5K");
    await vis(p.getByLabel("Step 1", { exact: true })).fill("Sign up");
    await vis(p.getByRole("button", { name: "Remove step 2" })).click();
    await vis(p.getByRole("button", { name: "Create goal" })).click();
    await p.waitForURL(/\/goals\/[0-9a-f-]{36}/);
    await vis(p.getByRole("checkbox", { name: "Tick Sign up" })).click();
    await p.getByText("Run a 5K is done").waitFor({ timeout: 6000 });
    ok("finish toast", true);
    await vis(p.getByRole("checkbox", { name: "Untick Sign up" })).click();
    await p.getByText("Step unticked").waitFor({ timeout: 6000 });
    ok("untick reopens", await vis(p.getByText(/· Active/)).isVisible());
  });
  await step("pause and resume, delete", async () => {
    await vis(p.getByRole("button", { name: "Goal actions" })).click();
    await p.getByRole("menuitem", { name: "Pause" }).click();
    await vis(p.getByText(/Nothing here counts against you/)).waitFor({ timeout: 6000 });
    ok("paused banner", true);
    await p.goto(`${B}/goals`);
    await vis(p.getByText(/Paused and dropped · 1/)).waitFor({ timeout: 8000 });
    await p.screenshot({ path: `${SS}/gl-list.png`, fullPage: true });
    await vis(p.getByRole("button", { name: "Resume" })).click();
    await p.getByText("Goal resumed").waitFor({ timeout: 6000 });
    ok("resumed", true);
    await vis(p.getByRole("link", { name: "Run a 5K" })).click();
    await vis(p.getByRole("button", { name: "Goal actions" })).click();
    await p.getByRole("menuitem", { name: "Delete goal" }).click();
    await vis(p.getByRole("button", { name: "Delete goal" })).click();
    await p.waitForURL("**/goals");
    await vis(p.getByRole("link", { name: "Run a 5K" })).waitFor({ state: "detached", timeout: 8000 });
    ok("deleted", true);
  });
  await step("timeline and year switch", async () => {
    const next = Number(new Date().toISOString().slice(0, 4)) + 1;
    await api("/goals", "POST", {
      title: "Save ₱100,000",
      size: "small",
      dueDate: `${next}-06-30`,
      steps: [{ title: "Open account" }],
    });
    await p.goto(`${B}/goals`);
    await vis(p.getByRole("button", { name: `Show ${next}` })).click();
    await vis(p.getByText(`${next} goals`)).waitFor({ timeout: 8000 });
    ok("year switch", await vis(p.getByText("Save ₱100,000")).isVisible());
    await p.goto(`${B}/goals/timeline`);
    await vis(p.getByRole("link", { name: "Reach 85 kg" })).waitFor({ timeout: 10000 });
    ok("timeline row", true);
    await p.screenshot({ path: `${SS}/gl-timeline.png` });
  });
  await step("dark + phone", async () => {
    await p.emulateMedia({ colorScheme: "dark" });
    await p.evaluate(() => {
      localStorage.setItem("theme", "dark");
      document.documentElement.classList.add("dark");
    });
    await p.goto(`${B}/goals`);
    await p.waitForTimeout(1200);
    await p.screenshot({ path: `${SS}/gl-dark.png` });
    const ph = await b.newContext({
      viewport: { width: 390, height: 844 },
      storageState: await ctx.storageState(),
      isMobile: true,
      hasTouch: true,
    });
    const q = await ph.newPage();
    watch(q);
    for (const path of ["/goals", "/goals/timeline"]) {
      await q.goto(`${B}${path}`);
      await q.waitForTimeout(1500);
      const sw = await q.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      ok(`phone ${path} no sideways scroll (${sw})`, sw <= 0);
      await q.screenshot({ path: `${SS}/gl-phone${path.replace(/\//g, "-")}.png`, fullPage: true });
    }
    await q
      .getByRole("link", { name: "Reach 85 kg" })
      .click()
      .catch(() => q.goto(`${B}/goals`));
    await q.goto(`${B}/goals`);
    await q.getByRole("link", { name: "Reach 85 kg" }).first().click();
    await q.waitForURL(/\/goals\/[0-9a-f-]{36}/);
    await q.waitForTimeout(1200);
    const sw = await q.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    ok(`phone detail no sideways scroll (${sw})`, sw <= 0);
    await q.screenshot({ path: `${SS}/gl-phone-detail.png`, fullPage: true });
    await q.goto(`${B}/goals`);
    await q.getByRole("button", { name: "New goal" }).first().click();
    await q.waitForTimeout(800);
    await q.screenshot({ path: `${SS}/gl-phone-new.png` });
    await ph.close();
  });
  await b.close();
  verdict(results, errs);
});

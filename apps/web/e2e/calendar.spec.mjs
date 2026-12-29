import { test } from "@playwright/test";
import { BASE, launch, pickTime, SHOTS, signUp, verdict } from "./support.mjs";

test("calendar", async () => {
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
        errs.push(`${m.text().split("\n")[0].slice(0, 200)} @ ${m.location().url}`),
    );
    p.on("pageerror", (e) => errs.push(`pageerror ${e.message.slice(0, 200)} @ ${p.url()}`));
    p.on("response", (r) => r.status() >= 400 && errs.push(`${r.status()} ${r.url()}`));
  };
  const vis = (l) => l.filter({ visible: true });
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila" }).format(new Date());
  const add = (d, n) => {
    const x = new Date(`${d}T00:00:00Z`);
    x.setUTCDate(x.getUTCDate() + n);
    return x.toISOString().slice(0, 10);
  };
  const ctx = await b.newContext({ viewport: { width: 1384, height: 900 } });
  const p = await ctx.newPage();
  watch(p);
  await signUp(p, { name: "Cal Tester", email: `cal-${Date.now()}@example.com`, password: "correct-horse-1" });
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
  await step("seed", async () => {
    const r = [
      await api("/calendar/events", "POST", {
        title: "Dentist",
        startDate: today,
        allDay: false,
        startTime: "09:30",
        endTime: "10:30",
        location: "Makati",
      }),
      await api("/calendar/events", "POST", {
        title: "Standup",
        startDate: today,
        allDay: false,
        startTime: "10:00",
        endTime: "10:15",
        recurrence: "FREQ=DAILY",
      }),
      await api("/calendar/events", "POST", { title: "Lola's birthday", startDate: today }),
      await api("/calendar/events", "POST", { title: "Beach trip", startDate: add(today, 2), endDate: add(today, 4) }),
      await api("/tasks", "POST", { title: "Pay rent", dueDate: today, dueTime: "15:00" }),
      await api("/money/bills", "POST", {
        name: "Meralco",
        amount: 250000,
        recurrence: "FREQ=MONTHLY",
        nextDue: today,
      }),
    ];
    ok(
      "seeded",
      r.every((x) => x.status === 201),
    );
  });
  await p.goto(`${B}/calendar`);
  await step("month default", async () => {
    await vis(p.getByRole("button", { name: /Lola's birthday/ }))
      .first()
      .waitFor({ timeout: 30000 });
    ok("month shows events", (await vis(p.getByRole("radio", { name: "Month" })).getAttribute("data-state")) === "on");
    ok("+more on busy day", (await vis(p.getByRole("button", { name: /^\+\d more$/ })).count()) >= 1);
    ok("multi-day trip spans 3 days", (await vis(p.getByRole("button", { name: /Beach trip/ })).count()) === 3);
    await p.screenshot({ path: `${SS}/cal-month.png` });
  });
  await step("day dialog", async () => {
    await vis(p.getByRole("button", { name: /^\+\d more$/ }))
      .first()
      .click();
    const dlg = p.getByRole("dialog");
    await dlg.getByText("Pay rent").waitFor();
    ok(
      "day dialog lists all",
      (await dlg
        .getByRole("button")
        .filter({ hasText: /Dentist|Standup|Lola|Pay rent|Meralco/ })
        .count()) === 5,
    );
    await p.screenshot({ path: `${SS}/cal-day.png` });
    await dlg.getByRole("button", { name: /Pay rent/ }).click();
    await vis(p.getByRole("button", { name: "Mark done" })).click();
    await p.getByRole("dialog").waitFor({ state: "detached" });
    await vis(p.getByRole("button", { name: /^\+\d more$/ }))
      .first()
      .click();
    await p.getByRole("dialog").locator(".line-through", { hasText: "Pay rent" }).waitFor({ timeout: 10000 });
    ok("task marked done from calendar", true);
  });
  await step("edit event", async () => {
    await p
      .getByRole("dialog")
      .getByRole("button", { name: /Dentist/ })
      .click();
    const t = vis(p.getByLabel("Title"));
    await t.waitFor();
    ok(
      "edit dialog has values",
      (await t.inputValue()) === "Dentist" && (await vis(p.getByLabel("Location")).inputValue()) === "Makati",
    );
    await t.fill("Dentist (cleaning)");
    await vis(p.getByRole("button", { name: "Save" })).click();
    await p.getByRole("dialog").waitFor({ state: "detached" });
    await vis(p.getByRole("button", { name: /^\+\d more$/ }))
      .first()
      .click();
    await p.getByRole("dialog").getByText("Dentist (cleaning)").waitFor({ timeout: 10000 });
    await p.keyboard.press("Escape");
    await p.getByRole("dialog").waitFor({ state: "detached" });
    ok("event renamed", true);
  });
  await step("new event", async () => {
    await vis(p.getByRole("button", { name: "New event" }))
      .first()
      .click();
    await vis(p.getByLabel("Title")).fill("Team lunch");
    await vis(p.getByRole("switch", { name: "All day" })).click();
    await pickTime(p, "#ev-from", "12:00");
    await pickTime(p, "#ev-to", "11:00");
    await vis(p.getByRole("button", { name: "Add event" })).click();
    ok("end before start refused", (await vis(p.getByRole("alert")).textContent()) === "End after it starts");
    await pickTime(p, "#ev-to", "13:00");
    await vis(p.getByRole("button", { name: "Add event" })).click();
    await vis(p.getByRole("button", { name: /Team lunch/ }))
      .first()
      .waitFor({ timeout: 10000 })
      .catch(async () => {
        // Busy day: it may be behind "+N more".
        await vis(p.getByRole("button", { name: /^\+\d more$/ }))
          .first()
          .click();
        await p.getByRole("dialog").getByText("Team lunch").waitFor();
        await p.keyboard.press("Escape");
      });
    ok("event added", true);
  });
  await step("week view", async () => {
    await vis(p.getByRole("radio", { name: "Week" })).click();
    await p.waitForURL(/view=week/);
    await vis(p.getByRole("button", { name: /Team lunch/ }))
      .first()
      .waitFor({ timeout: 10000 });
    ok("week shows timed and all-day", (await vis(p.getByRole("button", { name: /Lola's birthday/ })).count()) >= 1);
    // Overlapping Dentist 9:30-10:30 and Standup 10:00 sit side by side.
    const a = await vis(p.getByRole("button", { name: /Dentist/ }))
      .first()
      .boundingBox();
    const s = await vis(p.getByRole("button", { name: /Standup/ }))
      .first()
      .boundingBox();
    ok("overlaps side by side", a && s && Math.abs(a.x - s.x) > 10 && a.width < 120);
    await p.screenshot({ path: `${SS}/cal-week.png` });
  });
  await step("skip one day of a repeat", async () => {
    await vis(p.getByRole("radio", { name: "Agenda" })).click();
    await p.waitForURL(/view=agenda/);
    await vis(p.getByText(/^Today · /)).waitFor({ timeout: 10000 });
    await p.waitForFunction(
      () => [...document.querySelectorAll("button")].filter((b) => b.textContent.includes("Standup")).length > 30,
    );
    const before = await vis(p.getByRole("button", { name: /Standup/ })).count();
    await vis(p.getByRole("button", { name: /Standup/ }))
      .first()
      .click();
    await vis(p.getByRole("button", { name: "Delete" })).click();
    await vis(p.getByRole("button", { name: "Only this day" })).click();
    await p.waitForFunction(
      (n) => [...document.querySelectorAll("button")].filter((b) => b.textContent.includes("Standup")).length === n - 1,
      before,
      { timeout: 10000 },
    );
    ok("one occurrence removed", true);
    ok("agenda today heading", (await vis(p.getByText(/^Today · /)).count()) === 1);
    await p.screenshot({ path: `${SS}/cal-agenda.png` });
  });
  await step("bill opens bills", async () => {
    await vis(p.getByRole("button", { name: /Meralco/ }))
      .first()
      .click();
    await vis(p.getByRole("link", { name: "Open Bills" })).click();
    await p.waitForURL("**/money/bills");
    ok("bill link", true);
  });
  await step("dark month", async () => {
    await p.emulateMedia({ colorScheme: "dark" });
    await p.goto(`${B}/calendar?view=month`);
    await vis(p.getByRole("button", { name: /Beach trip/ }))
      .first()
      .waitFor({ timeout: 20000 });
    await p.screenshot({ path: `${SS}/cal-month-dark.png` });
    ok("dark month", true);
    await p.emulateMedia({ colorScheme: "light" });
  });
  await step("phone", async () => {
    await p.setViewportSize({ width: 390, height: 844 });
    await p.goto(`${B}/calendar`);
    await vis(p.getByText(/^Today · /)).waitFor({ timeout: 20000 });
    ok(
      "phone defaults to agenda",
      (await vis(p.getByRole("radio", { name: "Agenda" })).getAttribute("data-state")) === "on",
    );
    ok("phone no overflow", (await p.evaluate(() => document.documentElement.scrollWidth - innerWidth)) <= 0);
    await p.screenshot({ path: `${SS}/cal-phone-agenda.png` });
    // Quick taps right after switching views must not undo the switch: Month, then Next and Previous at once.
    await vis(p.getByRole("radio", { name: "Month" })).click();
    await vis(p.getByRole("button", { name: "Next", exact: true })).click();
    await vis(p.getByRole("button", { name: "Previous", exact: true })).click();
    await p.waitForURL(/view=month/);
    await p.waitForFunction((m) => new URL(location.href).searchParams.get("date")?.startsWith(m), today.slice(0, 7));
    ok(
      "quick taps keep Month",
      (await vis(p.getByRole("radio", { name: "Month" })).getAttribute("data-state")) === "on" &&
        new URL(p.url()).searchParams.get("view") === "month",
    );
    const trip = add(today, 3);
    const label = new Date(`${trip}T00:00:00Z`).toLocaleDateString("en-US", {
      weekday: "short",
      month: "short",
      day: "numeric",
      year: "numeric",
      timeZone: "UTC",
    });
    if (trip.slice(0, 7) !== today.slice(0, 7)) await vis(p.getByRole("button", { name: "Next", exact: true })).click();
    await vis(p.getByRole("button", { name: new RegExp(`^${label}`) })).click();
    await vis(p.getByRole("button", { name: /Beach trip/ })).waitFor({ timeout: 10000 });
    ok("phone month tap shows day list", true);
    ok("phone month no overflow", (await p.evaluate(() => document.documentElement.scrollWidth - innerWidth)) <= 0);
    await p.screenshot({ path: `${SS}/cal-phone-month.png` });
    await vis(p.getByRole("radio", { name: "Week" })).click();
    await vis(p.getByRole("tab").first()).waitFor();
    ok("phone week day strip", (await vis(p.getByRole("tab")).count()) === 7);
    await p.screenshot({ path: `${SS}/cal-phone-week.png` });
  });
  await b.close();
  verdict(results, errs);
});

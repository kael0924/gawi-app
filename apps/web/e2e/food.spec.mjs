import { test } from "@playwright/test";
import { BASE, launch, SHOTS, signUp, verdict } from "./support.mjs";

test("food", async () => {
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
      ok(`${n}: ${e.message.split("\n")[0]}`, false);
    }
  };
  const watch = (p) => {
    p.on("console", (m) => m.type() === "error" && errs.push(m.text().split("\n")[0].slice(0, 200)));
    p.on("pageerror", (e) => errs.push(`pageerror ${e.message.slice(0, 200)} @ ${p.url()}`));
    p.on("dialog", (d) => {
      errs.push(`native dialog: ${d.message()}`);
      d.dismiss();
    });
  };
  const vis = (l) => l.filter({ visible: true });
  const ctx = await b.newContext({ viewport: { width: 1384, height: 900 } });
  const p = await ctx.newPage();
  watch(p);
  await signUp(p, { name: "Food Smoke", email: `food-${Date.now()}@example.com`, password: "correct-horse-1" });
  await p.goto(`${B}/food`);
  await step("empty day", async () => {
    await vis(p.getByRole("heading", { name: "Food", exact: true })).waitFor();
    await vis(p.getByText("Nothing logged yet today")).waitFor({ timeout: 8000 });
    ok("empty state", true);
    ok("no goal yet", await vis(p.getByText("No daily goal yet")).isVisible());
    await p.screenshot({ path: `${SS}/fd-empty.png` });
  });
  await step("set goals", async () => {
    await vis(p.getByRole("button", { name: "Set a goal" })).click();
    await vis(p.getByLabel("Calories (kcal a day)")).fill("1800");
    await vis(p.getByLabel("Protein (g)")).fill("90");
    await vis(p.getByRole("button", { name: "Save goals" })).click();
    await vis(p.getByText("Goal 1,800 kcal a day")).waitFor({ timeout: 5000 });
    ok("goal saved", true);
  });
  await step("search and log rice by cup", async () => {
    await vis(p.getByRole("button", { name: "Add food" }))
      .first()
      .click();
    await vis(p.getByLabel("Search foods")).fill("rice white");
    const row = vis(p.getByRole("button", { name: /Rice, white, cooked \(kanin\)/ }));
    await row.waitFor({ timeout: 8000 });
    // The source is named once above the list, in words; USDA rows carry no repeated badge.
    ok("source label in words", await vis(p.getByText(/from USDA FoodData Central unless marked/)).isVisible());
    ok("no repeated badge", !(await row.innerText()).includes("USDA FoodData Central"));
    // Built-in foods show their sample photo, served from our own /foods folder.
    ok("rice has a photo", ((await row.locator("img").getAttribute("src")) ?? "").startsWith("/foods/"));
    await p.screenshot({ path: `${SS}/fd-search.png` });
    await row.click();
    await vis(p.getByText("1 cup = 158 g, as measured by USDA")).waitFor();
    await vis(p.getByLabel("How many")).fill("1.5");
    ok("live preview 308 kcal", await vis(p.getByText("308", { exact: true })).isVisible());
    await p.screenshot({ path: `${SS}/fd-portion.png` });
    await vis(p.getByRole("button", { name: "Add to log" })).click();
    await p.getByText("+5 XP").first().waitFor({ timeout: 5000 });
    ok("+5 XP", true);
    await vis(p.getByText("1.5 cup")).waitFor();
    ok("item shows amount", true);
  });
  await step("custom food", async () => {
    await vis(p.getByRole("button", { name: "Add food" }))
      .first()
      .click();
    await vis(p.getByLabel("Search foods")).fill("kare-kare ni mama");
    await vis(p.getByRole("button", { name: /Create “kare-kare ni mama”/ })).click();
    await vis(p.getByRole("button", { name: "Save food" })).click();
    ok("validation", await vis(p.getByText("Say what one serving is, for example 1 bowl")).isVisible());
    await vis(p.getByLabel("Serving", { exact: true })).fill("1 bowl");
    await vis(p.getByLabel("Calories per serving")).fill("450");
    await vis(p.getByLabel("Protein (g)")).fill("25");
    await vis(p.getByRole("button", { name: "Save food" })).click();
    await vis(p.getByRole("button", { name: "Add to log" })).click();
    await vis(p.getByText("1 serving (1 bowl)")).waitFor({ timeout: 5000 });
    ok("custom food logged", await vis(p.getByText("kare-kare ni mama")).first().isVisible());
    // The source label lives in the food search now, not on every logged row.
    await vis(p.getByRole("button", { name: "Add food" }))
      .first()
      .click();
    await vis(p.getByLabel("Search foods")).fill("kare-kare");
    ok(
      "search shows My food label",
      await vis(p.getByRole("dialog").getByText("My food"))
        .first()
        .waitFor({ timeout: 8000 })
        .then(
          () => true,
          () => false,
        ),
    );
    await p.keyboard.press("Escape");
    ok("macros marked as floor", await vis(p.getByText(/these are a floor/)).isVisible());
  });
  await step("edit and remove with undo", async () => {
    await vis(p.getByRole("button", { name: /^Rice, white, cooked/ })).click();
    await vis(p.getByLabel(/How many/)).fill("1");
    await vis(p.getByRole("button", { name: "Save", exact: true })).click();
    await vis(p.getByText("205 kcal")).first().waitFor({ timeout: 5000 });
    ok("rescaled to 1 cup", true);
    await vis(p.getByRole("button", { name: /Remove Rice/ })).click();
    await vis(p.getByText("1 item logged")).waitFor({ timeout: 5000 });
    ok("removed", true);
    const t = p.locator("[data-sonner-toast]").filter({ hasText: "Removed Rice" });
    await t.waitFor({ timeout: 5000 });
    await t.getByRole("button", { name: "Undo" }).click();
    await p.waitForTimeout(800);
    await p.screenshot({ path: `${SS}/fd-undo.png` });
    await vis(p.getByText("2 items logged")).waitFor({ timeout: 5000 });
    ok("undo restores", true);
    await p.screenshot({ path: `${SS}/fd-day.png`, fullPage: true });
  });
  await step("over goal is amber, not red", async () => {
    await vis(p.getByRole("button", { name: "Edit goals" })).click();
    await vis(p.getByLabel("Calories (kcal a day)")).fill("500");
    await vis(p.getByRole("button", { name: "Save goals" })).click();
    await vis(p.getByText(/kcal over today/)).waitFor({ timeout: 5000 });
    ok("over message", true);
    await p.screenshot({ path: `${SS}/fd-over.png` });
  });
  await step("previous day + copy", async () => {
    await vis(p.getByRole("button", { name: "Next day" }))
      .isDisabled()
      .then((d) => ok("no future days", d));
    await vis(p.getByRole("button", { name: "Previous day" })).click();
    await vis(p.getByText("Nothing logged for this day")).waitFor({ timeout: 5000 });
    ok("yesterday empty", true);
    await vis(p.getByRole("button", { name: "Next day" })).click();
    await vis(p.getByText("3 items logged").or(p.getByText("2 items logged"))).waitFor({ timeout: 5000 });
    ok("back to today", true);
  });
  await step("dark mode", async () => {
    await p.emulateMedia({ colorScheme: "dark" });
    await p.evaluate(() => document.documentElement.classList.add("dark"));
    await p.screenshot({ path: `${SS}/fd-dark.png` });
    ok("dark shot", true);
    await p.evaluate(() => document.documentElement.classList.remove("dark"));
  });
  await step("phone", async () => {
    const ph = await b.newContext({
      viewport: { width: 390, height: 844 },
      storageState: await ctx.storageState(),
      isMobile: true,
      hasTouch: true,
    });
    const q = await ph.newPage();
    watch(q);
    await q.goto(`${B}/food`);
    await vis(q.getByText("Meals", { exact: true })).waitFor({ timeout: 8000 });
    const sw = await q.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    ok(`no sideways scroll (${sw})`, sw <= 0);
    await q.screenshot({ path: `${SS}/fd-phone.png`, fullPage: true });
    await vis(q.getByRole("button", { name: "Add food" }))
      .first()
      .click();
    await vis(q.getByLabel("Search foods")).fill("banana");
    await vis(q.getByRole("button", { name: /Banana, raw/ })).click();
    ok("banana defaults to a medium one", await vis(q.getByText(/1 medium .* = 118 g/)).isVisible());
    await q.waitForTimeout(700);
    await q.screenshot({ path: `${SS}/fd-phone-portion.png` });
    ok("phone drawer portion", await vis(q.getByRole("button", { name: "Add to log" })).isVisible());
    await ph.close();
  });
  await step("shared workspace says personal only", async () => {
    const me = await p.evaluate(async () => (await fetch("/api/me")).json());
    ok("personal ws", !!me.workspaces.find((w) => w.kind === "personal"));
  });
  await b.close();
  verdict(results, errs);
});

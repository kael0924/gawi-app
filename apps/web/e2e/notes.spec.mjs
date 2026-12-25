import { test } from "@playwright/test";
import { BASE, launch, SHOTS, verdict } from "./support.mjs";

test("notes", async () => {
  const B = BASE;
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
  const ctx = await b.newContext({ viewport: { width: 1384, height: 900 }, acceptDownloads: true });
  const p = await ctx.newPage();
  watch(p);
  await p.goto(`${B}/sign-up`);
  await p.fill("#name", "Notes Smoke");
  await p.fill("#email", `notes-${Date.now()}@example.com`);
  await p.fill("#password", "correct-horse-1");
  await p.click("button[type=submit]");
  await p.waitForURL("**/today");
  await p.goto(`${B}/notes`);
  await step("empty state", async () => {
    await p.getByText("No notes yet").waitFor();
    ok("empty state", true);
  });
  await step("new blank note", async () => {
    await p.getByRole("button", { name: "New", exact: true }).click();
    await p.waitForURL(/\/notes\/[0-9a-f-]{36}$/);
    await p.getByLabel("Title").filter({ visible: true }).fill("Adobo recipe");
    const body = p.locator(".note-body").filter({ visible: true });
    await body.click();
    await p.keyboard.type("Soy sauce and vinegar. ");
    await p.getByRole("button", { name: "Bold" }).click();
    await p.keyboard.type("Lots of garlic");
    await p.getByLabel("Add tag").filter({ visible: true }).fill("Recipes");
    await p.getByLabel("Add tag").filter({ visible: true }).press("Enter");
    await p.waitForTimeout(1800);
    await p.getByText(/^Edited/).waitFor();
    ok("autosaved", true);
    const strong = await body.locator("strong").allInnerTexts();
    ok(`bold applied (${strong.join("|")})`, strong.join("") === "Lots of garlic");
    const wc = await p.locator("text=/^\\d+ words?$/").filter({ visible: true }).innerText();
    ok(`word count (${wc})`, wc === "7 words");
  });
  await step("list shows note with preview and tag", async () => {
    const item = p.locator("a[href^='/notes/']").filter({ hasText: "Adobo recipe" });
    await item.waitFor();
    ok("preview in list", /Soy sauce/.test(await item.innerText()));
    ok("tag in list", /Recipes/.test(await item.innerText()));
  });
  await step("reload keeps content", async () => {
    await p.reload();
    await p.locator(".note-body strong").waitFor();
    ok("content persisted", (await p.getByLabel("Title").filter({ visible: true }).inputValue()) === "Adobo recipe");
  });
  await step("template", async () => {
    await p.getByRole("button", { name: "More ways to start a note" }).click();
    await p.getByRole("menuitem", { name: /From a template/ }).click();
    await p.getByRole("radio", { name: /Trip plan/ }).click();
    await p.getByRole("button", { name: "Create note" }).click();
    await p.waitForTimeout(1000);
    ok("trip template title", (await p.getByLabel("Title").filter({ visible: true }).inputValue()) === "Trip plan");
    ok("trip template has checklist", (await p.locator(".note-body ul[data-type=taskList]").count()) > 0);
    await p.screenshot({ path: `${SHOTS}/nt-editor.png` });
  });
  await step("search", async () => {
    await p.getByLabel("Search notes").filter({ visible: true }).fill("vineg");
    await p.waitForTimeout(800);
    const titles = await p.locator("a[href^='/notes/'] span.truncate").filter({ visible: true }).allInnerTexts();
    ok(`search finds adobo (${titles.join("|")})`, titles.length === 1 && titles[0] === "Adobo recipe");
    await p.getByLabel("Search notes").filter({ visible: true }).fill("");
  });
  await step("pin", async () => {
    await p.getByRole("button", { name: "Note actions" }).click();
    await p.getByRole("menuitem", { name: "Pin to top" }).click();
    await p.getByRole("heading", { name: "Pinned" }).waitFor();
    ok("pinned group", true);
  });
  await step("export", async () => {
    await p.getByRole("button", { name: "Note actions" }).click();
    const [dl] = await Promise.all([
      p.waitForEvent("download"),
      p.getByRole("menuitem", { name: "Export Markdown" }).click(),
    ]);
    ok(`export file (${dl.suggestedFilename()})`, dl.suggestedFilename() === "Trip plan.md");
  });
  await step("tag manager", async () => {
    await p.getByRole("button", { name: "Manage tags" }).click();
    await p.getByRole("dialog").getByText("Recipes").waitFor();
    await p.getByRole("button", { name: "Rename Recipes" }).click();
    await p.getByLabel("New name for Recipes").filter({ visible: true }).fill("Cooking");
    await p.getByRole("button", { name: "Save name" }).click();
    await p.getByRole("dialog").getByText("Cooking").waitFor();
    ok("tag renamed", true);
    await p.keyboard.press("Escape");
  });
  await step("delete", async () => {
    await p.getByRole("button", { name: "Note actions" }).click();
    await p.getByRole("menuitem", { name: "Delete" }).click();
    await p.getByRole("button", { name: "Delete note" }).click();
    await p.waitForURL(`${B}/notes`);
    const left = await p.locator("a[href^='/notes/'] span.truncate").filter({ visible: true }).allInnerTexts();
    ok(`deleted and back to list (${left.join("|")})`, left.length === 1);
  });
  await p.screenshot({ path: `${SHOTS}/nt-list.png` });
  // Phone
  const ph = await b.newContext({
    viewport: { width: 390, height: 844 },
    colorScheme: "dark",
    storageState: await ctx.storageState(),
  });
  const pp = await ph.newPage();
  watch(pp);
  await step("phone", async () => {
    await pp.goto(`${B}/notes`);
    await pp.getByText("Adobo recipe").waitFor();
    const ow = await pp.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    ok(`phone list no overflow (${ow})`, ow <= 0);
    await pp.screenshot({ path: `${SHOTS}/nt-phone-list.png` });
    await pp.getByText("Adobo recipe").click();
    await pp.locator(".note-body").filter({ visible: true }).waitFor();
    ok(
      "phone editor covers tab bar",
      !(await pp.getByRole("navigation", { name: "Main" }).isVisible()) ||
        (await pp.evaluate(() => {
          const el = document.elementFromPoint(195, 820);
          return !el?.closest("nav[aria-label=Main]");
        })),
    );
    await pp.screenshot({ path: `${SHOTS}/nt-phone-editor.png` });
    await pp.getByLabel("Back to notes").filter({ visible: true }).click();
    await pp.waitForURL(`${B}/notes`);
    ok("phone back to list", true);
  });
  await b.close();
  verdict(results, errs);
});

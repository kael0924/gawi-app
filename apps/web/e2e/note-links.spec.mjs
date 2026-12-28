// Links in notes and the diary, and the full-width Notes and Diary pages: typing an address makes a link, a click
// shows the link card (Open, Copy, Remove link), Cmd or Ctrl click opens straight away, older notes get their
// addresses linked when they open without that counting as an edit (no PATCH), plain and locked notes alike.
import { test } from "@playwright/test";
import { BASE, launch, noVaultYet, SHOTS, signUp, verdict } from "./support.mjs";

test.describe.configure({ mode: "parallel" });

const PASS = "orbit lantern quiet mango bridge";

async function start(name, viewport = { width: 1384, height: 900 }) {
  const b = await launch();
  const errs = [],
    results = [];
  const ok = (n, c) => results.push(`${c ? "PASS" : "FAIL"} ${n}`);
  const step = async (n, fn) => {
    try {
      await fn();
    } catch (e) {
      ok(`${n}: ${e.message.split("\n").slice(0, 3).join(" / ")}`, false);
    }
  };
  const ctx = await b.newContext({ viewport });
  // Opened links land on a stub page, so the test never depends on the internet.
  await ctx.route(/^https?:\/\/(www\.)?example\.(com|org)\//, (r) =>
    r.fulfill({ status: 200, contentType: "text/html", body: "<title>stub</title>stub" }),
  );
  const p = await ctx.newPage();
  p.on("console", (m) => m.type() === "error" && !noVaultYet(m) && errs.push(m.text().split("\n")[0].slice(0, 200)));
  p.on("pageerror", (e) => errs.push(`pageerror ${e.message.slice(0, 200)} @ ${p.url()}`));
  await signUp(p, {
    name,
    email: `links-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@example.com`,
    password: "correct-horse-1",
  });
  return { b, ctx, p, errs, results, ok, step };
}

const finish = async (s) => {
  await s.b.close();
  verdict(s.results, s.errs);
};

const vis = (l) => l.filter({ visible: true });
const card = (p) => p.getByRole("dialog", { name: "Link" });

/** PATCHes to one note, counted from now on. */
function patchesTo(p, id) {
  const seen = [];
  p.on("request", (r) => {
    if (r.method() === "PATCH" && r.url().includes(`/notes/${id}`)) seen.push((r.postData() ?? "").slice(0, 160));
  });
  return seen;
}

async function personalWs(p) {
  const me = await p.evaluate(async () => (await fetch("/api/me")).json());
  return me.workspaces.find((w) => w.kind === "personal").id;
}

/** A note saved the old way: an address in plain text, no link mark. */
async function seedPlainNote(p, ws, title, text) {
  return p.evaluate(
    async ({ ws, title, text }) => {
      const r = await fetch(`/api/w/${ws}/notes`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          title,
          content: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] },
        }),
      });
      return (await r.json()).id;
    },
    { ws, title, text },
  );
}

test("links in notes: type, card, open, copy, remove, cmd-click, older notes", async () => {
  const s = await start("Links One");
  const { ctx, p, ok, step } = s;
  await ctx.grantPermissions(["clipboard-read", "clipboard-write"], { origin: BASE });
  const ws = await personalWs(p);

  await step("older note: address becomes a link on open, no save", async () => {
    const id = await seedPlainNote(p, ws, "Old links", "Read https://example.org/plain later");
    const sent = patchesTo(p, id);
    await p.goto(`${BASE}/notes/${id}`);
    const a = vis(p.locator(".note-body a[href='https://example.org/plain']"));
    await a.waitFor({ timeout: 15_000 });
    ok("plain address linked on open", (await a.innerText()) === "https://example.org/plain");
    await p.waitForTimeout(2500);
    ok(`opening did not save (${sent.length} PATCH ${sent.join(" | ")})`, sent.length === 0);
    ok("footer still says Edited", await vis(p.getByText(/^Edited/)).isVisible());
  });

  await step("full width: list against the sidebar, writing column centred", async () => {
    const main = await p.locator("main:not([data-slot])").boundingBox();
    const list = await vis(p.getByTestId("notes-list")).boundingBox();
    ok(`list starts at the page edge (${list.x} vs ${main.x})`, Math.abs(list.x - main.x) < 1);
    const vw = p.viewportSize().width;
    const pane = await vis(p.getByTestId("note-pane")).boundingBox();
    ok(`editor reaches the window edge (${pane.x + pane.width} vs ${vw})`, Math.abs(pane.x + pane.width - vw) < 2);
    const col = await vis(p.locator(".note-body")).boundingBox();
    ok(`writing column capped (${Math.round(col.width)}px)`, col.width < 760 && col.width > 400);
    const mid = pane.x + pane.width / 2;
    ok("writing column centred", Math.abs(col.x + col.width / 2 - mid) < 16);
    await p.screenshot({ path: `${SHOTS}/nl-older.png` });
  });

  await step("typing an address then space makes a link", async () => {
    await p.goto(`${BASE}/notes`);
    await vis(p.getByRole("button", { name: "New", exact: true })).click();
    await p.waitForURL(/\/notes\/[0-9a-f-]{36}$/);
    await vis(p.getByLabel("Title")).fill("Reading list");
    await vis(p.locator(".note-body")).click();
    await p.keyboard.type("Visit https://example.com/docs then rest");
    const a = vis(p.locator(".note-body a[href='https://example.com/docs']"));
    await a.waitFor({ timeout: 5000 });
    ok("autolinked", (await a.innerText()) === "https://example.com/docs");
  });

  const link = () => vis(p.locator(".note-body a[href='https://example.com/docs']"));

  await step("click shows the card", async () => {
    await link().click();
    await card(p).waitFor({ timeout: 5000 });
    for (const name of ["Open", "Copy", "Remove link"])
      ok(`card has ${name}`, await card(p).getByRole("button", { name, exact: true }).isVisible());
    ok("card shows the address", /example\.com\/docs/.test(await card(p).innerText()));
    ok("card hint", /click opens a link straight away/.test(await card(p).innerText()));
    await p.screenshot({ path: `${SHOTS}/nl-card.png` });
    await p.keyboard.press("Escape");
    await card(p).waitFor({ state: "hidden", timeout: 5000 });
    ok("Escape closes the card", true);
  });

  await step("Open opens a new tab", async () => {
    await link().click();
    const opened = ctx.waitForEvent("page", { timeout: 10_000 });
    await card(p).getByRole("button", { name: "Open", exact: true }).click();
    const np = await opened;
    await np.waitForLoadState("domcontentloaded");
    ok(`Open went to the address (${np.url()})`, np.url() === "https://example.com/docs");
    await np.close();
  });

  await step("Copy puts the address on the clipboard", async () => {
    await link().click();
    await card(p).getByRole("button", { name: "Copy", exact: true }).click();
    await p.getByText("Link copied").waitFor({ timeout: 5000 });
    const clip = await p.evaluate(() => navigator.clipboard.readText());
    ok(`clipboard (${clip})`, clip === "https://example.com/docs");
  });

  await step("Cmd or Ctrl click opens straight away", async () => {
    const pages = [];
    const onPage = (pg) => pages.push(pg);
    ctx.on("page", onPage);
    await link().click({ modifiers: ["ControlOrMeta"] });
    await p.waitForTimeout(1500);
    ctx.off("page", onPage);
    ok(`one new tab (${pages.length})`, pages.length === 1 && pages[0].url().startsWith("https://example.com/docs"));
    ok("no card on Cmd-click", !(await card(p).isVisible()));
    for (const pg of pages) await pg.close();
  });

  await step("on a Mac, Ctrl-click doesn't open the link", async () => {
    const mac = await p.evaluate(() => /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent));
    if (!mac) return ok("not a Mac: skipped", true);
    const pages = [];
    const onPage = (pg) => pages.push(pg);
    ctx.on("page", onPage);
    await link().click({ modifiers: ["Control"] });
    await p.waitForTimeout(1000);
    ctx.off("page", onPage);
    ok(`no new tab on Ctrl-click (${pages.length})`, pages.length === 0);
    for (const pg of pages) await pg.close();
    await p.keyboard.press("Escape");
  });

  await step("Mod-Enter and Alt-Enter in a link open the card with Open focused", async () => {
    await link().click();
    await card(p).waitFor({ timeout: 5000 });
    await p.keyboard.press("Escape");
    await card(p).waitFor({ state: "hidden", timeout: 5000 });
    for (const keys of ["ControlOrMeta+Enter", "Alt+Enter"]) {
      await p.keyboard.press(keys);
      await card(p).waitFor({ timeout: 5000 });
      const focused = await p.evaluate(() => document.activeElement?.textContent ?? "");
      ok(`${keys} focuses Open (${focused})`, focused === "Open");
      await p.keyboard.press("Escape");
      await card(p).waitFor({ state: "hidden", timeout: 5000 });
    }
    ok("no line break added", (await link().count()) === 1);
  });

  await step("Remove link keeps the text, Undo puts it back", async () => {
    await link().click();
    await card(p).getByRole("button", { name: "Remove link", exact: true }).click();
    await p.getByText("Link removed. The text stays.").waitFor({ timeout: 5000 });
    ok("link gone", (await link().count()) === 0);
    ok("text stays", /https:\/\/example\.com\/docs/.test(await vis(p.locator(".note-body")).innerText()));
    // The Next dev indicator sits over the toast's corner in dev, so the click is sent to the button itself.
    await p.getByRole("button", { name: "Undo" }).dispatchEvent("click");
    await link().waitFor({ timeout: 5000 });
    ok("Undo re-links", true);
    // Typing before the address moves it: Undo still finds it.
    await link().click();
    await card(p).getByRole("button", { name: "Remove link", exact: true }).click();
    await p.getByText("Link removed. The text stays.").waitFor({ timeout: 5000 });
    await p.keyboard.press("Home");
    await p.keyboard.type("Note: ");
    await p.getByRole("button", { name: "Undo" }).dispatchEvent("click");
    await link().waitFor({ timeout: 5000 });
    ok(
      `Undo after typing re-links the same words (${await link().innerText()})`,
      (await link().innerText()) === "https://example.com/docs",
    );
    await link().click();
    await card(p).getByRole("button", { name: "Remove link", exact: true }).click();
    await p.waitForTimeout(1500);
    ok("removed again", (await link().count()) === 0);
  });

  await step("pasting an address over selected words links them", async () => {
    await vis(p.locator(".note-body")).click();
    await p.keyboard.press("ControlOrMeta+End");
    await p.keyboard.press("Enter");
    await p.keyboard.type("read the docs");
    for (let i = 0; i < 4; i++) await p.keyboard.press("Shift+ArrowLeft");
    await p.evaluate(() => navigator.clipboard.writeText("https://example.com/x"));
    await p.keyboard.press("ControlOrMeta+v");
    const a = vis(p.locator(".note-body a[href='https://example.com/x']"));
    await a.waitFor({ timeout: 5000 });
    ok(`paste over words (${await a.innerText()})`, (await a.innerText()) === "docs");
    await p.keyboard.press("End");
    await p.keyboard.type(" and ");
    await p.evaluate(() => navigator.clipboard.writeText("example.org/bare"));
    await p.keyboard.press("ControlOrMeta+v");
    await p.keyboard.type(" ok");
    const bare = vis(p.locator(".note-body a[href='https://example.org/bare']"));
    await bare.waitFor({ timeout: 5000 });
    ok("pasted bare address links after a space", true);
    await p.keyboard.type(" typed example.net/abc then");
    await vis(p.locator(".note-body a[href='https://example.net/abc']")).waitFor({ timeout: 5000 });
    ok("typed bare address links", true);
  });

  await step("Tab from the editor reaches the card's buttons", async () => {
    await vis(p.locator(".note-body a[href='https://example.com/x']")).click();
    await card(p).waitFor({ timeout: 5000 });
    await p.keyboard.press("Tab");
    const focused = await p.evaluate(() => document.activeElement?.textContent ?? "");
    ok(`Tab focuses Open (${focused})`, focused === "Open");
    await p.keyboard.press("Escape");
  });

  await finish(s);
});

test("links on a phone: the card is a sheet with big buttons", async () => {
  const s = await start("Links Phone", { width: 390, height: 844 });
  const { p, ok, step } = s;
  const ws = await personalWs(p);
  await step("tap a link", async () => {
    const id = await seedPlainNote(p, ws, "Phone links", "Map https://example.org/map here");
    const sent = patchesTo(p, id);
    await p.goto(`${BASE}/notes/${id}`);
    const a = vis(p.locator(".note-body a[href='https://example.org/map']"));
    await a.waitFor({ timeout: 15_000 });
    await p.waitForTimeout(2500);
    ok(`opening did not save (${sent.length} PATCH ${sent.join(" | ")})`, sent.length === 0);
    await a.click();
    await card(p).waitFor({ timeout: 5000 });
    const heights = await card(p)
      .getByRole("button")
      .filter({ hasText: /^(Open|Copy|Remove link)$/ })
      .evaluateAll((bs) => bs.map((b) => b.getBoundingClientRect().height));
    ok(`three 44px buttons (${heights.join(",")})`, heights.length === 3 && heights.every((h) => h >= 43.5));
    await p.screenshot({ path: `${SHOTS}/nl-phone-sheet.png` });
  });
  await finish(s);
});

test("diary: full width, links work the same", async () => {
  const s = await start("Links Diary");
  const { p, ok, step } = s;
  await p.goto(`${BASE}/diary`);
  await step("full width with a side column", async () => {
    await vis(p.getByRole("heading", { name: "Today" })).waitFor();
    const vw = p.viewportSize().width;
    const aside = await vis(p.getByRole("complementary", { name: "Diary tools" })).boundingBox();
    ok(`side column reaches the window edge (${aside.x + aside.width})`, Math.abs(aside.x + aside.width - vw) < 2);
    const main = await p.locator("main:not([data-slot])").boundingBox();
    const day = await vis(p.getByTestId("diary-day")).boundingBox();
    ok("day starts at the page edge", Math.abs(day.x - main.x) < 1);
  });
  await step("typing a link, click shows the card", async () => {
    await vis(p.locator(".note-body")).click();
    await p.keyboard.type("Found https://example.com/recipe today");
    const a = vis(p.locator(".note-body a[href='https://example.com/recipe']"));
    await a.waitFor({ timeout: 5000 });
    await a.click();
    await card(p).waitFor({ timeout: 5000 });
    ok("diary link card", await card(p).getByRole("button", { name: "Remove link" }).isVisible());
    await p.keyboard.press("Escape");
  });
  await step("older entry: address linked on open, nothing saved", async () => {
    const saved = p.waitForResponse((r) => r.request().method() === "PUT" && /\/diary\//.test(r.url()), {
      timeout: 20_000,
    });
    await vis(p.locator(".note-body")).click();
    await p.keyboard.press("ControlOrMeta+End");
    // No space after it: autolink waits for one, so it is saved as plain text.
    await p.keyboard.type(" see example.org/diary-old");
    await saved;
    await p.waitForTimeout(800);
    const puts = [];
    p.on("request", (r) => r.method() === "PUT" && /\/diary\//.test(r.url()) && puts.push(r.url()));
    await p.reload();
    await vis(p.locator(".note-body a[href='https://example.org/diary-old']")).waitFor({ timeout: 15_000 });
    await p.waitForTimeout(2500);
    ok(`diary opening did not save (${puts.length} PUT)`, puts.length === 0);
    ok("no Diary saved toast", (await p.getByText("Diary saved").count()) === 0);
  });
  await finish(s);
});

test("locked note: addresses link on open without an encrypted save", async () => {
  const s = await start("Links Locked");
  const { ctx, p, ok, step } = s;
  await ctx.grantPermissions(["clipboard-read", "clipboard-write"], { origin: BASE });
  await p.goto(`${BASE}/notes`);
  let id = "";
  await step("set up, type an address with no space after it", async () => {
    await vis(p.getByRole("button", { name: "More ways to start a note" })).click();
    await p.getByRole("menuitem", { name: "New locked note" }).click();
    await p.getByRole("button", { name: "Choose a passphrase" }).click();
    await p.fill("#ln-p1", PASS);
    await p.fill("#ln-p2", PASS);
    await p.getByRole("button", { name: "Continue", exact: true }).click();
    const list = p.locator('ol[aria-label="Recovery phrase"] li');
    await list.first().waitFor({ timeout: 30_000 });
    const words = await list.evaluateAll((lis) => lis.map((li) => li.lastChild.textContent.trim()));
    await p.getByRole("checkbox").click();
    await p.getByRole("button", { name: "Continue", exact: true }).click();
    for (const k of [3, 7, 11]) await p.fill(`#ln-w${k}`, words[k - 1]);
    await p.getByRole("button", { name: "Finish set-up" }).click();
    await p.getByText("Locked notes are ready").waitFor({ timeout: 30_000 });
    await p.getByRole("button", { name: "Done" }).click();
    await p.waitForURL(/\/notes\/[0-9a-f-]{36}$/);
    id = p.url().split("/").pop();
    const body = vis(p.locator(".note-body[contenteditable=true]"));
    await body.waitFor();
    const saved = p.waitForResponse(
      (r) => r.request().method() === "PATCH" && (r.request().postData() ?? "").includes('"cipher"'),
      { timeout: 20_000 },
    );
    await body.click();
    // No space after the address: autolink waits for one, so it is saved as plain text.
    await p.keyboard.type("bank site https://example.org/locked");
    await saved;
    await p.waitForTimeout(1000);
    ok("saved as plain text", (await body.locator("a").count()) === 0);
  });
  await step("reload, unlock: linked, and nothing saved", async () => {
    await p.reload();
    await vis(p.locator("#ln-unlock")).waitFor({ timeout: 30_000 });
    const sent = patchesTo(p, id);
    await vis(p.locator("#ln-unlock")).fill(PASS);
    await vis(p.getByRole("button", { name: "Unlock", exact: true })).click();
    const a = vis(p.locator(".note-body a[href='https://example.org/locked']"));
    await a.waitFor({ timeout: 30_000 });
    ok("locked note address linked", true);
    await p.waitForTimeout(2500);
    ok(`no encrypted save from opening (${sent.length} PATCH ${sent.join(" | ").slice(0, 200)})`, sent.length === 0);
    ok("lock bar still there", await vis(p.getByTestId("locked-note-bar")).isVisible());
  });
  await step("Copy in a locked note clears the clipboard later", async () => {
    await vis(p.locator(".note-body a[href='https://example.org/locked']")).click();
    await card(p).getByRole("button", { name: "Copy", exact: true }).click();
    await p.getByText("Link copied. Gawi will clear it in 30 seconds while Gawi is open.").waitFor({ timeout: 5000 });
    ok("clearing toast", true);
    await vis(p.getByTestId("locked-note-bar"))
      .getByText(/Clipboard clears in/)
      .waitFor({ timeout: 5000 });
    ok("lock bar counts down the clipboard", true);
    const clip = await p.evaluate(() => navigator.clipboard.readText());
    ok(`clipboard (${clip})`, clip === "https://example.org/locked");
    // A line with the floating Copy button, to look at in the new layout.
    await vis(p.locator(".note-body")).click();
    await p.keyboard.press("ControlOrMeta+End");
    await p.keyboard.type(" and a long line of text so the floating copy button sits beside real words here");
    await p.waitForTimeout(500);
    await p.screenshot({ path: `${SHOTS}/nl-locked-copy.png` });
    await p.screenshot({ path: `${SHOTS}/nl-locked.png` });
  });
  await finish(s);
});

// Locked notes, end to end: set-up, lock and unlock, auto-lock, other tabs, recovery, the wrong-passphrase wait,
// no photos, search by title only, and a conflict while locking. Each test signs up its own account, so nothing
// depends on the demo data. The passphrases and phrases here are made up for the test.
import { test } from "@playwright/test";
import { BASE, launch, SHOTS, signUp, verdict } from "./support.mjs";

// Each test signs up its own account, so they can run side by side.
test.describe.configure({ mode: "parallel" });

const PASS = "orbit lantern quiet mango bridge";
const NEW_PASS = "harbor velvet tunnel saddle echo";

/**
 * Browser, a signed-up account in /notes, and the PASS/FAIL helpers the other specs use. `expect409`: the test
 * causes 409s on purpose (conflicts, a refused photo), so those console errors don't fail it.
 */
async function start(name, { clock = false, expect409 = false } = {}) {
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
  const ctx = await b.newContext({ viewport: { width: 1384, height: 900 } });
  const watch = (p) => {
    p.on("console", (m) => {
      if (m.type() !== "error") return;
      const url = m.location().url ?? "";
      // Expected answers: no vault yet (404), and the 409s the conflict and photo tests cause on purpose.
      if (/status of 404/.test(m.text()) && url.includes("/api/me/note-vault")) return;
      if (expect409 && /status of 409/.test(m.text()) && /\/api\/w\/[^/]+\/(notes\/|files\?)/.test(url)) return;
      errs.push(m.text().split("\n")[0].slice(0, 200));
    });
    p.on("pageerror", (e) => errs.push(`pageerror ${e.message.slice(0, 200)} @ ${p.url()}`));
  };
  const p = await ctx.newPage();
  watch(p);
  if (clock) await p.clock.install();
  await signUp(p, {
    name,
    email: `locked-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@example.com`,
    password: "correct-horse-1",
  });
  await p.goto(`${BASE}/notes`);
  await p.getByRole("button", { name: "More ways to start a note" }).filter({ visible: true }).waitFor();
  return { b, ctx, p, errs, results, ok, step, watch };
}

/**
 * New locked note through the set-up wizard (passphrase, recovery phrase, three words back). Lands in the open
 * note. Returns the 12-word recovery phrase.
 */
async function setUpWithNote(p, title) {
  await p.getByRole("button", { name: "More ways to start a note" }).filter({ visible: true }).click();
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
  await body(p).waitFor();
  await p.getByLabel("Title").filter({ visible: true }).fill(title);
  return words.join(" ");
}

const body = (p) => p.locator(".note-body[contenteditable=true]").filter({ visible: true });
const unlockField = (p) => p.locator("#ln-unlock").filter({ visible: true });

/** Types into the open locked note and waits until that text is saved encrypted (a PATCH carrying a cipher). */
async function typeAndSave(p, text) {
  const saved = p.waitForResponse(
    (r) =>
      r.request().method() === "PATCH" &&
      /\/notes\//.test(r.url()) &&
      (r.request().postData() ?? "").includes('"cipher"'),
    { timeout: 20_000 },
  );
  await body(p).click();
  await p.keyboard.type(text);
  const res = await saved;
  if (!res.ok()) throw new Error(`encrypted save answered ${res.status()}`);
  await p
    .getByTestId("locked-footer")
    .filter({ visible: true })
    .filter({ hasText: "Encrypted on this device" })
    .waitFor({ timeout: 15_000 });
}

async function lockNow(p) {
  await p.getByTestId("locked-note-bar").filter({ visible: true }).getByRole("button", { name: "Lock now" }).click();
  await unlockField(p).waitFor({ timeout: 15_000 });
}

async function unlock(p, pass = PASS) {
  await unlockField(p).fill(pass);
  await p.getByRole("button", { name: "Unlock", exact: true }).filter({ visible: true }).click();
  await body(p).waitFor({ timeout: 30_000 });
}

const finish = async (s) => {
  await s.b.close();
  verdict(s.results, s.errs);
};

test("set up, lock, reload stays locked, unlock opens", async () => {
  const s = await start("Locked One");
  const { p, ok, step } = s;
  await step("set up and write", async () => {
    await setUpWithNote(p, "Bank logins");
    await typeAndSave(p, "router password hunter2");
    ok("saved encrypted", true);
    await p.screenshot({ path: `${SHOTS}/ln-open.png` });
  });
  await step("lock now shows the unlock card", async () => {
    await lockNow(p);
    ok("unlock card", true);
    ok("text gone from the page", (await p.getByText("hunter2").count()) === 0);
  });
  await step("reload stays locked", async () => {
    await p.reload();
    await unlockField(p).waitFor({ timeout: 30_000 });
    ok("still locked after reload", (await body(p).count()) === 0);
    await p.screenshot({ path: `${SHOTS}/ln-locked.png` });
  });
  await step("unlock opens it", async () => {
    await unlock(p);
    await body(p).getByText("router password hunter2").waitFor({ timeout: 15_000 });
    ok("text back after unlock", true);
  });
  await step("list row says Open on this device", async () => {
    await p.goto(`${BASE}/notes`);
    const row = p.locator("a[href^='/notes/']").filter({ hasText: "Bank logins" }).filter({ visible: true });
    await row.waitFor();
    ok("row preview hides the text", !/hunter2/.test(await row.innerText()));
  });
  await finish(s);
});

test("no plaintext body is sent", async () => {
  const s = await start("Locked Two");
  const { p, ok, step } = s;
  const word = `zqx${Date.now().toString(36)}plain`;
  const sent = [];
  p.on("request", (r) => sent.push({ url: r.url(), method: r.method(), body: r.postData() ?? "" }));
  await step("type a unique word into a locked note", async () => {
    await setUpWithNote(p, "Secret things");
    await typeAndSave(p, `the word is ${word} ok`);
    await p.waitForTimeout(500);
    const saves = sent.filter((r) => r.method === "PATCH" && /\/notes\//.test(r.url) && r.body.includes('"cipher"'));
    ok(`encrypted saves seen (${saves.length})`, saves.length > 0);
    const leaks = sent.filter((r) => r.body.includes(word) || r.url.includes(word));
    ok(`no request carries the word (${leaks.map((r) => `${r.method} ${r.url}`).join(", ")})`, leaks.length === 0);
  });
  await finish(s);
});

test("auto-lock saves the last edit first", async () => {
  const s = await start("Locked Three", { clock: true });
  const { p, ok, step } = s;
  await step("type, then jump past the auto-lock before the save runs", async () => {
    await setUpWithNote(p, "Door codes");
    await typeAndSave(p, "first line. ");
    await body(p).click();
    await p.keyboard.press("End");
    await p.keyboard.type("lastword");
    await p.clock.fastForward("05:01");
    await unlockField(p).waitFor({ timeout: 15_000 });
    ok("auto-locked", true);
    ok("says why", (await p.getByText(/Locked after 5 minutes without activity/).count()) > 0);
  });
  await step("unlock again: the last edit is there", async () => {
    await unlock(p);
    await body(p)
      .getByText(/lastword/)
      .waitFor({ timeout: 15_000 });
    ok("last edit saved before the lock", true);
  });
  await finish(s);
});

test("second tab locks with the first", async () => {
  const s = await start("Locked Four");
  const { ctx, p, ok, step, watch } = s;
  await step("open the note in two tabs, unlocked in both", async () => {
    await setUpWithNote(p, "Shared secret");
    await typeAndSave(p, "two tabs");
    const p2 = await ctx.newPage();
    watch(p2);
    await p2.goto(p.url());
    await unlock(p2);
    ok("tab B unlocked", true);
    await lockNow(p);
    await unlockField(p2).waitFor({ timeout: 15_000 });
    ok("tab B shows the unlock card", true);
    ok("tab B text gone", (await p2.getByText("two tabs").count()) === 0);
  });
  await finish(s);
});

test("forgot with recovery phrase sets a new passphrase", async () => {
  const s = await start("Locked Five");
  const { p, ok, step } = s;
  let phrase = "";
  let fresh = "";
  await step("set up and lock", async () => {
    phrase = await setUpWithNote(p, "Passport scan notes");
    await typeAndSave(p, "recover me");
    await lockNow(p);
  });
  await step("recovery phrase, then a new passphrase", async () => {
    await p.getByRole("button", { name: "Forgot passphrase?" }).filter({ visible: true }).click();
    await p.fill("#ln-rp", phrase.toUpperCase());
    await p.getByRole("button", { name: "Continue", exact: true }).click();
    await p.fill("#ln-np1", NEW_PASS);
    await p.fill("#ln-np2", NEW_PASS);
    await p.getByRole("button", { name: "Save and open notes" }).click();
    await p.getByRole("button", { name: "Make a new recovery phrase" }).waitFor({ timeout: 30_000 });
    ok("offers a new recovery phrase", true);
    await p.screenshot({ path: `${SHOTS}/ln-recovered.png` });
  });
  await step("make the new phrase", async () => {
    await p.getByRole("button", { name: "Make a new recovery phrase" }).click();
    const list = p.locator('ol[aria-label="Recovery phrase"] li');
    await list.first().waitFor({ timeout: 30_000 });
    fresh = (await list.evaluateAll((lis) => lis.map((li) => li.lastChild.textContent.trim()))).join(" ");
    ok("new words differ", fresh !== phrase && fresh.split(" ").length === 12);
    await p.getByRole("checkbox").click();
    await p.getByRole("button", { name: "Done" }).click();
    await p.getByText("New recovery phrase saved").first().waitFor({ timeout: 15_000 });
    await body(p).getByText("recover me").waitFor({ timeout: 15_000 });
    ok("notes open after recovery", true);
  });
  await step("the new passphrase opens them", async () => {
    await lockNow(p);
    await unlock(p, NEW_PASS);
    ok("new passphrase works", true);
  });
  await step("the old recovery phrase is refused, the new one works", async () => {
    await lockNow(p);
    await p.getByRole("button", { name: "Forgot passphrase?" }).filter({ visible: true }).click();
    await p.fill("#ln-rp", phrase);
    await p.getByRole("button", { name: "Continue", exact: true }).click();
    await p.getByText("Those words don't match your recovery phrase").waitFor({ timeout: 30_000 });
    ok("old phrase refused", (await p.locator("#ln-np1").count()) === 0);
    await p.fill("#ln-rp", fresh);
    await p.getByRole("button", { name: "Continue", exact: true }).click();
    await p.locator("#ln-np1").waitFor({ timeout: 30_000 });
    ok("new phrase accepted", true);
    await p.fill("#ln-np1", PASS);
    await p.fill("#ln-np2", PASS);
    await p.getByRole("button", { name: "Save and open notes" }).click();
    await p.getByRole("button", { name: "Open my notes" }).click({ timeout: 30_000 });
    await body(p).getByText("recover me").waitFor({ timeout: 30_000 });
    ok("new phrase opens the notes", true);
  });
  await finish(s);
});

test("wrong passphrase three times shows the wait", async () => {
  const s = await start("Locked Six");
  const { p, ok, step } = s;
  await step("three wrong tries", async () => {
    await setUpWithNote(p, "Wifi");
    await typeAndSave(p, "x");
    await lockNow(p);
    for (let i = 0; i < 3; i++) {
      await unlockField(p).fill(`wrong passphrase number ${i}`);
      await p.getByRole("button", { name: "Unlock", exact: true }).filter({ visible: true }).click();
      if (i < 2) await p.getByText(/That passphrase didn't open your notes/).waitFor({ timeout: 30_000 });
    }
    await p.getByText(/Too many tries. Try again in/).waitFor({ timeout: 30_000 });
    ok("wait shown", true);
    ok("field disabled while waiting", await unlockField(p).isDisabled());
    await p.screenshot({ path: `${SHOTS}/ln-wait.png` });
  });
  await finish(s);
});

test("locked note can't take photos", async () => {
  const s = await start("Locked Seven", { expect409: true });
  const { p, ok, step } = s;
  await step("files panel is off", async () => {
    await setUpWithNote(p, "Receipts");
    await p.getByTestId("locked-files-off").filter({ visible: true }).waitFor();
    ok("files-off box", true);
    ok("no file input", (await p.locator("#note-files input[type=file]").count()) === 0);
  });
  await step("the API refuses a file too", async () => {
    const id = p.url().split("/").pop();
    const status = await p.evaluate(async (id) => {
      const me = await (await fetch("/api/me")).json();
      const ws = me.workspaces.find((w) => w.kind === "personal").id;
      const fd = new FormData();
      fd.append("file", new Blob([new Uint8Array([137, 80, 78, 71])], { type: "image/png" }), "a.png");
      const r = await fetch(`/api/w/${ws}/files?target=note&id=${id}`, { method: "POST", body: fd });
      return r.status;
    }, id);
    ok(`upload refused (${status})`, status === 409);
  });
  await finish(s);
});

test("search finds locked note by title only", async () => {
  const s = await start("Locked Eight");
  const { p, ok, step } = s;
  const dialog = () => p.getByRole("dialog", { name: "Search" });
  const openSearch = async (q) => {
    await p.keyboard.press("ControlOrMeta+k");
    await dialog().waitFor({ timeout: 5000 });
    await dialog().getByRole("combobox").fill(q);
  };
  await step("a locked note with a body word", async () => {
    await setUpWithNote(p, "Bank logins");
    await typeAndSave(p, "zebrafish account number");
    await lockNow(p);
  });
  await step("body word: no match, and the hint says why", async () => {
    await openSearch("zebrafish");
    await dialog()
      .getByText(/Words inside your 1 locked note aren't searched, only its title/)
      .waitFor({ timeout: 15_000 });
    ok("hint shown", true);
    ok(
      "no body match",
      (await dialog()
        .getByRole("option", { name: /Bank logins/ })
        .count()) === 0,
    );
    await p.screenshot({ path: `${SHOTS}/ln-search-hint.png` });
  });
  await step("title word: found, marked as a title match", async () => {
    await dialog().getByRole("combobox").fill("bank");
    const row = dialog().getByRole("option", { name: /Bank logins/ });
    await row.waitFor({ timeout: 15_000 });
    ok("title match", /Locked note · title match/.test(await row.innerText()));
  });
  await step("unlock from the hint, then the body word is found on this device", async () => {
    await dialog().getByRole("combobox").fill("zebrafish");
    await dialog().getByRole("button", { name: "Unlock to search inside them" }).click();
    await p.fill("#ln-unlock-sheet-pass", PASS);
    await p.getByRole("button", { name: "Unlock", exact: true }).filter({ visible: true }).click();
    const row = dialog().getByRole("option", { name: /Bank logins/ });
    await row.waitFor({ timeout: 30_000 });
    ok("searched on this device", /Searched on this device/.test(await row.innerText()));
    await p.screenshot({ path: `${SHOTS}/ln-search-open.png` });
  });
  await finish(s);
});

test("conflict while locking keeps a copy", async () => {
  const s = await start("Locked Nine", { expect409: true });
  const { p, ok, step } = s;
  const toasts = [];
  await step("change the note from outside, type, lock", async () => {
    await setUpWithNote(p, "Alarm codes");
    await typeAndSave(p, "first version");
    const id = p.url().split("/").pop();
    // Another device saves: same cipher, the server's updatedAt moves on.
    const status = await p.evaluate(async (id) => {
      const me = await (await fetch("/api/me")).json();
      const ws = me.workspaces.find((w) => w.kind === "personal").id;
      const n = await (await fetch(`/api/w/${ws}/notes/${id}`)).json();
      const r = await fetch(`/api/w/${ws}/notes/${id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ cipher: n.cipher, iv: n.iv, expectedUpdatedAt: n.updatedAt }),
      });
      return r.status;
    }, id);
    ok(`outside save (${status})`, status === 200);
    await p
      .locator("[data-sonner-toast]")
      .first()
      .waitFor({ state: "detached", timeout: 10_000 })
      .catch(() => {});
    const seen = new Set();
    const poll = setInterval(async () => {
      for (const t of await p
        .locator("[data-sonner-toast]")
        .allInnerTexts()
        .catch(() => []))
        seen.add(t);
    }, 100);
    await body(p).click();
    await p.keyboard.press("End");
    await p.keyboard.type(" mine from this tab");
    await lockNow(p);
    await p
      .getByText(/Your changes were kept as a new note/)
      .first()
      .waitFor({ timeout: 15_000 });
    await p.waitForTimeout(1500);
    clearInterval(poll);
    toasts.push(...seen);
    ok("kept-as-copy toast", true);
    ok(
      `no "saved first" toast (${toasts.join(" | ")})`,
      !toasts.some((t) => t.includes("Your changes were saved first.")),
    );
  });
  await step("the copy is in the list", async () => {
    await p.goto(`${BASE}/notes`);
    await p
      .locator("a[href^='/notes/']")
      .filter({ hasText: "Alarm codes (copy from this device)" })
      .filter({ visible: true })
      .waitFor({ timeout: 15_000 });
    ok("copy note listed", true);
  });
  await finish(s);
});

test("locking an old copy shows the conflict bar instead of overwriting", async () => {
  const s = await start("Locked Ten", { expect409: true });
  const { p, ok, step } = s;
  const api = (path, init) =>
    p.evaluate(
      async ([path, init]) => {
        const me = await (await fetch("/api/me")).json();
        const ws = me.workspaces.find((w) => w.kind === "personal").id;
        const r = await fetch(`/api/w/${ws}/notes${path}`, {
          ...init,
          headers: { "content-type": "application/json" },
        });
        return { status: r.status, json: await r.json().catch(() => null) };
      },
      [path, init],
    );
  const doc = (text) => ({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] });
  let id = "";
  await step("open a plain note, then it changes on another device", async () => {
    await setUpWithNote(p, "Set-up note");
    const made = await api("", {
      method: "POST",
      body: JSON.stringify({ title: "Shopping", content: doc("old text") }),
    });
    id = made.json.id;
    await p.goto(`${BASE}/notes/${id}`);
    await body(p).getByText("old text").waitFor({ timeout: 15_000 });
    const edit = await api(`/${id}`, { method: "PATCH", body: JSON.stringify({ content: doc("newer from phone") }) });
    ok(`outside save (${edit.status})`, edit.status === 200);
    // A rename here must not count as "this device saw the newer text".
    const renamed = p.waitForResponse(
      (r) => r.request().method() === "PATCH" && (r.request().postData() ?? "").includes("Shopping list"),
      { timeout: 15_000 },
    );
    await p.getByLabel("Title").filter({ visible: true }).fill("Shopping list");
    await renamed;
    await p.waitForTimeout(500);
  });
  await step("Lock this note: refused, conflict bar, newer text kept", async () => {
    await p.getByRole("button", { name: "Note actions" }).filter({ visible: true }).click();
    await p.getByRole("menuitem", { name: "Lock this note" }).click();
    // The page was loaded fresh, so locked notes are locked: the flow asks for the passphrase first.
    await p.fill("#ln-unlock-sheet-pass", PASS);
    await p.locator("#ln-unlock-sheet-pass").press("Enter");
    await p.getByTestId("lock-note-confirm").click();
    await p.getByTestId("note-conflict").filter({ visible: true }).waitFor({ timeout: 15_000 });
    ok("conflict bar shown", true);
    // Typing while the bar shows must not save the old text over the newer one.
    await body(p).click();
    await p.keyboard.press("End");
    await p.keyboard.type(" typed here");
    await p.waitForTimeout(1500);
    const now = (await api(`/${id}`)).json;
    ok("still a plain note", now.locked === false);
    ok("newer text kept", JSON.stringify(now.content).includes("newer from phone"));
    ok("old text not saved over it", !JSON.stringify(now.content).includes("typed here"));
  });
  await step("load the newer version, then the lock goes through", async () => {
    await p.getByRole("button", { name: "Load the newer version" }).filter({ visible: true }).click();
    await body(p).getByText("newer from phone").waitFor({ timeout: 15_000 });
    await p.getByRole("button", { name: "Note actions" }).filter({ visible: true }).click();
    await p.getByRole("menuitem", { name: "Lock this note" }).click();
    await p.getByTestId("lock-note-confirm").click();
    await p
      .getByText(/"Shopping list" is locked/)
      .first()
      .waitFor({ timeout: 15_000 });
    const now = (await api(`/${id}`)).json;
    ok("locked on the server", now.locked === true && now.preview === "");
  });
  await finish(s);
});

test("leaving a conflicted plain note that another device locked never sends the new words", async () => {
  const s = await start("Locked Eleven", { expect409: true });
  const { p, ok, step } = s;
  const api = (path, init) =>
    p.evaluate(
      async ([path, init]) => {
        const me = await (await fetch("/api/me")).json();
        const ws = me.workspaces.find((w) => w.kind === "personal").id;
        const r = await fetch(`/api/w/${ws}/notes${path}`, {
          ...init,
          headers: { "content-type": "application/json" },
        });
        return { status: r.status, json: await r.json().catch(() => null) };
      },
      [path, init],
    );
  const doc = (text) => ({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] });
  const sent = [];
  p.on("request", (r) => sent.push(r.postData() ?? ""));
  let id = "";
  await step("conflict bar on a plain note, new words typed, then another device locks it", async () => {
    await setUpWithNote(p, "Set-up note");
    const made = await api("", { method: "POST", body: JSON.stringify({ title: "Gift ideas", content: doc("old") }) });
    id = made.json.id;
    await p.goto(`${BASE}/notes/${id}`);
    await body(p).getByText("old").waitFor({ timeout: 15_000 });
    await api(`/${id}`, { method: "PATCH", body: JSON.stringify({ content: doc("newer from phone") }) });
    await p.getByRole("button", { name: "Note actions" }).filter({ visible: true }).click();
    await p.getByRole("menuitem", { name: "Lock this note" }).click();
    await p.fill("#ln-unlock-sheet-pass", PASS);
    await p.locator("#ln-unlock-sheet-pass").press("Enter");
    await p.getByTestId("lock-note-confirm").click();
    await p.getByTestId("note-conflict").filter({ visible: true }).waitFor({ timeout: 15_000 });
    await body(p).click();
    await p.keyboard.press("End");
    await p.keyboard.type(" quokkaword");
    await p.waitForTimeout(800);
    const cur = (await api(`/${id}`)).json;
    const lock = await api(`/${id}/lock`, {
      method: "POST",
      body: JSON.stringify({
        cipher: "c2VhbGVkLW9uLXRoZS1waG9uZQ",
        iv: "AAECAwQFBgcICQoL",
        keyVersion: 1,
        expectedUpdatedAt: cur.updatedAt,
      }),
    });
    ok(`locked on the other device (${lock.status})`, lock.status === 200);
  });
  await step("leave the note: the copy is made locked, the new words never leave the device", async () => {
    await p.locator("a[href^='/notes/']").filter({ hasText: "Set-up note" }).filter({ visible: true }).first().click();
    await p
      .getByText(/Your changes were kept as a new note/)
      .first()
      .waitFor({ timeout: 15_000 });
    await p.waitForTimeout(800);
    ok("no request carried the new words", !sent.some((b) => b.includes("quokkaword")));
    const list = (await api("")).json;
    const copy = list.find((n) => n.title === "Gift ideas (copy from this device)");
    ok("the copy is a locked note", copy?.locked === true);
  });
  await finish(s);
});

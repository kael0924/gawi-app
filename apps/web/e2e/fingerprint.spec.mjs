// Fingerprint unlock for locked notes, end to end. Adding a fingerprint needs the Settings screen (a later task),
// so this file starts with the card for an account that has none; the fingerprint-path tests join it there.
// Each test signs up its own account. The passphrase here is made up for the test.
import { test } from "@playwright/test";
import { BASE, launch, SHOTS, signUp, verdict } from "./support.mjs";

test.describe.configure({ mode: "parallel" });

const PASS = "orbit lantern quiet mango bridge";

/** A virtual platform authenticator with PRF and user verification, so a fingerprint "touch" succeeds on its own. */
export async function addVirtualAuthenticator(page) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("WebAuthn.enable");
  const { authenticatorId } = await cdp.send("WebAuthn.addVirtualAuthenticator", {
    options: {
      protocol: "ctap2",
      transport: "internal",
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
      hasPrf: true,
      automaticPresenceSimulation: true,
    },
  });
  return { cdp, authenticatorId };
}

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

test("no fingerprint rows: card is the passphrase card", async () => {
  const s = await start("Finger None");
  const { p, ok, step } = s;
  await step("set up and lock", async () => {
    await setUpWithNote(p, "Plain note");
    await p.getByTestId("locked-note-bar").filter({ visible: true }).getByRole("button", { name: "Lock now" }).click();
    await unlockField(p).waitFor({ timeout: 15_000 });
  });
  await step("only the passphrase way in", async () => {
    await p.getByText("Forgot passphrase?").filter({ visible: true }).waitFor();
    // prfSupported() answers asynchronously; give it time to have shown a button if it was going to.
    await p.waitForTimeout(500);
    ok("no fingerprint button", (await p.getByRole("button", { name: "Unlock with fingerprint" }).count()) === 0);
    ok("no fingerprint link", (await p.getByRole("button", { name: "Use fingerprint instead" }).count()) === 0);
    await p.screenshot({ path: `${SHOTS}/fp-none.png` });
  });
  await s.b.close();
  verdict(s.results, s.errs);
});

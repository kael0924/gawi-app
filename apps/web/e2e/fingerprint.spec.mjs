// Fingerprint unlock for locked notes, end to end, with Chrome's virtual authenticator standing in for Touch ID:
// adding this device in Settings, unlocking with it, cancelling, removing it, changing the passphrase, a second tab,
// cleared storage, and the "Lock Diary too" switch. Each test signs up its own account. Passphrases are made up.
import { test } from "@playwright/test";
import {
  addVirtualAuthenticator,
  BASE,
  body,
  PASS,
  SHOTS,
  setUpWithNote,
  setUpWizard,
  start,
  verdict,
} from "./support.mjs";

test.describe.configure({ mode: "parallel" });

const unlockField = (p) => p.locator("#ln-unlock").filter({ visible: true });
const bigButton = (p) => p.getByRole("button", { name: "Unlock with fingerprint" });
const lockNow = (p) =>
  p.getByTestId("locked-note-bar").filter({ visible: true }).getByRole("button", { name: "Lock now" }).click();
const device = (p) => p.getByTestId("fingerprint-device");
const diarySwitch = (p) => p.getByRole("switch", { name: "Lock Diary too" });

/**
 * A locked note set up, then locked (so its edits are saved), then this device added in Settings with its own
 * virtual authenticator. Returns the note's URL and the authenticator.
 */
async function noteWithDevice(s, title) {
  const { p, ok } = s;
  await setUpWithNote(p, title);
  const noteUrl = p.url();
  await lockNow(p);
  await unlockField(p).waitFor({ timeout: 15_000 });
  const auth = await addVirtualAuthenticator(p);
  await p.goto(`${BASE}/settings/security`);
  await p.getByRole("button", { name: "Add this Mac" }).click();
  await p.fill("#ln-add-pass", PASS);
  await p.getByRole("button", { name: "Continue", exact: true }).click();
  await p.getByText("Fingerprint added").waitFor({ timeout: 20_000 });
  await device(p).first().waitFor();
  ok("device listed", (await device(p).count()) === 1 && /This Mac/.test(await device(p).first().innerText()));
  ok("device shows when it was added", /Added /.test(await device(p).first().innerText()));
  ok("Add this Mac hidden once added", (await p.getByRole("button", { name: "Add this Mac" }).count()) === 0);
  return { noteUrl, auth };
}

test("add this device, lock, unlock with fingerprint", async () => {
  const s = await start("Finger Add");
  const { p, ok, step } = s;
  let noteUrl;
  await step("add this Mac in Settings", async () => {
    ({ noteUrl } = await noteWithDevice(s, "Fingerprint note"));
    await p.screenshot({ path: `${SHOTS}/fp-settings-added.png`, fullPage: true });
  });
  await step("unlock with fingerprint", async () => {
    await p.goto(noteUrl);
    await bigButton(p).waitFor({ timeout: 15_000 });
    await bigButton(p).click();
    await body(p).waitFor({ timeout: 15_000 });
    ok("note opened with the fingerprint", await body(p).isVisible());
  });
  await step("Lock now, then the fingerprint again", async () => {
    await lockNow(p);
    await bigButton(p).waitFor({ timeout: 15_000 });
    await bigButton(p).click();
    await body(p).waitFor({ timeout: 15_000 });
    ok("opened again after Lock now", await body(p).isVisible());
  });
  await s.b.close();
  verdict(s.results, s.errs);
});

test("cancelled fingerprint falls back without a wait", async () => {
  const s = await start("Finger Cancel");
  const { p, ok, step } = s;
  await step("set up with a device", async () => {
    const { noteUrl, auth } = await noteWithDevice(s, "Cancel note");
    await p.goto(noteUrl);
    await bigButton(p).waitFor({ timeout: 15_000 });
    // The sensor refuses: the browser answers NotAllowedError, the same as closing the prompt.
    await auth.cdp.send("WebAuthn.setUserVerified", { authenticatorId: auth.authenticatorId, isUserVerified: false });
  });
  await step("four cancels", async () => {
    for (let i = 0; i < 4; i++) {
      await bigButton(p).click();
      await bigButton(p).waitFor({ timeout: 15_000 });
    }
    ok("no wait after four cancels", (await p.getByText(/Too many tries|Try again in/).count()) === 0);
    ok("no failure line for a cancel", (await p.getByText("Fingerprint didn't work").count()) === 0);
    ok("still locked", (await body(p).count()) === 0);
    await p.screenshot({ path: `${SHOTS}/fp-cancelled.png` });
  });
  await step("passphrase instead", async () => {
    await p.getByRole("button", { name: "Use passphrase instead" }).click();
    await unlockField(p).fill(PASS);
    await unlockField(p).press("Enter");
    await body(p).waitFor({ timeout: 15_000 });
    ok("opened with the passphrase", await body(p).isVisible());
  });
  await s.b.close();
  verdict(s.results, s.errs);
});

test("remove device hides the button", async () => {
  const s = await start("Finger Remove");
  const { p, ok, step } = s;
  let noteUrl;
  await step("set up with a device", async () => {
    ({ noteUrl } = await noteWithDevice(s, "Remove note"));
  });
  await step("remove it", async () => {
    await device(p).first().getByRole("button", { name: "Remove" }).click();
    await p.getByRole("alertdialog").getByRole("button", { name: "Remove" }).click();
    await p.getByText(/removed\. It can't unlock with a fingerprint any more\./).waitFor({ timeout: 15_000 });
    await p.getByRole("button", { name: "Add this Mac" }).waitFor();
    ok("device gone", (await device(p).count()) === 0);
    ok("Add this Mac back", await p.getByRole("button", { name: "Add this Mac" }).isVisible());
  });
  await step("card is the passphrase card", async () => {
    await p.goto(noteUrl);
    await unlockField(p).waitFor({ timeout: 15_000 });
    await p.waitForTimeout(500);
    ok("no fingerprint button", (await bigButton(p).count()) === 0);
    ok("no fingerprint link", (await p.getByRole("button", { name: "Use fingerprint instead" }).count()) === 0);
  });
  await s.b.close();
  verdict(s.results, s.errs);
});

test("passphrase change keeps fingerprint working", async () => {
  const s = await start("Finger Change");
  const { p, ok, step } = s;
  const NEXT = "violet harbor seven quiet lamps";
  let noteUrl;
  await step("set up with a device", async () => {
    ({ noteUrl } = await noteWithDevice(s, "Change note"));
  });
  await step("change the passphrase", async () => {
    await p.getByRole("button", { name: "Change passphrase" }).click();
    await p.fill("#ln-cp0", PASS);
    await p.fill("#ln-cp1", NEXT);
    await p.fill("#ln-cp2", NEXT);
    await p.getByRole("dialog").getByRole("button", { name: "Change passphrase" }).click();
    await p.getByText(/^Passphrase changed/).waitFor({ timeout: 20_000 });
    ok("device still listed after the change", (await device(p).count()) === 1);
    ok("Add this Mac still hidden", (await p.getByRole("button", { name: "Add this Mac" }).count()) === 0);
  });
  await step("fingerprint still unlocks", async () => {
    await p.goto(noteUrl);
    await bigButton(p).waitFor({ timeout: 15_000 });
    await bigButton(p).click();
    await body(p).waitFor({ timeout: 15_000 });
    ok("opened with the fingerprint after the change", await body(p).isVisible());
  });
  await s.b.close();
  verdict(s.results, s.errs);
});

test("second tab stays locked until it unlocks itself", async () => {
  const s = await start("Finger Tabs");
  const { p, ctx, ok, step, watch } = s;
  let noteUrl, q;
  await step("set up with a device; both tabs on the note", async () => {
    ({ noteUrl } = await noteWithDevice(s, "Tabs note"));
    await p.goto(noteUrl);
    q = await ctx.newPage();
    watch(q);
    await q.goto(noteUrl);
    await bigButton(p).waitFor({ timeout: 15_000 });
    await q.getByText("Forgot passphrase?").filter({ visible: true }).waitFor({ timeout: 15_000 });
  });
  await step("fingerprint in the first tab", async () => {
    await bigButton(p).click();
    await body(p).waitFor({ timeout: 15_000 });
    await q.waitForTimeout(1000);
    ok("first tab open", await body(p).isVisible());
    ok("second tab still locked", (await body(q).count()) === 0);
  });
  await step("second tab unlocks itself", async () => {
    // Its own browser tab has no authenticator here, so it uses the passphrase.
    if (await q.getByRole("button", { name: "Use passphrase instead" }).isVisible())
      await q.getByRole("button", { name: "Use passphrase instead" }).click();
    await unlockField(q).fill(PASS);
    await unlockField(q).press("Enter");
    await body(q).waitFor({ timeout: 15_000 });
    ok("second tab open", await body(q).isVisible());
  });
  await step("a lock in one locks both", async () => {
    await lockNow(q);
    await bigButton(p).waitFor({ timeout: 15_000 });
    ok("first tab locked by the second", (await body(p).count()) === 0);
  });
  await s.b.close();
  verdict(s.results, s.errs);
});

test("cleared storage shows Use fingerprint instead", async () => {
  const s = await start("Finger Cleared");
  const { p, ok, step } = s;
  await step("set up with a device; forget it here", async () => {
    const { noteUrl } = await noteWithDevice(s, "Cleared note");
    await p.goto(noteUrl);
    await bigButton(p).waitFor({ timeout: 15_000 });
    await p.evaluate(() => localStorage.removeItem("gawi.passkey.credential"));
    await p.reload();
  });
  await step("passphrase card with the fingerprint link", async () => {
    const link = p.getByRole("button", { name: "Use fingerprint instead" });
    await link.waitFor({ timeout: 15_000 });
    ok("passphrase field shown", await unlockField(p).isVisible());
    ok("no dead big button", (await bigButton(p).count()) === 0);
    await p.screenshot({ path: `${SHOTS}/fp-cleared.png` });
    await link.click();
    await body(p).waitFor({ timeout: 15_000 });
    ok("opened with the fingerprint link", await body(p).isVisible());
  });
  await step("big button is back after a lock", async () => {
    await lockNow(p);
    await bigButton(p).waitFor({ timeout: 15_000 });
    ok("big button back", await bigButton(p).isVisible());
  });
  await s.b.close();
  verdict(s.results, s.errs);
});

test("wrong passphrase in Add fingerprint counts towards the wait", async () => {
  const s = await start("Finger Wrong");
  const { p, ok, step } = s;
  const msg = p.locator("#ln-add-msg");
  const tryWrong = async () => {
    await p.fill("#ln-add-pass", "not the passphrase at all");
    await p.getByRole("button", { name: "Continue", exact: true }).click();
    await msg.filter({ hasText: /\S/ }).waitFor({ timeout: 20_000 });
  };
  await step("set up, then open Add fingerprint", async () => {
    await setUpWithNote(p, "Wrong note");
    await lockNow(p);
    await unlockField(p).waitFor({ timeout: 15_000 });
    await addVirtualAuthenticator(p);
    await p.goto(`${BASE}/settings/security`);
    await p.getByRole("button", { name: "Add this Mac" }).click();
  });
  await step("a wrong passphrase says so inline", async () => {
    await tryWrong();
    ok("inline wrong-passphrase message", /didn't open your notes/.test(await msg.innerText()));
  });
  await step("the third wrong try starts the wait", async () => {
    await tryWrong();
    await tryWrong();
    ok("wait shown after three wrong tries", /Too many tries\. Try again in \d+ seconds\./.test(await msg.innerText()));
    // Even the right passphrase waits now; nothing is asked of the device.
    await p.fill("#ln-add-pass", PASS);
    await p.getByRole("button", { name: "Continue", exact: true }).click();
    await p.waitForTimeout(500);
    ok("still waiting with the right passphrase", /Too many tries/.test(await msg.innerText()));
    ok("no device added", (await device(p).count()) === 0);
    await p.screenshot({ path: `${SHOTS}/fp-add-wait.png` });
  });
  await s.b.close();
  verdict(s.results, s.errs);
});

test("Lock Diary too: set-up first, unlock to turn off", async () => {
  const s = await start("Finger Diary");
  const { p, ok, step } = s;
  await step("on with no vault opens set-up; cancelling leaves it off", async () => {
    await p.goto(`${BASE}/settings/security`);
    await diarySwitch(p).click();
    await p.getByRole("button", { name: "Choose a passphrase" }).waitFor();
    await p.keyboard.press("Escape");
    await p.getByRole("button", { name: "Choose a passphrase" }).waitFor({ state: "hidden" });
    ok("still off after cancelling set-up", (await diarySwitch(p).getAttribute("aria-checked")) === "false");
  });
  await step("on through set-up", async () => {
    await diarySwitch(p).click();
    await setUpWizard(p);
    await p.getByText("Locked notes and Diary").first().waitFor();
    await p.waitForFunction(
      () =>
        document.querySelector('[role=switch][aria-label="Lock Diary too"]')?.getAttribute("aria-checked") === "true",
    );
    await p.reload();
    await diarySwitch(p).waitFor();
    ok("on after set-up, and saved", (await diarySwitch(p).getAttribute("aria-checked")) === "true");
  });
  await step("off while locked asks to unlock first", async () => {
    // The reload locked the notes.
    await diarySwitch(p).click();
    const dlg = p.getByRole("dialog");
    await dlg.locator("#ln-unlock").waitFor();
    // The dialog hides the page behind it from the accessibility tree, so look the switch up with hidden ones too.
    const behind = p.getByRole("switch", { name: "Lock Diary too", includeHidden: true });
    ok("still on while the unlock shows", (await behind.getAttribute("aria-checked")) === "true");
    await dlg.locator("#ln-unlock").fill(PASS);
    await dlg.locator("#ln-unlock").press("Enter");
    await dlg.waitFor({ state: "hidden", timeout: 15_000 });
    await p.reload();
    await diarySwitch(p).waitFor();
    ok("off after unlocking, and saved", (await diarySwitch(p).getAttribute("aria-checked")) === "false");
  });
  await step("on with a vault turns straight on", async () => {
    await diarySwitch(p).click();
    await p.waitForTimeout(300);
    ok("no dialog", (await p.getByRole("dialog").count()) === 0);
    await p.reload();
    await diarySwitch(p).waitFor();
    ok("on and saved", (await diarySwitch(p).getAttribute("aria-checked")) === "true");
  });
  await s.b.close();
  verdict(s.results, s.errs);
});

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

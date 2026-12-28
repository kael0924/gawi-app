// Fingerprint unlock for locked notes, end to end. Adding a fingerprint needs the Settings screen (a later task),
// so this file starts with the card for an account that has none; the fingerprint-path tests join it there.
// Each test signs up its own account. The passphrase here is made up for the test.
import { test } from "@playwright/test";
import { SHOTS, setUpWithNote, start, verdict } from "./support.mjs";

test.describe.configure({ mode: "parallel" });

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

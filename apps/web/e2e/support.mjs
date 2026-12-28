// Shared bits for the e2e specs. Every spec is a scripted walk through one module that records PASS/FAIL
// checks and console errors, then fails the test if any check failed or anything was logged as an error.
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium, expect } from "@playwright/test";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "../../..");

export const BASE = process.env.E2E_BASE_URL ?? "http://localhost:3000";
/** Local database the dev server uses (only the review spec seeds rows directly). */
export const DATABASE_URL = process.env.E2E_DATABASE_URL ?? "postgres://localhost:5432/gawi_dev";
/** Screenshots for a human to look at; under test-results/ (gitignored). */
export const SHOTS = resolve(here, "../test-results/shots");
mkdirSync(SHOTS, { recursive: true });

/** The newest dev-stub email to `to` whose subject contains `subject`, waiting up to 10 s (lib/mailer.ts). */
export async function mailLink(to, subject = "") {
  const file = resolve(root, ".dev/mail.jsonl");
  for (let i = 0; i < 40; i++) {
    if (existsSync(file)) {
      const mails = readFileSync(file, "utf8")
        .trim()
        .split("\n")
        .filter(Boolean)
        .map((l) => JSON.parse(l));
      const hit = mails.reverse().find((m) => m.to === to && m.subject.includes(subject));
      if (hit?.link) return hit.link;
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`no dev email to ${to} (${subject || "any subject"}); is the API running in development?`);
}

/** The 6-digit code in the newest dev-stub email to `to` of this kind (welcome | verify-email), waiting up to 10 s. */
export async function mailCode(to, kind = "") {
  const file = resolve(root, ".dev/mail.jsonl");
  for (let i = 0; i < 40; i++) {
    if (existsSync(file)) {
      const mails = readFileSync(file, "utf8")
        .trim()
        .split("\n")
        .filter(Boolean)
        .map((l) => JSON.parse(l));
      const hit = mails.reverse().find((m) => m.to === to && m.code && (!kind || m.kind === kind));
      if (hit) return hit.code;
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`no code emailed to ${to}; is the API running in development?`);
}

/**
 * New account through the real sign-up: email, password, "I'll do this later" for the code (so the address
 * stays unconfirmed, as several specs need), then onboarding with just a name and "Skip for now". Lands on /today.
 */
export async function signUp(p, { name, email, password }) {
  await p.goto(`${BASE}/sign-up`);
  await p.fill("#email", email);
  await p.keyboard.press("Enter");
  await p.fill("#password", password);
  await p.getByRole("button", { name: "Create my account" }).click();
  await p.getByText("I'll do this later").click();
  await p.waitForURL("**/welcome", { timeout: 180_000 });
  await p.getByLabel("Your name").fill(name);
  await p.getByRole("button", { name: "Skip for now" }).click();
  await p.waitForURL("**/today", { timeout: 180_000 });
}

/**
 * GET /api/me/note-vault answers 404 until locked notes are set up; pages that show locked notes ask for it. That is
 * the API saying "not set up", not an error. Pass a response's URL and status, or a console message.
 */
export function noVaultYet(urlOrMsg, status) {
  if (typeof urlOrMsg === "string") return status === 404 && urlOrMsg.includes("/api/me/note-vault");
  return /status of 404/.test(urlOrMsg.text()) && (urlOrMsg.location().url ?? "").includes("/api/me/note-vault");
}

/** Fails the test on any FAIL line or console error, after printing them all. */
export function verdict(results, errs) {
  console.log(results.join("\n"));
  // One assertion, so a failed check also shows the console and network errors that usually explain it.
  expect({ failed: results.filter((r) => r.startsWith("FAIL")), errors: errs }, "failed checks or errors").toEqual({
    failed: [],
    errors: [],
  });
}

/**
 * Chrome with the limits a standalone script gets: 30 s per action and 60 s per navigation. Pages a spec opens
 * itself get no limit from the test runner, so one stuck wait would otherwise hold the test to its full timeout.
 */
export async function launch() {
  // E2E_HEADED=1 opens visible windows; E2E_SLOWMO=300 pauses that many ms per action so a person can follow.
  const b = await chromium.launch({
    channel: "chrome",
    headless: process.env.E2E_HEADED !== "1",
    slowMo: Number(process.env.E2E_SLOWMO ?? 0),
  });
  const limit = (target) => {
    target.setDefaultTimeout(30_000);
    target.setDefaultNavigationTimeout(60_000);
    return target;
  };
  const newContext = b.newContext.bind(b);
  const newPage = b.newPage.bind(b);
  b.newContext = async (...a) => limit(await newContext(...a));
  b.newPage = async (...a) => limit(await newPage(...a));
  return b;
}

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

/** Sets a DateField (components/common/date-field.tsx): opens it by id, jumps to the month and clicks the day. */
export async function pickDate(p, selector, ymd) {
  const [y, m, d] = ymd.split("-").map(Number);
  await p.locator(selector).filter({ visible: true }).click();
  const pop = p.locator("[data-radix-popper-content-wrapper]").last();
  const [month, year] = [pop.locator("select").nth(0), pop.locator("select").nth(1)];
  await year.selectOption(String(y));
  await month.selectOption(String(m - 1));
  await pop.getByRole("button", { name: new RegExp(`${MONTHS[m - 1]} ${d}(st|nd|rd|th)?, ${y}`) }).click();
}

/** Sets a TimeField: opens it by id and clicks the 15-minute slot ("08:00" → "8:00 AM"). */
export async function pickTime(p, selector, hhmm) {
  const [h, min] = hhmm.split(":").map(Number);
  const label = `${((h + 11) % 12) + 1}:${String(min).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
  await p.locator(selector).filter({ visible: true }).click();
  // The previous field's popover may still be fading out, so look only in the newest one.
  await p
    .locator("[data-radix-popper-content-wrapper]")
    .last()
    .getByRole("option", { name: label, exact: true })
    .click();
}

/** The passphrase the locked-notes specs set up with (made up for the tests). */
export const PASS = "orbit lantern quiet mango bridge";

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

export const body = (p) => p.locator(".note-body[contenteditable=true]").filter({ visible: true });

/**
 * Browser, a signed-up account in /notes, and the PASS/FAIL helpers the other specs use. `expect409`: the test
 * causes 409s on purpose (conflicts, a refused photo), so those console errors don't fail it.
 */
export async function start(name, { clock = false, expect409 = false } = {}) {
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
export async function setUpWithNote(p, title) {
  await p.getByRole("button", { name: "More ways to start a note" }).filter({ visible: true }).click();
  await p.getByRole("menuitem", { name: "New locked note" }).click();
  const phrase = await setUpWizard(p);
  await p.waitForURL(/\/notes\/[0-9a-f-]{36}$/);
  await body(p).waitFor();
  await p.getByLabel("Title").filter({ visible: true }).fill(title);
  return phrase;
}

/**
 * The open set-up dialog, from its first step to Done: passphrase PASS, recovery phrase saved, three words back.
 * Returns the 12-word recovery phrase.
 */
export async function setUpWizard(p) {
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
  return words.join(" ");
}

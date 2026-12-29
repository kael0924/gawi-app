// Smoke test for a deployed Gawi (preview or production). Needs only the URL: no database access, no mail
// outbox. It signs up a throwaway account, uses the app through the browser and the API, checks the security
// headers and the reminders endpoint, and deletes the account again.
//
//   SMOKE_URL=https://gawi.example node e2e/smoke.mjs
//   CRON_SECRET=...     also check that the reminders endpoint runs with the secret
//   SMOKE_INSECURE=1    accept a self-signed certificate (local HTTPS rehearsal only)
//   SMOKE_BYPASS=...    Vercel "Protection Bypass for Automation" secret, for a preview behind Vercel's sign-in wall
//   SMOKE_HEADED=1      watch it
//   SMOKE_SHOTS=dir     save a screenshot there when a page check fails
import { chromium, request } from "@playwright/test";

const BASE = process.env.SMOKE_URL?.replace(/\/$/, "");
if (!BASE) {
  console.error("Set SMOKE_URL, e.g. SMOKE_URL=https://gawi.example node e2e/smoke.mjs");
  process.exit(2);
}
const insecure = process.env.SMOKE_INSECURE === "1";
// Resend's test inbox: accepted and "delivered" without emailing anyone (example.com is rejected by Resend).
const email = `delivered+smoke-${Date.now()}@resend.dev`;
const password = `smoke-${crypto.randomUUID()}`;
const results = [];
// Playwright errors carry a call log that can list request headers: keep only the first part, and blank out the
// secrets (bypass token, cron secret) and the throwaway password wherever they appear.
const secrets = [process.env.SMOKE_BYPASS, process.env.CRON_SECRET, password].filter(Boolean);
const redact = (text) => {
  let t = String(text).split("Call log:")[0].trim().slice(0, 300);
  for (const s of secrets) t = t.split(s).join("[redacted]");
  return t;
};
const ok = (name, pass, detail = "") => {
  results.push({ name, pass });
  console.log(`${pass ? "PASS" : "FAIL"}  ${name}${detail ? `  (${redact(detail)})` : ""}`);
};

// Sent on every request; the browser also gets the bypass as a cookie on its first page.
const bypass = process.env.SMOKE_BYPASS
  ? { "x-vercel-protection-bypass": process.env.SMOKE_BYPASS, "x-vercel-set-bypass-cookie": "samesitenone" }
  : {};
const api = await request.newContext({
  baseURL: BASE,
  ignoreHTTPSErrors: insecure,
  extraHTTPHeaders: { Origin: BASE, ...bypass },
});
const browser = await chromium.launch({ channel: "chrome", headless: process.env.SMOKE_HEADED !== "1" });
let signedUp = false;
try {
  // Pages and headers
  const home = await api.get("/sign-in");
  const h = home.headers();
  ok("sign-in page loads", home.status() === 200, String(home.status()));
  ok("CSP header", (h["content-security-policy"] ?? "").includes("frame-ancestors 'none'"));
  ok("HSTS header", (h["strict-transport-security"] ?? "").includes("max-age="));
  ok("no X-Powered-By", !h["x-powered-by"]);

  // Account
  const su = await api.post("/api/auth/sign-up/email", { data: { name: "Smoke Test", email, password } });
  signedUp = su.ok();
  ok("sign up", su.ok(), String(su.status()));
  const cookies = (await api.storageState()).cookies.map((c) => c.name);
  ok(
    "secure session cookie",
    cookies.some((n) => n.startsWith("__Secure-")),
    cookies.join(", "),
  );

  const me = await api.get("/api/me");
  const meBody = me.ok() ? await me.json() : null;
  const ws = meBody?.workspaces?.[0]?.id;
  ok("API answers for the signed-in user", me.ok() && !!ws, String(me.status()));

  // New accounts start on the welcome steps; "Skip for now" saves only this, so the app pages open.
  const skip = await api.patch("/api/me/preferences", { data: { onboarded: true } });
  ok("skip the welcome steps", skip.ok(), String(skip.status()));

  // Writes through the API reach the database
  const title = `Smoke task ${Date.now()}`;
  const t = await api.post(`/api/w/${ws}/tasks`, { data: { title } });
  ok("create a task", t.status() === 201, String(t.status()));

  // The browser sees it
  const ctx = await browser.newContext({
    ignoreHTTPSErrors: insecure,
    storageState: await api.storageState(),
    extraHTTPHeaders: bypass,
  });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(`${BASE}/tasks`);
  // A task with no date lands in the Inbox.
  await page
    .getByRole("button", { name: /^Inbox/ })
    .first()
    .click();
  const seen = await page
    .getByText(title)
    .first()
    .waitFor({ timeout: 20_000 })
    .then(
      () => true,
      () => false,
    );
  ok("Tasks page shows the new task", seen);
  if (!seen && process.env.SMOKE_SHOTS) await page.screenshot({ path: `${process.env.SMOKE_SHOTS}/smoke-tasks.png` });
  await page.goto(`${BASE}/forgot-password`);
  ok("forgot-password page", await page.getByRole("heading", { name: "Reset your password" }).isVisible());
  ok("no page errors", errors.length === 0, errors.join(" | "));
  await ctx.close();

  // Password reset request answers the same for any email
  const pr = await api.post("/api/auth/request-password-reset", { data: { email, redirectTo: "/reset-password" } });
  ok("password reset request", pr.ok(), String(pr.status()));

  // Cross-site writes are refused
  const csrf = await api.post(`/api/w/${ws}/tasks`, {
    data: { title: "should not exist" },
    headers: { Origin: "https://evil.example", "Sec-Fetch-Site": "cross-site" },
  });
  ok("cross-site write refused", csrf.status() === 403, String(csrf.status()));

  // Reminders endpoint: hidden without the secret, runs with it
  const anon = await api.post("/api/internal/reminders/run");
  ok("reminders endpoint hidden without secret", anon.status() === 404, String(anon.status()));
  if (process.env.CRON_SECRET) {
    const run = await api.post("/api/internal/reminders/run", {
      headers: { Authorization: `Bearer ${process.env.CRON_SECRET}` },
    });
    ok("reminders run with the secret", run.ok(), String(run.status()));
  }
} catch (e) {
  ok("no unexpected error", false, e instanceof Error ? e.message : String(e));
} finally {
  if (signedUp) {
    try {
      const del = await api.post("/api/me/delete", { data: { password } });
      ok("delete the smoke account", del.ok(), String(del.status()));
    } catch (e) {
      ok("delete the smoke account", false, e instanceof Error ? e.message : String(e));
    }
  }
  await browser.close();
  await api.dispose();
}

const failed = results.filter((r) => !r.pass).length;
console.log(`\n${results.length - failed} of ${results.length} passed`);
process.exit(failed ? 1 : 0);

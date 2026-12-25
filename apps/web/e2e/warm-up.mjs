// The dev server compiles each route on its first visit; a spec that clicks before that finishes clicks a
// page that isn't interactive yet. Load every route once, one at a time, before any spec starts.
import { chromium } from "@playwright/test";
import { BASE } from "./support.mjs";

const ROUTES = [
  "/sign-in",
  "/sign-up",
  "/two-factor",
  "/today",
  "/progress",
  "/review",
  "/review/compare",
  "/trackers",
  "/food",
  "/goals",
  "/tasks",
  "/calendar",
  "/money",
  "/notes",
  "/diary",
  "/settings",
  "/settings/profile",
  "/settings/appearance",
  "/settings/game",
  "/settings/notifications",
  "/settings/workspaces",
  "/settings/security",
  "/settings/data",
  "/invite/00000000-0000-0000-0000-000000000000",
  "/no-such-page",
];

export default async function warmUp() {
  const b = await chromium.launch({ channel: "chrome" });
  const p = await b.newPage();
  const email = `warm-${Date.now()}@example.com`;
  try {
    // Signed out: auth pages. Then sign up so the app pages compile too (they redirect when signed out).
    for (const r of ROUTES.slice(0, 3)) await p.goto(`${BASE}${r}`, { waitUntil: "networkidle", timeout: 180_000 });
    await p.goto(`${BASE}/sign-up`, { waitUntil: "networkidle" });
    await p.fill("#name", "Warm Up");
    await p.fill("#email", email);
    await p.fill("#password", "correct-horse-1");
    await p.click("button[type=submit]");
    await p.waitForURL("**/today", { timeout: 180_000 });
    for (const r of ROUTES.slice(3)) await p.goto(`${BASE}${r}`, { waitUntil: "networkidle", timeout: 180_000 });
  } finally {
    await b.close();
  }
}

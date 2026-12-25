// UX audit: visits every page as the demo user (pnpm db:seed) at desktop and phone width, light and dark, and
// records a screenshot, an axe accessibility scan and a few measured checks per page. Not part of `pnpm e2e`.
// Run: E2E_BASE_URL=http://localhost:3100 node e2e/ux-audit.mjs [outDir]
import { mkdirSync, writeFileSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { BASE, launch } from "./support.mjs";

const OUT = process.argv[2] ?? new URL("../test-results/ux", import.meta.url).pathname;
mkdirSync(OUT, { recursive: true });
const STATIC = [
  "/today",
  "/progress",
  "/review",
  "/review/compare",
  "/trackers",
  "/food",
  "/food/week",
  "/goals",
  "/goals/timeline",
  "/tasks",
  "/calendar",
  "/notes",
  "/diary",
  "/money",
  "/money/transactions",
  "/money/budgets",
  "/money/bills",
  "/money/savings",
  "/settings",
  "/settings/profile",
  "/settings/appearance",
  "/settings/game",
  "/settings/notifications",
  "/settings/workspaces",
  "/settings/security",
  "/settings/data",
];
const DETAIL = { "/trackers": "/trackers/", "/goals": "/goals/", "/notes": "/notes/", "/diary": "/diary/" };
const SIZES = { desktop: { width: 1440, height: 900 }, phone: { width: 390, height: 844 } };

const b = await launch();
const report = [];

async function signIn(ctx) {
  const p = await ctx.newPage();
  await p.goto(`${BASE}/sign-in`);
  await p.fill("#email", "mika@example.com");
  await p.fill("#password", "gawi-demo-2026");
  await p.click("button[type=submit]");
  await p.waitForURL("**/today");
  return p;
}

/** Measured checks the screenshot alone won't show. */
const measure =
  () =>
  ({ phone }) => {
    const vis = (el) => {
      const r = el.getBoundingClientRect();
      const s = getComputedStyle(el);
      return r.width > 0 && r.height > 0 && s.visibility !== "hidden" && s.display !== "none";
    };
    const label = (el) =>
      (el.getAttribute("aria-label") || el.textContent || el.getAttribute("title") || el.tagName).trim().slice(0, 40);
    const small = [];
    if (phone)
      // Buttons and form controls. Text links are left to axe's target-size rule, which applies WCAG's spacing
      // exception (a small link with room around it passes).
      for (const el of document.querySelectorAll(
        "button, [role=button], [role=switch], [role=checkbox], input:not([type=hidden]), select",
      )) {
        if (!vis(el)) continue;
        // Hidden form inputs that components render alongside a control take no taps.
        if (getComputedStyle(el).pointerEvents === "none" || el.closest("[aria-hidden=true]")) continue;
        const r = el.getBoundingClientRect();
        if (!(r.width < 24 || r.height < 24)) continue;
        // What a finger hits counts, including an invisible ::after tap area: 12 px out from the centre in every
        // direction must still land on the control (WCAG 2.2 target size, 24 px).
        el.scrollIntoView({ block: "center", inline: "nearest" });
        const box = el.getBoundingClientRect();
        // Off-canvas (a closed drawer): not something a finger can reach right now.
        if (box.right < 0 || box.left > window.innerWidth) continue;
        const cx = box.left + box.width / 2;
        const cy = box.top + box.height / 2;
        const hits = [
          [cx - 11, cy],
          [cx + 11, cy],
          [cx, cy - 11],
          [cx, cy + 11],
        ].every(([x, y]) => {
          const h = document.elementFromPoint(x, y);
          return h && (h === el || el.contains(h) || (h.contains(el) && h.closest("label") === h));
        });
        if (!hits) small.push(`${label(el)} ${Math.round(r.width)}x${Math.round(r.height)}`);
      }
    const tiny = new Set();
    for (const el of document.querySelectorAll("body *")) {
      if (!el.childNodes.length || ![...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) continue;
      if (!vis(el)) continue;
      const fs = Number.parseFloat(getComputedStyle(el).fontSize);
      if (fs < 12) tiny.add(`${fs}px "${el.textContent.trim().slice(0, 30)}"`);
    }
    return {
      overflowX: document.documentElement.scrollWidth - window.innerWidth,
      smallTargets: small.slice(0, 15),
      smallTargetCount: small.length,
      tinyText: [...tiny].slice(0, 10),
      height: document.documentElement.scrollHeight,
    };
  };

for (const [size, viewport] of Object.entries(SIZES)) {
  for (const scheme of ["light", "dark"]) {
    const ctx = await b.newContext({ viewport, colorScheme: scheme });
    const p = await signIn(ctx);
    const errs = [];
    p.on("console", (m) => m.type() === "error" && errs.push(m.text().slice(0, 160)));
    p.on("pageerror", (e) => errs.push(`pageerror ${e.message.slice(0, 160)}`));
    // The account's theme decides the scheme; set it to match this pass.
    await p.evaluate(
      (theme) =>
        fetch("/api/me/preferences", {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ theme }),
        }),
      scheme,
    );
    const routes = [...STATIC];
    for (const [list, prefix] of Object.entries(DETAIL)) {
      await p.goto(`${BASE}${list}`);
      await p.waitForLoadState("networkidle");
      const href = await p
        .locator(`main a[href^='${prefix}']`)
        .first()
        .getAttribute("href", { timeout: 5000 })
        .catch(() => null);
      if (href && href !== list) routes.push(href);
    }
    for (const route of routes) {
      errs.length = 0;
      await p.goto(`${BASE}${route}`);
      await p.waitForLoadState("networkidle");
      await p.waitForTimeout(600);
      const name = `${size}-${scheme}-${route.slice(1).replace(/\//g, "_") || "root"}`;
      await p.screenshot({ path: `${OUT}/${name}.png`, fullPage: true });
      const m = await p.evaluate(measure(), { phone: size === "phone" });
      // The tap-target check scrolls; axe judges the page as it first appears.
      await p.evaluate(() => window.scrollTo(0, 0));
      let axe = [];
      if (scheme === "light" || route === "/today") {
        const r = await new AxeBuilder({ page: p }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
        axe = r.violations.map((v) => ({
          id: v.id,
          impact: v.impact,
          n: v.nodes.length,
          help: v.help,
          sample: v.nodes
            .slice(0, 3)
            .map((n) =>
              `${n.target.join(" ")} :: ${(n.failureSummary || "").split("\n")[1]?.trim() ?? ""}`.slice(0, 220),
            ),
        }));
      }
      report.push({ size, scheme, route, ...m, axe, errors: [...errs] });
      console.log(
        name,
        `overflow=${m.overflowX}`,
        `small=${m.smallTargetCount}`,
        `axe=${axe.length}`,
        errs.length ? `ERR ${errs[0]}` : "",
      );
    }
    await ctx.close();
  }
}
// Put Mika's theme back to System.
{
  const ctx = await b.newContext();
  const p = await signIn(ctx);
  await p.evaluate(() =>
    fetch("/api/me/preferences", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: '{"theme":"system"}',
    }),
  );
  await ctx.close();
}
writeFileSync(`${OUT}/report.json`, JSON.stringify(report, null, 2));
await b.close();

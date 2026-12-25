# Builder brief — Gawi design proposal, Direction A (clean + subtle game)

You are building one or two **screen pages** of a static HTML/CSS/JS design proposal for **Gawi**, a personal management app (habits, health trackers, food, money, tasks, calendar, notes, diary). The direction is decided: **clean and professional like shadcn/ui and Resend, with a small, quiet game layer** (XP, levels, streaks, quests, badges). Read `docs/PLAN.md` sections 7 and 8 for the product rules. Work ONLY in your own page files.

## Paths
- Proposal folder: `/Users/kyleisaacmendoza/Documents/github/personal-management-app/docs/design/gawi-proposal/`
- **Reference page (copy its structure exactly): `today.html`.** Read it fully before writing anything.
- Shared files you must use but NEVER edit: `clean.css` (tokens + kit), `cshell.js` (app shell), `common.js` (proposal chrome + PX helpers), `site-pages.js`, `icons-lucide.js`, `lib/mx.js`, `lib/mx.css`, `chrome.css`. If you think a shared file needs a change, say so in your report instead.
- Checks: `/private/tmp/claude-501/s/429026588886/scratchpad/checks/` (Playwright is installed there; run node from that folder).

## Page skeleton (same as today.html)
- `<head>`: charset, viewport, `<title>X · Gawi design proposal</title>`, a `<meta name="claude:search" content="…">` describing the page, then `lib/mx.css`, `chrome.css`, `clean.css`, then a `<style>` block with **your page CSS, every class prefixed with your page id** (e.g. `.tr-`, `.mo-`).
- `<body data-page="<id>" data-notype="1">` where `<id>` matches site-pages.js (`progress, review, trackers, food, tasks, calendar, money, notes, diary, settings, foundations`).
- `.px-intro` (h2 + one short plain-English paragraph), `.subnav` with links to each section, then one or more `<section class="cmp" id="…">` each with: `h3`, `p.lead` (what to try), `.viewrow` + empty `[role=tablist]`, `.cmp-grid > .cmp-col.pro > .frame.resp`, `p.sample` ("All sample data is invented for this proposal."), and `.why` with two boxes: **"Why it looks like this"** and **"How to build it"** (exact shadcn components, Radix, TanStack Query endpoints, routes under `apps/web/app/w/[ws]/…`).
- Scripts in this order: `site-pages.js`, `icons-lucide.js`, `common.js`, `cshell.js`, your inline script, then `lib/mx.js` LAST.
- Each section: `const vr = PX.viewRow(sec, [{id,label},…], render)`; `render(viewId, frame)` sets `frame.innerHTML = GawiShell.html({ active: '<id>', crumb: '…', body })` then `GawiShell.bind(frame, { rerender })`. Use event delegation on the frame for your controls.

## Shell + helpers (cshell.js / common.js)
- `GawiShell.L('icon-name', 'ic'|'ic sm'|'ic lg')` Lucide icon. Available names are the keys of `window.LUCIDE` in `icons-lucide.js` — check before using one; don't invent names.
- `GawiShell.bar(pct, 'var(--d-water)')` progress bar. `GawiShell.float(frame, el, '+10 XP')`.
- `GawiShell.dialog(frame, { title, desc, body, footer, wide })` → modal on desktop, bottom sheet on phone. Buttons with `data-x="close"` close it. `GawiShell.menu(frame, anchorEl, innerHtml, width)` → dropdown (use `.mi` items, `.lbl`, `hr`). `GawiShell.close(frame)`.
- `GawiShell.state` = { ws, level, xp, next, streak }; `GawiShell.isPersonal()`.
- `PX.toast(msg, frame, { label, onClick })` (Sonner), `PX.celebrate(frame, { big })` (confetti — only for real goal/quest/level moments), `PX.peso(centavos, wholeOnly)`, `PX.num(n)`, `PX.isPhone()`.
- **Live components (real libraries, auto-mounted by lib/mx.js):** any `<select class="input">` inside the frame becomes a Radix Select automatically. `<div data-mx="institution"></div>` = searchable PH banks/e-wallets combobox (cmdk). `<div data-mx="date" data-value="2026-12-25"></div>` = date picker (react-day-picker). `<div data-mx="accent"></div>` = accent colour picker with contrast check (settings only). Use these instead of hand-made dropdowns/date pickers.

## Kit classes (clean.css) — use these, don't restyle them
`card`, `card-h` (h3 + p), `card-b`, `btn` (+ `primary`, `ghost`, `sm`, `icon`, `xp`), `badge` (+ `ok`, `warn`, `xp`, `solid`), `progress`, `check` (checkbox), `switch`, `seg` (toggle group, `aria-pressed`), `tabs` (`aria-selected`), `input` (wrap or on input/select/textarea), `field` (label + control + `.help`/`.err`), `tbl` (table; `.r` right-align), `row` (list row), `mono-chip` (2-letter monogram), `empty` (`.ei` icon + `b` + text), `alert` (+ `warn`, `err`, `ok`), `toolbar` (+ `.grow`), `ph` (page header: h1 + p, actions right), `sk` (skeleton), `num` (Geist Mono tabular figures), `muted`, `only-desktop`, `only-phone`, `menu`/`mi`. Tokens: `--bg --card --muted --hover --fg --fg-2 --mf --border --input --primary --on-primary --accent --ok --warn --danger --xp --streak`, module colours `--d-water --d-food --d-money --d-sleep --d-habit --d-task`. Page CSS uses `var(--…)` only, never raw hex.

## Design rules (non-negotiable)
- Looks like shadcn/ui + Resend: neutral zinc, 1px borders, small radius, generous but tidy spacing, Geist. **Light AND dark must both look right** (toggle Theme in the proposal top bar).
- **Never**: gradients, purple/indigo/violet, glassmorphism, sparkle/star icons, emoji anywhere (UI, sample data, your report), decorative icon-per-card, fake logos (institutions use `mono-chip` monograms).
- Colour only carries meaning (module data, status, amber = XP). Game layer stays small: XP badges, a Claim button, streak flame badge. **Money is never gamified** beyond "+XP for logging".
- **Every control works**: each button/link/tab/menu item opens a designed view, dialog, menu, toast or state change. No dead controls. Links to other screens use real `<a href="other.html">`.
- **Phone is designed, not shrunk**: tables become card lists, side-by-side becomes stacked, dialogs become sheets (GawiShell.dialog does that), toolbars wrap, nothing overflows sideways at 390px.
- Each section needs its **important states as View tabs**: main/populated, empty, loading (skeleton), plus error or edge states where they matter, and Household workspace where the module differs (health/food/diary are personal-only: show a clear "Personal only" state if the user is in Household).
- Copy: plain English, sentence case, specific numbers, Filipino context (₱, GCash, Maya, BDO, Meralco, Pag-IBIG, adobo, sinigang). Persona: Mika Santos (mika@example.com), shares Household with Paolo. Today is Friday, December 25, 2026. Amounts via `PX.peso(centavos)`.

## Verify before reporting (required)
From the checks folder:
1. `node check.mjs <proposalDir> <page>.html desktop` and `... phone` → must print no errors and overflow 0.
2. `node shot.mjs <proposalDir> <page>.html /private/tmp/claude-501/s/429026588886/scratchpad/<page>-<view>-<device>-<theme>.png <desktop|phone> a <light|dark> <viewId> <sectionId>` for every view at desktop light, plus phone and dark for the main views. **Open the PNGs with the Read tool and look at them**; fix anything cramped, clipped, overlapping, unreadable in dark, or generic-looking. Re-run until clean.
3. `node sweep.mjs <proposalDir> <page>.html` → fix any dead controls it reports.

## Report (keep it short, no emoji)
Files written; sections and their views; live components used; check results (errors/overflow per device); anything you could not do or think a shared file needs; any product question you hit.

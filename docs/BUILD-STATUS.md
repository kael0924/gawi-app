# Gawi build status

Live checklist for Phase 1b and 1c. Update it as each piece lands so any session can pick up from here.
Design reference for every screen: `docs/design/gawi-proposal/` (views listed in `docs/design/gawi-ux-review.md`).

**Definition of done for a module:** API integration tests pass (including a cross-workspace test, and `personalOnly` where it applies),
`pnpm typecheck`, `pnpm lint` and `pnpm build` pass, and a signed-in smoke test shows zero console errors on desktop and phone.
Full browser e2e and design polish come after 1c (requested 2026-12-25).

Branch: `feat/phase-1b` (from `feat/foundation`).

## Shared layer
- [x] API pattern: shared Zod schemas (`packages/validation`), `@hono/zod-validator` (`lib/validate.ts`), typed Hono client in web (`lib/client.ts`, `call()`)
- [x] `localDate` helper (`lib/dates.ts`; sleep counts toward the wake day) with tests
- [x] XP ledger service (`lib/xp.ts`): idempotent per source, reversible; levels and streaks. Rest days still to do
- [x] Recurrence (rrule) helper (`lib/recurrence.ts`) + quick-add parser (`@gawi/validation` `parseQuickAdd`, English + a few Filipino words)
- [x] Workspace scoping: every service query filters by `ctx.workspaceId` (`lib/ctx.ts`); cross-workspace tests per module
- [ ] Local demo data seed for Mika (idempotent, local only)

## Phase 1b modules (dependency order)
- [x] Trackers (2026-12-25): presets (water, weight, sleep, exercise, habits), custom trackers, skills (rating 1-10), entries, goals, streaks, then vs now, charts. Web: `/trackers`, `/trackers/[id]`; HUD shows real XP. Not yet: sleep bed/wake times, rest days, reordering
- [x] Today + Quick log (2026-12-25): one `GET /today` call; number cards (tracker today vs goal, change from yesterday, quick add, calories card), year goals with next step, tasks due (ticked ones stay), habits check-in, mood check-in saved to the diary, bills in the next 7 days, level and streak chip; shared workspaces show tasks, bills and goals only; refreshed after any save. Quick log from the header, tab bar and anywhere: trackers, food, expense, task, diary. Confetti when a daily goal is met.
- [x] Tasks (2026-12-25): lists, due date/time, priority, steps, notes, repeat (next one made on completion, undo removes it), assignee in shared workspaces, Today/Upcoming/Inbox/Completed/per-list, board, search, quick add, +10 XP. Not yet: reminders, drag to reorder, activity log
- [x] Notes (2026-12-25): Tiptap editor (headings, lists, checklists, quote, code, links), autosave, tags (rename/merge/delete), full-text search, sort, pin, 4 templates, Markdown export, last-edited-by in shared workspaces, phone full-screen editor. Content sanitised server-side. Not yet: move note to another workspace, images, version history
- [x] Security pass (2026-12-25): rate limits, CSRF, headers, session/password rules, XP anti-farming. See docs/SECURITY.md
- [x] Diary (2026-12-25): one entry per day (mood words Rough–Great, text, prompt, tags), +10 XP for today only (removed if emptied), backfill without XP, facts from the day (tracker totals, tasks done), month calendar with mood counts, search, On this day; personal workspace only. Not yet: app lock (phone app), timeline view, money facts (after Money)
- [x] Money, part 1 (2026-12-25): accounts (cash, e-wallet, bank, savings, credit card, BNPL, loan as liability; institution picker, labels only), transactions (expense/income/transfer, card payments are transfers and never spending; soft delete with Undo; filters in the URL; cursor paging), default categories, monthly budgets (over shown in words), overview (net worth, spending vs last month to date, by category, recent), shared workspaces record who paid and net an even split; integer centavos; +5 XP per entry, max 5 a day
- [x] Money, part 2 (2026-12-25): recurring bills (usual amount; mark paid asks the real amount and writes the expense, moves to next due date; skip; undo puts the due date back), loans (annuity schedule in centavos, last payment absorbs the remainder, tested; each instalment one expense), debts between people (part payments; money through an account moves its balance but never counts as income or spending), savings goals (follow a linked account or manual add/take out; monthly amount needed), Upcoming card on the overview. Not yet: daily/monthly/yearly reports (go with the Review page), bill reminders (with Reminders)
- [x] Food, part 1 (2026-12-25): 141 foods from USDA FoodData Central SR Legacy (public domain, CC0), built by script from the dataset (packages/db/data/usda/build.py), never typed; portions only from USDA's measured gram weights, plus grams. Search, log by meal, server-side totals, calorie and macro goals (over goal is a plain amber fact), custom foods (labelled My food, private, in servings, unknown macros stay unknown), edit/remove with Undo, copy yesterday, +5 XP per log (5 a day). Each log keeps a snapshot so editing a food never rewrites past days.
- [x] Food, part 2 (2026-12-25): week view (calories per day against the goal, striped when over, average of finished days only, most logged foods with Log again), saved meals (save a day's meal, add it in one tap, one XP award), barcode lookup through Open Food Facts (digits only, fixed host, 6 s timeout, 20 lookups a minute per user, cached as its own rows, labelled and linked, ODbL credit on every Food page). Camera scanning comes with the Expo app; on the web you type the number.
- [ ] Food, later: Filipino dishes (adobo, sinigang) need FNRI PhilFCT permission or a citable recipe source, not guessed recipes. Calorie-goal XP deferred (a "stay under" goal can't be judged mid-day). Set OFF_USER_AGENT to "Gawi/1.0 (your contact email)" before launch, as Open Food Facts asks
- [x] Year goals (2026-12-25): goals with a checklist of steps (manual, or linked to a tracker, skill or savings goal so they tick themselves; latest-value trackers compare the latest value with the tracker's direction, sum trackers count the total since the goal started; a reached milestone stays ticked). Sizes with suggestion, +20 XP a step, finishing bonus by size, taken back on untick (any day) or delete. Fairness rules chosen here, not in the plan: Medium needs 3+ steps and Big 5+, the bonus waits until the goal is a week old, up to 20 steps and 25 goals a year; dropping keeps XP, deleting takes it back. Pause, drop, resume (neutral). Works in shared workspaces (savings links only; XP to whoever ticks, auto ticks to the creator; delete for creator or admin). Web: /goals (year switch, done, paused and dropped), /goals/[id] (steps, why, progress, activity), /goals/timeline (CSS grid), confetti on finishing (reduced motion respected).
- [ ] Goals, later: a Settings switch for celebrations, drag to reorder (Move up/down for now)
- [x] Status pictures: habit-grid SVGs (`StatusArt`, `StatusPanel`) for empty states, the 404 page, the app error page, an offline notice, "personal only" and "goal isn't here"
- [x] Calendar (2026-12-25): month, week (time grid, overlaps side by side) and agenda views; events (all-day, multi-day up to 31 days, timed, repeating, location, notes; delete one day of a repeat or all); tasks with due dates (mark done from the calendar), repeating tasks' next dates, bill due dates and loan payments on one feed; shape markers (circle event, square task, diamond bill/loan); phone opens on Agenda, month shows markers with the day's list, week becomes a day strip; personal and shared workspaces (viewers read only)
- [ ] Calendar, later: Google Calendar push (needs Google OAuth approval), drag to move events, editing a single day of a repeat (now: the whole series, or remove that day)
- [x] Progress (2026-12-25): /progress with level ring, streak and longest streak, XP this year, active days, best day, last 14 days of XP, full-year activity grid (Monday rows, quartile shades, year switch), How XP works, 14 badges worked out from the XP ledger (kept for good once earned, dated the day they were reached, locked ones show progress), year goals. Confetti on level up.
- [ ] Progress, later: +25 XP per 7-day streak milestone and rest days (PLAN §7, not awarded yet), level-up dialog
- [x] Year in review (2026-12-25): /review for a year (?year) or month (?month): up to four headline changes (a measure, a skill, savings rate, longest streak), then trackers (start to now, best month), skills, habits (kept, longest streak), money (income, spending, saved, savings rate, top categories), tasks by month or week, diary moods, game (XP, level, badges earned) and year goals. Measures start from where you stood going in; week averages need 14 logged days so windows never overlap. Not enough data under 14 logged days. /review/compare with presets and custom dates: Good / Worse / Same (under 1%) / No data, judged by each goal's direction, money per month. Shared workspaces show money, tasks and goals only.
- [ ] Review, later: Share as image (server-rendered, amounts hidden by default), saved snapshot of a finished year
- [ ] Reminders (web notifications), Settings (profile, timezone, appearance, game, notifications, workspaces & members, security, data)
- [ ] Shared workspaces: create, switch, invite (email stubbed)

## Phase 1c (needs decisions: AI provider, speech-to-text provider, API key)
- [ ] Natural-language / voice Quick log (Taglish), confirm before save
- [ ] AI calorie estimate matched to food data
- [ ] Receipt scanning
- [ ] Per-user AI usage limits

## Stubbed until cloud setup is approved
Email (verification, reset, invites), Google Calendar push, push notifications, Blob storage for photos/audio.

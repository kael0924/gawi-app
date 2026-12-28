# Gawi — Product & Architecture Plan

> Decisions agreed in the planning (grill) session, 2026-12-25.
> "Gawi" (Filipino: habit, practice) — a personal management app that helps people stay consistent:
> water, calories, weight, sleep, exercise, habits, money, tasks, notes, diary and calendar.

## 1. Phases

| Phase | Goal |
|---|---|
| **1a — Foundation** | Monorepo, CI, local Postgres, Drizzle schema/migrations, Better Auth, workspaces + roles, app shell, themes, settings/timezone, admin console basics, seeded demo + admin accounts |
| **1b — Core modules (manual entry done well)** | Tracker engine (presets + custom trackers), nutrition, finance ledger, tasks, notes, diary, in-app calendar, Today dashboard, web notifications, push to Google Calendar (late 1b or 1c) |
| **1c — AI layer** | Voice / natural-language "Quick log" (Taglish-aware, confirm before save), AI calorie estimation (matched to food data), receipt scanning, per-user AI usage limits |
| **2 — Public readiness** | Postgres RLS, legal/privacy pages, data export/delete (PH Data Privacy Act), abuse & rate limits, monitoring, Google OAuth app verification, read Google events into app, Expo app + Firebase Cloud Messaging push, split & settle-up |
| **3 — Polish & launch** | Multi-currency, Filipino translation, full two-way calendar sync (only if needed), domain/trademark, launch |

## 2. Platforms
- Web first (Next.js), installable; browser notifications.
- Expo (React Native) mobile app later; push via Firebase Cloud Messaging.
- Mac desktop app (`apps/desktop`, decided 2026-12-27): Electron shell that loads the live site in its own window; ad-hoc signed until there is an Apple Developer ID. Windows later.
- Share API, types, validation, tokens and logic with Expo — **not** UI components.

## 3. Monorepo
```
apps/web      Next.js (App Router) — user app
apps/admin    Next.js — admin console (separate subdomain, admin 2FA required)
apps/api      Hono (TypeScript)
apps/mobile   Expo (later)
packages/     validation (Zod), types, db (Drizzle), ui, tokens, config, i18n messages
```
pnpm workspaces + Turborepo.

## 4. Tech stack
| Layer | Choice |
|---|---|
| API | Hono + `@hono/zod-openapi`, typed Hono client; module folders: routes / service / repository / schema |
| DB | PostgreSQL + Drizzle ORM (drizzle-zod for shared schemas) |
| Auth | Better Auth (email+password, verification, reset, Google, organizations plugin → workspaces, admin plugin, 2FA, rate limiting, Expo client later); httpOnly cookie sessions; CSRF + CORS allowlist |
| Web UI | Next.js 16 (Cache Components), Tailwind CSS v4, shadcn/ui (Radix, "Nova" preset), TanStack Query, React Hook Form + Zod, Recharts, Lucide icons and Geist fonts (changed from Phosphor on 2026-12-25 to match the approved design), Motion (functional only) |
| i18n | English, with translation files from day one (`next-intl`); Filipino in Phase 3 |
| AI | AI SDK, provider-agnostic; structured output constrained by shared Zod schemas. Provider chosen in 1c |
| Hosting | Vercel (web, admin, API) + Neon Postgres, Singapore region; Upstash Redis (rate limits); Vercel Blob (audio/photos); Vercel Schedules/Queues behind an internal `jobs` interface. Phase 1 runs locally (Docker Postgres). No cloud provisioning without explicit approval |
| Quality | TypeScript strict, Biome, Vitest (unit + integration w/ real Postgres), Playwright (key E2E flows), GitHub Actions, Dependabot, secret scanning, Zod-validated env |
| Repo | Private GitHub repo (personal account or org — confirm at creation time) |

### Reuse before building
Use existing components/libraries for anything generic: shadcn Select/DropdownMenu/Combobox/Command (cmdk), TanStack Table (+ server pagination), nuqs (URL state), TanStack Virtual, react-day-picker, FullCalendar or Schedule-X (compare), rrule, date-fns + @date-fns/tz, Tiptap, Sonner, Vaul, react-colorful, dnd-kit, React Email + Resend, Hono rate-limit middleware, MediaRecorder.
Build ourselves only: tracker engine, loan amortisation (tested), domain logic.

## 5. Tenancy & security
- **Workspaces**: every user gets a private personal workspace on signup; can create shared workspaces and invite members (roles: owner, admin, member, viewer).
- Every tenant table has `workspace_id` + `created_by`.
- Health trackers, nutrition and diary are **personal-workspace only**. Notes, tasks, finance may live in shared workspaces.
- User-level: themes, preferences, timezone. Workspace-level: categories.
- Enforcement: API membership/role middleware → repository requires `workspaceId` → Postgres RLS (Phase 2).
- Admins see metadata, **not** diary/notes/financial content. All admin actions audit-logged.
- Timestamps UTC; per-user timezone; `local_date` computed per entry.

## 6. Admin console
Users (suspend/delete), system default categories, tracker presets, food database curation, financial institution list, feature flags, AI usage & limits, announcements, audit log. A CMS (marketing/help content) only if needed in Phase 3.

## 7. Domain design

### Tracker engine (shared)
- `tracker_definitions` (system presets with `workspace_id NULL`, or user-defined): value_type, unit, aggregation (sum/avg/latest/max/boolean), goal value/direction/period, schedule (rrule), input_config.
- `tracker_entries`: value, occurred_at, local_date, ended_at, details (jsonb, Zod-validated per tracker type), source (manual/voice/ai/import).
- Presets: Water (3000 ml/day, sum, quick-add), Weight (latest, 7-day moving avg), Sleep (time range, counts toward wake day), Exercise (minutes, daily or weekly goal), Habits (boolean, schedule-aware streaks, unlimited). **Custom trackers in Phase 1.**
- Goals, streaks, reminders, charts, export implemented once.
- **Skills & ratings** (added 2026-12-25): tracker type `rating` with a 1–10 scale for self-rated skills and areas (e.g. Coding, Cooking, English, Fitness). Optional note per rating ("why"), optional target rating, typically logged monthly. Same history, charts and comparisons as any tracker.
- **Then vs now comparison** (added 2026-12-25): every tracker detail compares a baseline to the current value (first entry, start of year or any picked date), showing the change in units and percent with the direction judged against the goal (weight 110 → 90 kg is good when the goal is to lose). It is computed from existing entries, with no extra storage. Period presets: this month vs last month, this year vs last year, custom range.

### Year in review (added 2026-12-25)
- A **Review** page per year (and per month): headline changes per tracker (start → end, best month, streak records), skills progress (start → end rating for every skill), habits (days kept, longest streak), money (income, spending, savings rate, debts paid off, biggest categories), tasks done, diary mood distribution, XP earned and badges.
- Available any time for the year so far, plus a finished review each January 1 (notification). Shareable as an image with amounts hidden by default.
- Computed by a scheduled job into a cached `period_reviews` snapshot (recomputed on demand), so it loads fast and survives later edits to entries.
- **Money amounts** (decided 2026-12-25): shown on screen in the review; hidden by default only in the shareable image, with a switch to show them.

### Recurrence engine (shared)
rrule-based; powers bills, loan installments, recurring tasks, habit schedules, calendar events, reminders.

### Finance (accounts-based ledger)
- Accounts (cash, e-wallet, bank, credit card/BNPL as liability), transactions (income/expense/transfer), categories + sub-categories, monthly budgets, recurring bills (create upcoming items to confirm), loans with amortisation schedules, person-to-person debts with partial payments, savings goals, daily/monthly/yearly reports.
- Integer centavos (`bigint`) + `currency` column (default `PHP`).
- Transfers and credit card payments never count as spending. Shared workspaces record who paid.
- **Financial institutions**: admin-managed searchable list (banks, digital banks, e-wallets, card issuers, BNPL, government), seeded from BSP lists + InstaPay/PESONet participants; aliases; "Other" free text; monogram display (no logos). Labels only — no bank connections.
- Out of Phase 1: bank/e-wallet sync, investments.
- **Loan payments** (decided 2026-12-25): each installment is recorded as one expense transaction for the full amount. The amortisation schedule still shows principal and interest per payment; splitting the transaction itself is not planned.

### Nutrition
- Layered: curated PH food dataset (FNRI PhilFCT if licensing allows — verify first; else derived from USDA + standard recipes, labelled) → user foods & saved meals → Open Food Facts barcode → AI match/estimate (1c, labelled, confirm before save).
- Every food records its data source. No fabricated values.
- Household portions (cup, piece, serving, plate, S/M/L) mapped to grams.

### Calendar
Staged: in-app calendar (1b) → push to a dedicated Google calendar (late 1b/1c) → read Google events (2) → full two-way (3, only if needed). Connected-account tokens encrypted, minimal scopes, disconnect deletes tokens.

### Tasks, notes, diary
Tasks: lists/projects, due dates, priorities, Today view, recurring. Notes: Tiptap rich text, tags, search. Diary: one entry per day + mood, personal only.
- **Diary backfill** (decided 2026-12-25): entries can be written or edited for past days. Only writing today's entry earns XP.
- **Locked notes** (decided 2026-12-28): end-to-end encrypted notes; one passphrase, 12-word recovery phrase. Spec `docs/superpowers/specs/2026-12-28-locked-notes-design.md`.
- **Fingerprint unlock** (2026-12-28): Touch ID / Windows Hello / phone fingerprint unlocks locked notes through WebAuthn PRF. Devices are added with the passphrase and removed in Settings (max 10). The server keeps only wrapped keys (`note_vault_passkeys`). The passphrase always still works.
- **Lock Diary too** (2026-12-28): optional preference (`diaryLock`), a screen lock on the Diary pages and the Diary rows in Cmd-K (live and recent). Entries stay normal on the server (not encrypted). Review moods, Today's On this day, mood buttons and exports are not gated. Locks with notes (same timer, Lock now).
- Limits: the Gawi Mac app (Electron) shows the passphrase only until the Electron Touch ID test. "Reset locked notes" turns the Diary lock off without the passphrase (owner to decide).

### Year goals (added 2026-12-25)
- User-created goals for a year (or a custom end date), each with a **checklist of steps** (milestones). Examples: "Reach 85 kg" (100 → 95 → 90 → 85 kg), "Save ₱100,000", "Read 24 books", "Learn React" (course, side project, deploy).
- A step can be manual (tick it) or **linked** to a tracker, skill rating or savings goal so it ticks itself when the value is reached (weight ≤ 90 kg, Coding ≥ 7, Emergency fund ≥ ₱50,000).
- Fields: title, why (optional), size (Small / Medium / Big), due date, steps (ordered, each with optional due date and link), workspace (personal or shared, e.g. a Household savings goal), status (active, done, paused, dropped). Dropping or pausing a goal is neutral, with no penalty.
- Shown on a Goals page (Plan group), as a small "2026 goals" card on Today, and in Year in review (goals set vs done, steps completed).
- Tables: `goals`, `goal_steps` (with optional `link_type`, `link_id`, `target_value`).

### Game rules (decided 2026-12-25)
- **Goal XP scales with size**: every completed step gives +20 XP, and finishing the goal gives a bonus of Small +100, Medium +300, Big +750. The user picks the size; the app suggests one from the number of steps and the time span (for example under 5 steps and under 3 months suggests Small, 12 months or 10+ steps suggests Big). Unticking a step takes its XP back.
- **XP**: +5 per tracker/expense/food log, +10 per completed task, +10 for today's diary entry or mood, +20 when one of your own daily goals is met (water, calories, sleep, a habit), +25 per 7-day streak milestone. XP is awarded on the server only and is never bought.
- **Rest days**: protect a streak when a day is missed. Earned at level 8 and every 14 consecutive streak days; hold up to 3; one is used automatically at midnight when a day would break the streak.

## 8. Design direction — "clean, with a subtle game layer" (Direction A)
> Decided 2026-12-25 after comparing three options side by side (docs/design/gawi-proposal/directions.html). Earlier directions (calm "quiet instrument", flat game style, cozy pixel art) were explored and set aside.

- **Look:** clean and professional in the shadcn/ui + Resend school. Zinc neutrals, 1 px borders, small radius, Geist Sans for UI and Geist Mono for figures, Lucide icons. **Light and dark are equal first-class themes.** Colour is reserved for meaning: module data (water, food, money, sleep, habits, tasks), progress, status, and amber for XP.
- **Game layer (kept small and quiet):** XP for logging and for meeting your own goals, levels, a streak badge, earnable rest days, and badges. **No quests or challenges** (decided 2026-12-25): Gawi never assigns tasks the user didn't choose, because random requests aren't helpful and feel forceful to people who want to stay consistent with one thing. XP is added automatically, with no Claim button. It shows as chips and progress bars beside the content and never takes over a screen.
- **Celebrations:** a short confetti burst (squares and circles, never stars) when one of your own goals completes and on level up. One setting turns it off, and reduced motion is respected.
- **Companion:** postponed. The game layer is built so a companion can be added later (random egg at signup, earned never bought, cosmetic rarity) without changing the screens.
- **Still never:** gradients, purple-default palettes, glassmorphism, sparkle/star icons, emoji, decorative icon-per-card. Finance stays accurate and calm, and money is never gamified into risky behaviour.
- **Ethics:** no paid randomness, no shame mechanics, no notification spam; streak protection is earnable.
- **Build:** shadcn/ui on Radix, Tailwind v4 tokens, the shadcn `Sidebar` block, `next-themes`, `next/font` (Geist), Sonner toasts, `canvas-confetti`.

## 9. Build log
- **2026-12-25, Phase 1a started** (branch `feat/foundation`): pnpm + Turborepo monorepo, Biome, `packages/db` (Drizzle, Better Auth generated schema, `tenantColumns` helper), `apps/api` (Hono 5 + Better Auth with organizations = workspaces, roles owner/admin/member/viewer, personal workspace created at signup, `requireWorkspace` middleware with `personalOnly`), seed script, Vitest integration tests on real Postgres, `apps/web` (sign-in, sign-up, shell from the proposal, Today). The web app proxies `/api/*` to the API so auth cookies stay same-origin. Local dev uses a `gawi_dev` database on the existing Postgres; `docker-compose.yml` offers Postgres 17 on port 5433.
- **2026-12-25, brand chosen:** app icon "Habit grid" (a lowercase g drawn in the green squares of the activity grid, on a dark #18181B tile) and the "Quiet field" sign-in (centred card over a field of tiny squares that slowly light up green; stops with reduced motion). Options are kept in docs/design/gawi-proposal/brand.html. Built: `GawiMark`/`GawiTile`/`GawiLockup`, `app/icon.svg`, `app/apple-icon.png`, `QuietField`.
- Still to do in 1a: settings + timezone page, `apps/admin` basics, GitHub Actions CI, `packages/validation` and `packages/tokens` once a second app needs them.

## 10. Open items
- GitHub: personal account vs org (ask at creation).
- AI / speech-to-text provider (decide in 1c; must handle Taglish).
- FNRI PhilFCT licensing check.
- FullCalendar vs Schedule-X.
- Domain + trademark check for "Gawi" before public launch.

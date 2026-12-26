<div align="center">

<img src="apps/web/src/app/icon.svg" width="88" alt="Gawi" />

# Gawi

**Stay consistent with your health, money, tasks and writing, all in one calm place.**

*Gawi* is Filipino for "habit". Every day you show up becomes a square on your grid.

[Live app](https://gawi.forgeplayground.com) · [Features](#features) · [Screenshots](#a-look-around) · [Run it locally](#run-it-locally) · [Architecture](#architecture)

![Next.js](https://img.shields.io/badge/Next.js-16-000000?logo=nextdotjs&logoColor=white)
![React](https://img.shields.io/badge/React-19-149eca?logo=react&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178c6?logo=typescript&logoColor=white)
![Hono](https://img.shields.io/badge/API-Hono-e36002?logo=hono&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-Drizzle-4169e1?logo=postgresql&logoColor=white)
![Vercel](https://img.shields.io/badge/Deployed%20on-Vercel-000000?logo=vercel&logoColor=white)

<img src="docs/screenshots/today.png" alt="Gawi Today screen: water, sleep, exercise and calories cards, the year goal, tasks due and the diary check-in" width="100%" />

</div>

---

## Why Gawi

Most life apps do one thing. You end up with a habit tracker, a budget app, a to-do list, a notes app and a journal, and none of them know about each other. Gawi puts them in one place and ties them together with a single idea: **the habit grid**. Log water, finish a task, write in your diary or stay under budget, and the day lights up.

It's built to be quiet. Clean, readable screens in the spirit of shadcn and Resend, with a small game layer (XP, levels, streaks and badges) you can switch off any time. No quests, no nagging, no confetti you didn't ask for.

## Features

### Today
One screen for the day: your trackers against their goals with quick add buttons, calories eaten, the next step on your year goals, tasks due, habits to check in, bills this week and a one-tap diary mood. **Quick log** (top right, or the centre button on phones) logs anything from anywhere.

### Track
- **Trackers** for water, weight, sleep, exercise, habits and anything custom, plus **skills** rated 1 to 10. Goals, streaks, charts, "then vs now" comparisons and reminders.
- **Food** from 141 foods in the USDA FoodData Central dataset (public domain), with real measured portions, a daily calorie goal, macros, a week view and saved meals. Nutrition values are never typed in by hand.

### Plan
- **Year goals** with a checklist of steps. Steps can link to a tracker, skill or savings goal and tick themselves when you get there. A timeline shows the year at a glance.
- **Tasks** with lists, due dates and times, priority, steps, repeats, reminders, a board view, search and quick add that understands phrases like "pay Meralco fri 5pm" (English and a few Filipino words).
- **Calendar** with month, week and agenda views: events (all-day, multi-day, timed, repeating), tasks with due dates, and bills and loan payments.

### Money
Accounts-based and built for how people in the Philippines pay: cash, e-wallets like GCash and Maya, banks, savings, credit cards, buy-now-pay-later and loans. Transactions, transfers (card payments are transfers, never double-counted as spending), recurring bills, loans with a full amortisation schedule, debts between people, monthly budgets per category and savings goals. Everything is stored in centavos, so totals are always exact.

### Write
- **Notes** with a rich editor (headings, lists, checklists, quotes, code, links), autosave, tags, full-text search, pinning, templates and Markdown export.
- **Diary**: one entry per day with a mood (Rough to Great), an optional prompt, tags and the facts of your day (sleep, water, tasks done). A month calendar shows your moods over time.
- **Photos and PDFs** on notes, diary days and tasks, shrunk on your device before upload and stored privately.

### Look back
- **Progress**: level, streaks, XP this year, the last 14 days and a full-year activity grid.
- **Year in review**: the biggest changes since you started, best months and longest streaks, money in and out, savings rate, moods and goals. **Compare periods** puts any two stretches of time side by side.

### Together
- **Shared workspaces** for a household or a small team: shared money, tasks, notes and goals, with owner, admin, member and viewer roles and email invites. Health, food and diary always stay in your private workspace.

### Account and security
- Sign-up one step at a time (email, password, then a 6-digit code by email), password reset and **two-step sign-in** with an authenticator app and backup codes.
- Rate limits, CSRF protection, strict security headers, passwords checked against known breaches, and sessions you can see and sign out of. See [docs/SECURITY.md](docs/SECURITY.md).
- **Your data is yours**: download everything as JSON, or delete your account for good.
- **Email** that feels like the app: welcome, invites, reminders and an optional morning summary, built with React Email.
- Light and dark themes saved to your account, a layout designed for phones as well as desktops, and reduced motion respected everywhere.

## A look around

| | |
|---|---|
| <img src="docs/screenshots/trackers.png" alt="Trackers" /> **Trackers.** Health, habits and skills, each with its goal and streak. | <img src="docs/screenshots/tracker-detail.png" alt="Water tracker detail" /> **Tracker detail.** Then vs now, 90 days of history and reminders. |
| <img src="docs/screenshots/money.png" alt="Money overview" /> **Money.** Net worth, spending by category and what's coming up. | <img src="docs/screenshots/calendar.png" alt="Calendar month view" /> **Calendar.** Events, tasks and bills in one month. |
| <img src="docs/screenshots/tasks.png" alt="Tasks" /> **Tasks.** Today, upcoming, inbox and your own lists. | <img src="docs/screenshots/notes.png" alt="Notes" /> **Notes.** A clean editor with tags and search. |
| <img src="docs/screenshots/diary.png" alt="Diary" /> **Diary.** A mood, a few lines and the facts of your day. | <img src="docs/screenshots/food.png" alt="Food" /> **Food.** Meals, calories and macros from real data. |
| <img src="docs/screenshots/goals.png" alt="Year goals" /> **Year goals.** A checklist that ticks itself from your trackers. | <img src="docs/screenshots/review.png" alt="Year in review" /> **Year in review.** What actually changed this year. |

### Light and dark

| | |
|---|---|
| <img src="docs/screenshots/progress.png" alt="Progress in light mode" /> | <img src="docs/screenshots/progress-dark.png" alt="Progress in dark mode" /> |
| <img src="docs/screenshots/today-dark.png" alt="Today in dark mode" /> | <img src="docs/screenshots/money-dark.png" alt="Money in dark mode" /> |

### On your phone

<p align="center">
  <img src="docs/screenshots/phone-today.png" alt="Today on a phone" width="30%" />
  &nbsp;
  <img src="docs/screenshots/phone-trackers.png" alt="Trackers on a phone" width="30%" />
  &nbsp;
  <img src="docs/screenshots/phone-diary.png" alt="Diary on a phone" width="30%" />
</p>

### Signing in

| | |
|---|---|
| <img src="docs/screenshots/sign-up.png" alt="Sign up" /> **Sign up** one step at a time. The picture fills as you go. | <img src="docs/screenshots/sign-in.png" alt="Sign in" /> **Sign in.** The key fills as you type and turns into the "g" when you're in. |

All screenshots use invented demo data (the "Mika Santos" account from `pnpm db:seed`).

## Architecture

```
gawi/
├── apps/
│   ├── web/          Next.js 16 app (App Router), the UI
│   └── api/          Hono API with Better Auth, mounted into Next for one deployment
├── packages/
│   ├── db/           Drizzle schema, migrations and the USDA food data build
│   └── validation/   Zod schemas shared by the web and the API
└── docs/             Plan, deploy runbook, security notes, design proposal
```

| Layer | Choices |
|---|---|
| Web | Next.js 16, React 19, Tailwind CSS 4, shadcn/ui, TanStack Query, Motion, Tiptap, Recharts |
| API | Hono with a typed client shared with the web, Zod validation, Better Auth (email codes, two-step sign-in, sessions) |
| Data | PostgreSQL through Drizzle ORM. Every query is scoped to a workspace |
| Production | Vercel (one project for web and API), Neon Postgres, Upstash Redis for rate limits, private Vercel Blob for files, Resend for email, Vercel Schedules for reminders |
| Quality | Biome, strict TypeScript, Vitest integration tests against a real database, Playwright walk-throughs of every module on desktop and phone |

A few rules hold everywhere:

- **Workspace scoping.** Every read and write filters by the active workspace, with cross-workspace tests for each module.
- **XP is a ledger.** Each award is idempotent per source and reversible, so undoing a log takes its XP back and it can't be farmed.
- **Dates follow you.** "Today" uses your timezone, and sleep counts toward the day you wake up.
- **Money in centavos.** No floating-point currency anywhere.

The full plan and every product decision live in [docs/PLAN.md](docs/PLAN.md). Progress is tracked in [docs/BUILD-STATUS.md](docs/BUILD-STATUS.md), and the clickable design reference is in [docs/design/gawi-proposal](docs/design/gawi-proposal/index.html).

## Run it locally

Requires Node 22+ (24 LTS recommended), pnpm 10 and PostgreSQL.

```bash
pnpm install
cp .env.example .env          # then set BETTER_AUTH_SECRET (openssl rand -base64 32)
createdb gawi_dev && createdb gawi_test   # or: docker compose up -d (see .env.example)
pnpm db:migrate
pnpm db:seed                  # demo accounts and data below (pnpm db:seed --reset rebuilds the data)
pnpm dev                      # web on :3000, API on :3001
```

Open http://localhost:3000 and sign in with a demo account.

**Demo accounts** (local databases only):

| Account | Password | What's in it |
|---|---|---|
| `mika@example.com` | `gawi-demo-2026` | 120 days of trackers, money, diary and XP, plus tasks, notes, goals, events, food and a shared "Santos Home" workspace |
| `paolo@example.com` | `gawi-demo-2026` | A member of Santos Home |
| `admin@example.com` | Printed once when created (or set `SEED_ADMIN_PASSWORD`) | Admin |

The seed refuses non-local databases and never changes an existing account. Demo data is added once; `--reset` clears only the demo accounts' data and builds it again, dated from today.

Without email settings, messages are printed to the API console and written to `.dev/mail.jsonl`, so sign-up codes and invite links still work locally.

## Checks

```bash
pnpm lint        # Biome
pnpm typecheck
pnpm test        # API integration tests against gawi_test
pnpm e2e         # browser walk-through of every module (needs `pnpm dev` running and `pnpm db:seed`)
```

The e2e specs (`apps/web/e2e`) drive the installed Chrome against the dev server. Each one signs up throwaway accounts, walks a module on desktop and phone, and fails on any failed check or console error. Screenshots go to `apps/web/test-results/shots`. The specs pick up invite and verification codes from `.dev/mail.jsonl`. `E2E_WORKERS`, `E2E_BASE_URL` and `E2E_DATABASE_URL` override the defaults. To watch one run: `E2E_HEADED=1 E2E_SLOWMO=250 E2E_WORKERS=1 pnpm e2e` (add a file such as `e2e/money.spec.mjs` for one module).

## Deploying

Production runs on Vercel with Neon, Upstash, Vercel Blob and Resend. The step-by-step runbook, environment variables and migration notes are in [docs/DEPLOY.md](docs/DEPLOY.md).

## Roadmap

- [x] Web app: trackers, food, goals, tasks, calendar, money, notes, diary, progress, review and shared workspaces
- [ ] Voice and AI quick log (needs a provider decision)
- [ ] Google Calendar sync
- [ ] Global search (⌘K) and link previews
- [ ] Mobile app with Expo

## License

No license has been chosen yet, so all rights are reserved.

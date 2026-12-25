# Gawi

A personal management app for staying consistent: health, habits, money, tasks, notes and a diary.
The plan and every decision live in [docs/PLAN.md](docs/PLAN.md). The design reference is [docs/design/gawi-proposal](docs/design/gawi-proposal/index.html).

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

Demo accounts (local databases only): `mika@example.com` / `gawi-demo-2026` (120 days of trackers, money, diary and XP, plus tasks, notes, goals, events, food and a shared "Santos Home" workspace), `paolo@example.com` / `gawi-demo-2026` (a member of Santos Home), and `admin@example.com`, whose password is printed once when it is created (or set `SEED_ADMIN_PASSWORD`). The seed refuses non-local databases and never changes an existing account. Demo data is added once; `--reset` clears only the demo accounts' data and builds it again, dated from today.

## Checks

```bash
pnpm lint        # Biome
pnpm typecheck
pnpm test        # API integration tests against gawi_test
pnpm e2e         # browser walk-through of every module (needs `pnpm dev` running and `pnpm db:seed`)
```

The e2e specs (`apps/web/e2e`) drive the installed Chrome against the dev server. Each one signs up throwaway accounts, walks a module on desktop and phone, and fails on any failed check or console error. Screenshots go to `apps/web/test-results/shots`. In development the email stub also writes to `.dev/mail.jsonl`, which is where the specs pick up invite and verification links. `E2E_WORKERS`, `E2E_BASE_URL` and `E2E_DATABASE_URL` override the defaults. To watch it: `E2E_HEADED=1 E2E_SLOWMO=250 E2E_WORKERS=1 pnpm e2e` (add a file such as `e2e/money.spec.mjs` for one module).

## Layout

- `apps/web` Next.js app (proxies `/api/*` to the API)
- `apps/api` Hono API with Better Auth
- `packages/db` Drizzle schema and migrations
- `docs/` plan, UX review and the clickable design proposal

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
pnpm db:seed                  # demo accounts below
pnpm dev                      # web on :3000, API on :3001
```

Demo accounts (local databases only): `mika@example.com` / `gawi-demo-2026`, and `admin@example.com`, whose password is printed once when it is created (or set `SEED_ADMIN_PASSWORD`). The seed refuses non-local databases and never changes an existing account.

## Checks

```bash
pnpm lint        # Biome
pnpm typecheck
pnpm test        # API integration tests against gawi_test
```

## Layout

- `apps/web` Next.js app (proxies `/api/*` to the API)
- `apps/api` Hono API with Better Auth
- `packages/db` Drizzle schema and migrations
- `docs/` plan, UX review and the clickable design proposal

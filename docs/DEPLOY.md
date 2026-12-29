# Deploying Gawi to Vercel

Status: **live at https://gawi.forgeplayground.com** since 2026-12-26 (production branch `main`).
Every cloud step needs an explicit go-ahead before it runs (PLAN.md: no provisioning without approval).

Target from PLAN.md: Vercel (web + API) and Neon Postgres in Singapore, Upstash Redis for rate limits,
Resend for email. Google sign-in and Google Calendar push are not built yet, so they are not part of this deploy.

## Decisions (answered 2026-12-26)

1. **One Vercel project.** The Hono API is mounted inside the Next.js app at `/api` (`app/api/[...route]/route.ts`
   calls `handleApiRequest` from `@gawi/api/vercel`). One deploy, one URL, no proxy hop. Local dev and the e2e builds
   still run the API as its own process and set `API_ORIGIN`, which makes `next.config.ts` rewrite `/api/*` to it.
2. **Reminders every 15 minutes, free.** A Vercel Schedule (Hobby allows every 15 minutes, with up to 15 minutes of
   jitter) calls `POST /api/internal/reminders/run` with `Authorization: Bearer CRON_SECRET`. Two runs can be up to
   about 30 minutes apart, so production sets `REMINDER_GRACE_MINUTES=35`: a reminder that came due since the last run
   is still sent instead of being skipped as stale. A reminder can arrive up to about 30 minutes late.
3. **Domain: `gawi.forgeplayground.com`** (DNS at GoDaddy). The app and its email share the subdomain; nothing on
   `forgeplayground.com` itself changes.

## What is set up

| Where | What | State |
|---|---|---|
| Vercel | Project `gawi` in team "Kael's projects" (personal account, not the ai-officer team) | Created, empty, not connected to GitHub. Framework Next.js, root `apps/web`, functions in `sin1` |
| Vercel | Domain `gawi.forgeplayground.com` on the project | Verified. HTTPS certificate is issued once something is deployed |
| GoDaddy | `CNAME gawi → c1cde5996f94fee2.vercel-dns-017.com` | Live |
| Neon | Project `gawi-db` via the Vercel integration, Free plan, AWS Singapore (`ap-southeast-1`), no Neon Auth | Created; `DATABASE_URL` and the other Postgres vars set on the Vercel project for all environments; 18 migrations applied, no data |
| Upstash | Redis `gawi-redis` via the Vercel integration, Free plan, Singapore (`sin1`), eviction on | Created; `KV_REST_API_URL`/`KV_REST_API_TOKEN` (and `KV_URL`, `REDIS_URL`) set on the project for all environments. The rate-limit store accepts these names as well as `UPSTASH_REDIS_REST_*`; checked with a real round trip |
| Resend | Domain `gawi.forgeplayground.com`, set up with Resend's GoDaddy auto-configure | Verified. DKIM at `resend._domainkey.gawi`; `send.gawi` points at Resend for bounces and SPF |

Resend settings for the domain: click tracking and open tracking **off** (click tracking rewrites the reset and verify links).

## Code prep (done)

| Gap | Fix |
|---|---|
| API was only a long-running Node server | `apps/api/src/vercel.ts` builds the app once per instance (Neon pool registered with `attachDatabasePool`); `server.ts` stays for local dev |
| Next hands route handlers a `NextRequest`, which Better Auth cannot clone (sign-up returned 500) | The route handler passes the API a plain `Request` copy |
| Email only went to the dev outbox | `lib/mailer.ts` sends with Resend when `RESEND_API_KEY` and `MAIL_FROM` are set. Without them, production logs a warning and sends nothing |
| No password reset email or page | Better Auth `sendResetPassword` now mails the link; new `/forgot-password` and `/reset-password` pages; "Forgot password?" on sign-in. The reply is the same whether or not the account exists; links work once, for an hour |
| Sign-up and settings said 8 characters, the server requires 10 | Both say and enforce 10 (`PASSWORD_MIN`) |
| Rate limits counted per function instance | `lib/rate-store.ts`: Upstash Redis store when `UPSTASH_REDIS_REST_URL`/`_TOKEN` are set, memory otherwise or if Redis errors |
| Reminders ticked inside the server process | `apps/web/vercel.json` schedule (above); `REMINDERS_TICK=off` |
| Migrations folder and a CJS-only `rrule` import broke the Vercel bundle | `runMigrations` moved to `@gawi/db/migrate`; namespace import for `rrule` |
| Client IP for rate limits | `TRUSTED_IP_HEADER=x-real-ip` (Vercel overwrites it) |
| Invites could email any address with text the inviter typed (phishing through Gawi's domain) | Only verified accounts can invite; invite emails carry no user-typed names; 20 invites an hour per account and per address. Verification emails: 3 per 5 minutes |
| Rate-limit keys held plain email addresses (stored in Redis) | Keyed hash of the address; Redis errors log only the error kind |

Checked before commit: API typecheck and 140 tests, web typecheck, Biome, the 20 Playwright specs in split mode, a
password-reset run through the browser (email, link, new password works, old one refused, reused link refused), and
`apps/web/e2e/smoke.mjs` against the Vercel-mode build behind local HTTPS (16 of 16).

## Limits that shape the plan (checked 2026-12-26)

- **Vercel Hobby**: cron jobs at most once a day; Schedules at most every 15 minutes. Per-minute timing needs Pro.
- **Neon Free**: 100 CU-hours a month, scale to zero after 5 minutes idle. A 15-minute tick lets it sleep most of the time;
  a per-minute tick (about 182 CU-hours) would not fit.
- **Upstash Redis Free**: 500K commands a month, enough for rate limits at this scale.
- **Resend Free**: 100 emails a day, 3,000 a month.

## Remaining steps (each cloud step waits for a go-ahead)

1. ~~Neon~~ done. Later schema changes: run the migrations from this machine against the unpooled URL, never in the build, and before the code that needs them reaches production (0018, notification settings for events and the morning email, 0019, onboarding, and 0020, files, are next, in that order). File storage: the private Blob store `gawi-files` is connected to the project, which sets `BLOB_READ_WRITE_TOKEN` in every environment; without it, production uploads answer 503.
2. ~~Upstash Redis~~ done.
3. ~~Env vars~~ set 2026-12-26 (Production and Preview; secrets generated on this machine and sent straight to
   Vercel as Sensitive, with separate auth and cron secrets for Preview). Still to add by hand: `RESEND_API_KEY`.
4. ~~Connect GitHub~~ done: every push to a branch builds a preview; `main` is the production branch.
   Previews sit behind Vercel's sign-in (Deployment Protection, all but the custom domain). The smoke test gets
   through with a "Protection Bypass for Automation" token (Settings → Deployment Protection); revoke it there if unused.
5. ~~Smoke test the preview~~ passed 15 of 15 on 2026-12-26:
   `SMOKE_URL=https://gawi-git-feat-phase-1b-kaels-projects-cf5ee787.vercel.app SMOKE_BYPASS=<token> node e2e/smoke.mjs` from `apps/web`.
6. ~~Production~~ live 2026-12-26: `main` fast-forwarded to `feat/phase-1b` (`628838c`). HTTPS by Let's Encrypt.
   Smoke test on the domain 15 of 15 (reset email accepted by Resend). The `reminders` schedule is active; a manual
   run returned 200. Still to confirm by a person: a reset email arriving in a real inbox.

## Operating notes

- Releases: merge into `main` and push; Vercel builds and serves it. Every other branch gets a protected preview.
- Smoke test: `SMOKE_URL=https://gawi.forgeplayground.com node e2e/smoke.mjs` from `apps/web` (previews also need
  `SMOKE_BYPASS`). It signs up `delivered+smoke-…@resend.dev` (Resend's test inbox) and deletes the account.
  Password-reset requests are limited to 3 per 5 minutes per IP, so back-to-back runs fail that one check with 429.
- Schedules need Vercel CLI 65+ (`npx vercel@latest schedules list | inspect reminders | executions list reminders`).
- Migrations: run from this machine against Neon's unpooled URL before merging a schema change. Production is at 0036 (fingerprint devices, Diary lock), applied 2026-12-29.
- Previews share the production database until a Neon branch per preview is set up.

## Production env vars

| Name | Value |
|---|---|
| `DATABASE_URL` | Set by the Neon integration (already on the project) |
| `BETTER_AUTH_SECRET` | `openssl rand -base64 32` (new, not the local one) |
| `BETTER_AUTH_URL` | `https://gawi.forgeplayground.com` |
| `TRUSTED_IP_HEADER` | `x-real-ip` |
| `CRON_SECRET` | `openssl rand -hex 32` |
| `REMINDERS_TICK` | `off` |
| `REMINDER_GRACE_MINUTES` | `35` |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` | `npx web-push generate-vapid-keys` (new pair) |
| `VAPID_SUBJECT` | `https://gawi.forgeplayground.com` |
| `RESEND_API_KEY` | A Resend API key with sending access to `gawi.forgeplayground.com` only |
| `MAIL_FROM` | `Gawi <no-reply@gawi.forgeplayground.com>` |
| `KV_REST_API_URL`, `KV_REST_API_TOKEN` | Set by the Upstash integration (already on the project) |

Preview's `BETTER_AUTH_URL` is the branch alias `https://gawi-git-feat-phase-1b-kaels-projects-cf5ee787.vercel.app`, since auth
checks the origin: test previews through that URL. Previews share the production database for now.

## Cost at launch

$0 a month: Vercel Hobby, Neon Free, Upstash Free, Resend Free. The domain is already paid for.

## Quick log helper (Gemini, each person's own key)
- People connect their own Google AI Studio key in Settings → Quick log; it uses their account's free limits. Gawi has no Gemini key of its own.
- `AI_KEY_SECRET` (32 random bytes, base64) encrypts the stored keys (AES-256-GCM, bound to the user id). Set in Vercel for Production and Preview (sensitive) with the same value, since they share one database. Not in Development: local runs use their own secret in .env and their own database. Never print, change or commit it: a new value makes every saved key unreadable, and people then have to connect again.
- Optional `GEMINI_MODEL` (default `gemini-3.5-flash-lite`).
- Without `AI_KEY_SECRET` Settings says "Not set up on this server yet" and Quick log never offers Gemini.
- Table `user_ai_keys` (migration 0032). Keys are never returned by the API (only the last four characters), never logged, deleted on Disconnect and with the account.

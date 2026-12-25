# Security notes

What protects Gawi today, and what production needs before launch. Reviewed 2026-12-25.

## In place

| Area | What | Where |
|---|---|---|
| Sign-in rate limits | Better Auth limiter backed by Postgres (`rate_limit` table): sign-in 5/min, sign-up 3/min, password reset 3 per 5 min, 100/min elsewhere. Failed sign-ins (JSON only) are also capped per account + address (10 per 15 min) and per account (50 per 15 min), so a guesser is slowed without locking the owner out from their own device. On in production, or with `RATE_LIMIT=1` | `apps/api/src/auth.ts`, `middleware/security.ts` |
| API rate limits | Per user: 300 reads/min, 60 writes/min (`hono-rate-limiter`, in memory) | `middleware/security.ts` |
| CSRF | Writes refuse `Sec-Fetch-Site: cross-site` and unknown `Origin`. Bodies must be JSON (415 otherwise), so a cross-site form can't reach a handler. Better Auth checks its own routes | `sameOrigin()` |
| Request size | 512 KB body limit (413) | `limitBody` |
| Sessions | 14-day sessions, refreshed daily. Sessions revoked on password reset. `Secure` / `__Secure-` cookies in production. Boot fails without a secret, an https `BETTER_AUTH_URL` and `TRUSTED_IP_HEADER` | `auth.ts` |
| Passwords | 10–128 characters. Breached-password check (Have I Been Pwned, k-anonymity) in production | `auth.ts` |
| Account enumeration | Password reset always returns the same response | `auth.ts` |
| Privacy | Personal workspaces can't be shared or deleted. Admin impersonation is disabled, and impersonated sessions are blocked from workspace data. Admins have no content access | `auth.ts`, `middleware/auth.ts`, `lib/access.ts` |
| Authorization | Every query is scoped by `workspaceId`. Referenced lists and assignees are checked. Only the person who finished a shared task (or an admin) can reopen or delete it | services |
| Input | Zod limits on every field. Date ranges capped. Timezones limited to an IANA allow-list. Repeat rules limited to an allow-list (no rrule DoS). LIKE wildcards escaped | `packages/validation`, `lib/*` |
| Notes content | Stored as Tiptap JSON and never as HTML. The server keeps only known nodes and marks, allows only http/https/mailto links, and caps depth and size | `lib/tiptap.ts` |
| XP | Each award happens once per source. Deleting something takes back the XP it earned that day. Log XP is capped at 3 entries per tracker per day. Completing a future repeat early earns no XP | `lib/xp.ts`, services |
| Browser headers | CSP (self only, `frame-ancestors 'none'`, no plugins, form-action self), HSTS in production, nosniff, Referrer-Policy, Permissions-Policy, COOP. `X-Powered-By` is off | `apps/web/next.config.ts` |
| Logging | Errors are logged without query parameters, which can hold note or diary text | `logError()` |

## Before production (needs decisions or cloud setup)

- **Client IP.** Run behind an edge that overwrites a client-IP header, and set `TRUSTED_IP_HEADER` to it (Vercel: `x-real-ip`; Cloudflare: `cf-connecting-ip`). The API refuses to start in production without it.
- **Keep the API private.** `API_HOST` defaults to 127.0.0.1. Only the web app should reach it.
- **More than one API instance.** Move the API limiter to a shared store (Upstash Redis).
- **Email (Resend, needs approval).** Then turn on `requireEmailVerification`. Invitations already require a verified email.
- **CSP.** When Phase 1c adds providers (AI, speech-to-text, Blob storage), add their origins to `connect-src` and `img-src`. Consider nonce-based `script-src` if prerendering can be given up on sensitive pages.
- **Dependencies.** `pnpm audit --prod` shows one moderate issue: esbuild through drizzle-kit, which is dev tooling only.
- **Not done.** Two-factor sign-in, account deletion and export (PLAN §7), and audit logging for admin actions.

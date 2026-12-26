import { createHmac } from "node:crypto";
import type { Context } from "hono";
import { bodyLimit } from "hono/body-limit";
import { createMiddleware } from "hono/factory";
import { HTTPException } from "hono/http-exception";
import { rateLimiter } from "hono-rate-limiter";
import type { Auth } from "../auth.ts";
import { limitStore } from "../lib/rate-store.ts";
import type { AppEnv } from "../types.ts";

const UNSAFE = new Set(["POST", "PUT", "PATCH", "DELETE"]);

/** The routes that take a file upload (multipart) instead of JSON. */
export const UPLOAD_PATH = /^\/api\/(me\/avatar|w\/[^/]+\/files(\/image)?)\/?$/;

/**
 * CSRF protection for the app's own routes (Better Auth checks its own). Cookie auth + JSON bodies:
 * - browsers mark cross-site requests with Sec-Fetch-Site; refuse those for anything that changes data
 * - when Origin is present it must be one of ours
 * - bodies must be JSON, so a cross-site <form> (text/plain, urlencoded) can never reach a handler
 * - the one exception is file uploads (multipart, which a <form> can send): only on the upload routes, and only
 *   with an Origin header that is ours, so a form on another site still can't post one
 */
export function sameOrigin(allowed: string[]) {
  const origins = new Set(allowed);
  return createMiddleware<AppEnv>(async (c, next) => {
    if (UNSAFE.has(c.req.method)) {
      const site = c.req.header("sec-fetch-site");
      if (site === "cross-site") throw new HTTPException(403, { message: "Cross-site request refused" });
      const origin = c.req.header("origin");
      if (origin && !origins.has(origin)) throw new HTTPException(403, { message: "Cross-site request refused" });
      const len = c.req.header("content-length");
      const hasBody = (len !== undefined && len !== "0") || c.req.header("transfer-encoding") !== undefined;
      const type = c.req.header("content-type")?.toLowerCase() ?? "";
      const upload = type.startsWith("multipart/form-data") && c.req.method === "POST" && UPLOAD_PATH.test(c.req.path);
      if (upload && !(origin && origins.has(origin)))
        throw new HTTPException(403, { message: "Cross-site request refused" });
      if (hasBody && !upload && !type.startsWith("application/json"))
        throw new HTTPException(415, { message: "Send JSON" });
    }
    await next();
  });
}

/** Notes can be up to ~300 KB of JSON; nothing else comes close. */
const smallBody = bodyLimit({
  maxSize: 512 * 1024,
  onError: () => {
    throw new HTTPException(413, { message: "That request is too large" });
  },
});
/** Uploads: one file of up to 4 MB plus the form around it, inside Vercel's 4.5 MB request cap. */
const uploadBody = bodyLimit({
  maxSize: 4 * 1024 * 1024 + 64 * 1024,
  onError: () => {
    throw new HTTPException(413, { message: "That file is over 4 MB" });
  },
});
/** Every API request is small except the few upload endpoints. */
export const limitBody = createMiddleware((c, next) =>
  c.req.method === "POST" && UPLOAD_PATH.test(c.req.path) ? uploadBody(c, next) : smallBody(c, next),
);

/**
 * Client address for rate limits. Next's rewrite only fills X-Forwarded-For when the client didn't send one,
 * so on its own that header can be faked. In production the app must sit behind an edge that overwrites a
 * header with the real address (Vercel: x-real-ip / x-vercel-forwarded-for; Cloudflare: cf-connecting-ip),
 * named in TRUSTED_IP_HEADER. Locally the first X-Forwarded-For entry is good enough.
 */
export function clientIp(c: Context) {
  const trusted = process.env.TRUSTED_IP_HEADER;
  if (trusted) return c.req.header(trusted)?.split(",")[0]?.trim() || "unknown";
  return c.req.header("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
}

/** Sign-in must be JSON, so the per-account limiter and Better Auth read the same body. */
export const requireJsonSignIn = createMiddleware(async (c, next) => {
  const type = c.req.header("content-type")?.split(";")[0]?.trim().toLowerCase();
  if (c.req.method === "POST" && type !== "application/json") throw new HTTPException(415, { message: "Send JSON" });
  await next();
});

const signInEnabled = () =>
  process.env.NODE_ENV === "production" || process.env.RATE_LIMIT === "1" || process.env.RATE_LIMIT_TEST === "1";

/** Limiter keys never hold an address in plain text (they live in Redis in production): a keyed hash instead. */
function emailKey(email: string) {
  return createHmac("sha256", process.env.BETTER_AUTH_SECRET ?? "gawi-rate-limit")
    .update(email)
    .digest("base64url")
    .slice(0, 22);
}

/** Account email from a JSON sign-in body (requireJsonSignIn runs first, so the body is always JSON). */
async function signInEmail(c: Context) {
  const body = (await c.req.raw
    .clone()
    .json()
    .catch(() => null)) as { email?: unknown } | null;
  const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
  // RFC 5321 caps addresses at 254 characters; this also bounds limiter keys in memory.
  if (!email || email.length > 254 || !email.includes("@"))
    throw new HTTPException(400, { message: "Enter a valid email and password" });
  return email;
}

/** Sign-in bodies are tiny; refuse anything bigger before it's parsed. */
export const signInBodyLimit = bodyLimit({
  maxSize: 8 * 1024,
  onError: () => {
    throw new HTTPException(413, { message: "That request is too large" });
  },
});

/** Cheap per-address cap in front of the per-account limiters (Better Auth's own limit runs later). */
export const signInPerIp = rateLimiter({
  store: limitStore("signin-ip"),
  windowMs: 60_000,
  limit: 30,
  standardHeaders: "draft-7",
  skip: () => !signInEnabled(),
  keyGenerator: (c) => `signin-ip:${clientIp(c).slice(0, 64)}`,
  message: { error: "Too many requests. Please wait a moment and try again." },
});

const signInMessage = { error: "Too many sign-in attempts. Try again in a few minutes or reset your password." };

/**
 * Failed sign-ins only (a successful one doesn't count). Strict per account + address, so one guesser is slowed
 * without locking the real owner out from their own device; a looser cap per account stops guessing spread
 * across many addresses. Better Auth's own per-IP limit sits on top.
 */
export const signInPerAccountAndIp = rateLimiter({
  store: limitStore("signin-acct-ip"),
  windowMs: 15 * 60_000,
  limit: 10,
  standardHeaders: "draft-7",
  skipSuccessfulRequests: true,
  skip: () => !signInEnabled(),
  keyGenerator: async (c) => `signin:${emailKey(await signInEmail(c))}:${clientIp(c)}`,
  message: signInMessage,
});
export const signInPerAccount = rateLimiter({
  store: limitStore("signin-acct"),
  windowMs: 15 * 60_000,
  limit: 50,
  standardHeaders: "draft-7",
  skipSuccessfulRequests: true,
  skip: () => !signInEnabled(),
  keyGenerator: async (c) => `signin:${emailKey(await signInEmail(c))}`,
  message: signInMessage,
});

/**
 * Email confirmation codes (emailOTP) can only be sent to, and checked for, the signed-in account's own address:
 * nobody can ask Gawi to email codes to someone else, or guess codes for an account they aren't signed in to.
 */
async function otpEmail(c: Context) {
  const body = (await c.req.raw
    .clone()
    .json()
    .catch(() => null)) as { email?: unknown } | null;
  return typeof body?.email === "string" ? body.email.trim().toLowerCase().slice(0, 254) : "";
}
export const otpOwnEmail = createMiddleware<AppEnv>(async (c, next) => {
  const email = await otpEmail(c);
  const user = c.var.user ?? (await c.var.auth.api.getSession({ headers: c.req.raw.headers }))?.user ?? null;
  if (!user) throw new HTTPException(401, { message: "Sign in to continue" });
  if (!email || user.email.toLowerCase() !== email)
    throw new HTTPException(403, { message: "You can only confirm your own email" });
  await next();
});
const otpMessage = { error: "Too many codes for this email today. Try again tomorrow." };
/** Wrong codes per address per day, whatever the IP (Better Auth's per-IP limit sits on top). */
export const otpVerifyPerAccount = rateLimiter<AppEnv>({
  store: limitStore<AppEnv>("otp-verify-acct"),
  windowMs: 24 * 60 * 60_000,
  limit: 20,
  standardHeaders: "draft-7",
  skipSuccessfulRequests: true,
  skip: () => !signInEnabled(),
  keyGenerator: async (c) => `otpv:${emailKey(await otpEmail(c))}`,
  message: otpMessage,
});
/** Codes sent per address per day. */
export const otpSendPerAccount = rateLimiter<AppEnv>({
  store: limitStore<AppEnv>("otp-send-acct"),
  windowMs: 24 * 60 * 60_000,
  limit: 10,
  standardHeaders: "draft-7",
  skip: () => !signInEnabled(),
  keyGenerator: async (c) => `otps:${emailKey(await otpEmail(c))}`,
  message: otpMessage,
});

const tooMany = { error: "Too many requests. Please wait a moment and try again." };
const userKey = (c: Context<AppEnv>) => (c.var.user ? `u:${c.var.user.id}` : `ip:${clientIp(c)}`);
const enabled = () => process.env.NODE_ENV !== "test" || process.env.RATE_LIMIT_TEST === "1";

/**
 * Per-user limits for the app API (Better Auth limits /api/auth itself). Counts are shared through Redis when
 * it is configured (see lib/rate-store.ts), in memory otherwise.
 */
export const readLimit = rateLimiter<AppEnv>({
  store: limitStore<AppEnv>("read"),
  windowMs: 60_000,
  limit: 300,
  standardHeaders: "draft-7",
  keyGenerator: (c) => `r:${userKey(c)}`,
  skip: (c) => !enabled() || UNSAFE.has(c.req.method),
  message: tooMany,
});
export const writeLimit = rateLimiter<AppEnv>({
  store: limitStore<AppEnv>("write"),
  windowMs: 60_000,
  limit: () => (process.env.RATE_LIMIT_TEST === "1" ? 5 : 60),
  standardHeaders: "draft-7",
  keyGenerator: (c) => `w:${userKey(c)}`,
  skip: (c) => !enabled() || !UNSAFE.has(c.req.method),
  message: tooMany,
});

/** Uploads per person: 30 every 10 minutes (each can be 4 MB). */
export const uploadLimit = rateLimiter<AppEnv>({
  store: limitStore<AppEnv>("upload"),
  windowMs: 10 * 60_000,
  limit: () => (process.env.RATE_LIMIT_TEST === "1" ? 3 : 30),
  standardHeaders: "draft-7",
  keyGenerator: (c) => `up:${userKey(c)}`,
  skip: () => !enabled(),
  message: { error: "That's a lot of uploads. Wait a few minutes and try again." },
});

/** Barcode lookups call Open Food Facts, a free community service: keep each user's share small. */
export const barcodeLimit = rateLimiter<AppEnv>({
  store: limitStore<AppEnv>("barcode"),
  windowMs: 60_000,
  limit: () => (process.env.RATE_LIMIT_TEST === "1" ? 3 : 20),
  standardHeaders: "draft-7",
  keyGenerator: (c) => `bc:${userKey(c)}`,
  skip: () => !enabled(),
  message: tooMany,
});

/** Logs errors without their details: database errors include query parameters (note and diary text). */
export function logError(err: unknown) {
  const e = err as { name?: string; message?: string; code?: string; cause?: { code?: string; message?: string } };
  const msg = (e.message ?? String(err))
    .split("\n")[0]!
    .replace(/params:.*$/i, "params: [redacted]")
    .slice(0, 300);
  console.error(`[api] ${e.name ?? "Error"}: ${msg}${e.cause?.code ? ` (db ${e.cause.code})` : ""}`);
}

/** Exports read every table you own: a few per hour is plenty. */
export const exportLimit = rateLimiter<AppEnv>({
  store: limitStore<AppEnv>("export"),
  windowMs: 10 * 60_000,
  limit: () => (process.env.RATE_LIMIT_TEST === "1" ? 2 : 5),
  standardHeaders: "draft-7",
  keyGenerator: (c) => `ex:${userKey(c)}`,
  skip: () => !enabled(),
  message: tooMany,
});

/**
 * Better Auth endpoints that check the password (change password, two-step settings). /api/auth runs before the session middleware, so verify the session
 * here and key on the user (raw cookie text would let a caller pick a fresh key each time); no session: the address.
 * One instance per app so they all share one count.
 */
export const passwordEndpointLimit = (auth: Pick<Auth, "api">) =>
  rateLimiter<AppEnv>({
    store: limitStore<AppEnv>("pw-endpoint"),
    windowMs: 15 * 60_000,
    limit: () => (process.env.RATE_LIMIT_TEST === "1" ? 2 : 5),
    standardHeaders: "draft-7",
    keyGenerator: async (c) => {
      const s = await auth.api.getSession({ headers: c.req.raw.headers }).catch(() => null);
      return s ? `tf:u:${s.user.id}` : `tf:ip:${clientIp(c).slice(0, 64)}`;
    },
    skip: () => !enabled(),
    message: tooMany,
  });

/** Password re-checks (delete account): slow down guessing from a stolen session. */
export const passwordCheckLimit = rateLimiter<AppEnv>({
  store: limitStore<AppEnv>("pw-check"),
  windowMs: 15 * 60_000,
  limit: () => (process.env.RATE_LIMIT_TEST === "1" ? 2 : 5),
  standardHeaders: "draft-7",
  keyGenerator: (c) => `pw:${userKey(c)}`,
  skip: () => !enabled(),
  message: tooMany,
});

/**
 * Workspace invites send email to any address: cap them per account on top of Better Auth's per-address rule.
 * Same session lookup as passwordEndpointLimit, since /api/auth runs before the session middleware.
 */
export const inviteLimit = (auth: Pick<Auth, "api">) =>
  rateLimiter<AppEnv>({
    store: limitStore<AppEnv>("invite"),
    windowMs: 60 * 60_000,
    limit: () => (process.env.RATE_LIMIT_TEST === "1" ? 2 : 20),
    standardHeaders: "draft-7",
    keyGenerator: async (c) => {
      const s = await auth.api.getSession({ headers: c.req.raw.headers }).catch(() => null);
      return s ? `inv:u:${s.user.id}` : `inv:ip:${clientIp(c).slice(0, 64)}`;
    },
    skip: () => !enabled(),
    message: tooMany,
  });

/** Quick log helper: a short burst limit per person, under Gemini's shared per-minute allowance. */
export const aiBurstLimit = rateLimiter<AppEnv>({
  store: limitStore<AppEnv>("ai-burst"),
  windowMs: 60_000,
  limit: () => 6,
  standardHeaders: "draft-7",
  keyGenerator: (c) => `ai:${userKey(c)}`,
  skip: () => !enabled(),
  message: tooMany,
});

/** Connecting a key calls Google; a few tries per person per 10 minutes is plenty. */
export const aiKeyLimit = rateLimiter<AppEnv>({
  store: limitStore<AppEnv>("ai-key"),
  windowMs: 10 * 60_000,
  limit: () => (process.env.RATE_LIMIT_TEST === "1" ? 2 : 5),
  standardHeaders: "draft-7",
  keyGenerator: (c) => `aik:${userKey(c)}`,
  skip: () => !enabled(),
  message: tooMany,
});

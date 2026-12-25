import type { Context } from "hono";
import { bodyLimit } from "hono/body-limit";
import { createMiddleware } from "hono/factory";
import { HTTPException } from "hono/http-exception";
import { rateLimiter } from "hono-rate-limiter";
import type { AppEnv } from "../types.ts";

const UNSAFE = new Set(["POST", "PUT", "PATCH", "DELETE"]);

/**
 * CSRF protection for the app's own routes (Better Auth checks its own). Cookie auth + JSON bodies:
 * - browsers mark cross-site requests with Sec-Fetch-Site; refuse those for anything that changes data
 * - when Origin is present it must be one of ours
 * - bodies must be JSON, so a cross-site <form> (text/plain, urlencoded) can never reach a handler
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
      if (hasBody && !c.req.header("content-type")?.toLowerCase().startsWith("application/json"))
        throw new HTTPException(415, { message: "Send JSON" });
    }
    await next();
  });
}

/** Notes can be up to ~300 KB of JSON; nothing else comes close. */
export const limitBody = bodyLimit({
  maxSize: 512 * 1024,
  onError: () => {
    throw new HTTPException(413, { message: "That request is too large" });
  },
});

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

/**
 * Sign-in attempts per account, whatever address they come from (IP limits alone are dodged by rotating
 * addresses). Generous enough that a real person never meets it; slows password guessing to a crawl.
 */
export const signInPerAccount = rateLimiter({
  windowMs: 15 * 60_000,
  limit: 10,
  standardHeaders: "draft-7",
  skip: (_c) =>
    !(process.env.NODE_ENV === "production" || process.env.RATE_LIMIT === "1" || process.env.RATE_LIMIT_TEST === "1"),
  keyGenerator: async (c) => {
    try {
      const body = (await c.req.raw.clone().json()) as { email?: unknown };
      return typeof body.email === "string" ? `signin:${body.email.trim().toLowerCase()}` : `signin-ip:${clientIp(c)}`;
    } catch {
      return `signin-ip:${clientIp(c)}`;
    }
  },
  message: { error: "Too many sign-in attempts. Try again in a few minutes or reset your password." },
});

const tooMany = { error: "Too many requests. Please wait a moment and try again." };
const userKey = (c: Context<AppEnv>) => (c.var.user ? `u:${c.var.user.id}` : `ip:${clientIp(c)}`);
const enabled = () => process.env.NODE_ENV !== "test" || process.env.RATE_LIMIT_TEST === "1";

/**
 * Per-user limits for the app API (Better Auth limits /api/auth itself). In-memory: fine for one server.
 * TODO(scale-out): move to a shared store (Redis/Upstash) when running more than one API instance.
 */
export const readLimit = rateLimiter<AppEnv>({
  windowMs: 60_000,
  limit: 300,
  standardHeaders: "draft-7",
  keyGenerator: (c) => `r:${userKey(c)}`,
  skip: (c) => !enabled() || UNSAFE.has(c.req.method),
  message: tooMany,
});
export const writeLimit = rateLimiter<AppEnv>({
  windowMs: 60_000,
  limit: () => (process.env.RATE_LIMIT_TEST === "1" ? 5 : 60),
  standardHeaders: "draft-7",
  keyGenerator: (c) => `w:${userKey(c)}`,
  skip: (c) => !enabled() || !UNSAFE.has(c.req.method),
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

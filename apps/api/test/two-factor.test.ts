import { createHmac } from "node:crypto";
import { eq, schema } from "@gawi/db";
import { afterAll, describe, expect, it } from "vitest";
import { req, setupApp, signUpWithWorkspace } from "./helpers.ts";

const { app, db } = setupApp();
afterAll(() => db.$pool.end());
const uniq = () => `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const PW = "correct-horse-1";
type H = Record<string, string>;

/** RFC 6238 TOTP (SHA-1, 6 digits, 30 s), computed from the URI the server hands out. */
function totp(uri: string, at = Date.now()) {
  const secret = new URL(uri).searchParams.get("secret")!;
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = "";
  for (const ch of secret.replace(/=+$/, "").toUpperCase()) bits += alphabet.indexOf(ch).toString(2).padStart(5, "0");
  const key = Buffer.from(bits.match(/.{8}/g)!.map((b) => Number.parseInt(b, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(at / 1000 / 30)));
  const h = createHmac("sha1", key).update(counter).digest();
  const o = h[h.length - 1]! & 0xf;
  return String((h.readUInt32BE(o) & 0x7fffffff) % 1_000_000).padStart(6, "0");
}
const cookieOf = (r: Response) =>
  r.headers
    .getSetCookie()
    .map((c) => c.split(";")[0]!)
    .filter((c) => !c.endsWith("="))
    .join("; ");
const signIn = (email: string) =>
  app.request("/api/auth/sign-in/email", {
    method: "POST",
    headers: { "content-type": "application/json", origin: "http://localhost:3000" },
    body: JSON.stringify({ email, password: PW }),
  });
const withCookie = (cookie: string): H => ({ cookie, origin: "http://localhost:3000" });

async function enable(u: { headers: H }) {
  const r = await req(app, "POST", "/api/auth/two-factor/enable", u.headers, { password: PW });
  expect(r.status).toBe(200);
  const { totpURI, backupCodes } = (await r.json()) as { totpURI: string; backupCodes: string[] };
  expect(totpURI).toMatch(/^otpauth:\/\/totp\/Gawi:/);
  // Not on until the first code is confirmed. Confirming replaces the session.
  const v = await req(app, "POST", "/api/auth/two-factor/verify-totp", u.headers, { code: totp(totpURI) });
  expect(v.status).toBe(200);
  return { totpURI, backupCodes, headers: { ...u.headers, cookie: cookieOf(v) || u.headers.cookie! } };
}

describe("two-step sign-in", () => {
  it("turns on only after a confirmed code, then sign-in needs a code before there is a session", async () => {
    const email = `tf-${uniq()}@example.com`;
    const u = await signUpWithWorkspace(app, email);
    const started = await req(app, "POST", "/api/auth/two-factor/enable", u.headers, { password: "wrong-pass-9" });
    expect(started.status).toBe(400);

    const on = await enable(u);
    const me = (await (await req(app, "GET", "/api/me", on.headers)).json()) as { user: { twoFactorEnabled: boolean } };
    expect(me.user.twoFactorEnabled).toBe(true);

    const first = await signIn(email);
    expect(first.status).toBe(200);
    expect(((await first.json()) as { twoFactorRedirect?: boolean }).twoFactorRedirect).toBe(true);
    const pending = cookieOf(first);
    expect(pending).not.toMatch(/session_token=/);
    expect((await req(app, "GET", "/api/me", withCookie(pending))).status).toBe(401);

    expect(
      (await req(app, "POST", "/api/auth/two-factor/verify-totp", withCookie(pending), { code: "000000" })).status,
    ).toBe(401);
    const ok = await req(app, "POST", "/api/auth/two-factor/verify-totp", withCookie(pending), {
      code: totp(on.totpURI),
    });
    expect(ok.status).toBe(200);
    expect((await req(app, "GET", "/api/me", withCookie(cookieOf(ok)))).status).toBe(200);
  });

  it("backup codes work once", async () => {
    const email = `tf-${uniq()}@example.com`;
    const on = await enable(await signUpWithWorkspace(app, email));
    const code = on.backupCodes[0]!;
    const once = await req(
      app,
      "POST",
      "/api/auth/two-factor/verify-backup-code",
      withCookie(cookieOf(await signIn(email))),
      { code },
    );
    expect(once.status).toBe(200);
    const twice = await req(
      app,
      "POST",
      "/api/auth/two-factor/verify-backup-code",
      withCookie(cookieOf(await signIn(email))),
      { code },
    );
    expect(twice.status).toBe(401);
  });

  it("locks sign-in after repeated wrong codes", async () => {
    const email = `tf-${uniq()}@example.com`;
    const on = await enable(await signUpWithWorkspace(app, email));
    // 5 tries per sign-in attempt; 10 wrong codes across attempts lock the account for 15 minutes.
    for (let round = 0; round < 2; round++) {
      const pending = withCookie(cookieOf(await signIn(email)));
      for (let i = 0; i < 5; i++)
        await req(app, "POST", "/api/auth/two-factor/verify-totp", pending, { code: "000000" });
      const spent = await req(app, "POST", "/api/auth/two-factor/verify-totp", pending, { code: totp(on.totpURI) });
      expect(spent.status).not.toBe(200);
    }
    const fresh = withCookie(cookieOf(await signIn(email)));
    const r = await req(app, "POST", "/api/auth/two-factor/verify-totp", fresh, { code: totp(on.totpURI) });
    expect(r.status).toBe(429);
  });

  it("needs the password to turn off; delete account still works; secrets never reach the export", async () => {
    const email = `tf-${uniq()}@example.com`;
    const u = await signUpWithWorkspace(app, email);
    const on = await enable(u);
    const text = await (await req(app, "GET", "/api/me/export", on.headers)).text();
    for (const s of ["secret", "backupCodes", "backup_codes", "otpauth", "two_factor"]) expect(text).not.toContain(s);

    expect(
      (await req(app, "POST", "/api/auth/two-factor/disable", on.headers, { password: "wrong-pass-9" })).status,
    ).toBe(400);
    const off = await req(app, "POST", "/api/auth/two-factor/disable", on.headers, { password: PW });
    expect(off.status).toBe(200);
    const after = { ...on.headers, cookie: cookieOf(off) || on.headers.cookie! };
    const again = await enable({ headers: after });
    expect((await req(app, "POST", "/api/me/delete", again.headers, { password: PW })).status).toBe(200);
    expect(await db.select().from(schema.twoFactor).where(eq(schema.twoFactor.userId, u.userId))).toHaveLength(0);
  });
});

describe("trust this device", () => {
  it("is refused by the server even if a client asks for it", async () => {
    const email = `tf-${uniq()}@example.com`;
    const on = await enable(await signUpWithWorkspace(app, email));
    const pending = cookieOf(await signIn(email));
    const r = await req(app, "POST", "/api/auth/two-factor/verify-totp", withCookie(pending), {
      code: totp(on.totpURI),
      trustDevice: true,
    });
    expect(r.status).toBe(200);
    expect(r.headers.getSetCookie().some((c) => /trust_device=[^;]+/.test(c) && !/trust_device=;/.test(c))).toBe(false);
    // Signing in again from the same browser still asks for a code.
    const again = await app.request("/api/auth/sign-in/email", {
      method: "POST",
      headers: { "content-type": "application/json", origin: "http://localhost:3000", cookie: cookieOf(r) },
      body: JSON.stringify({ email, password: PW }),
    });
    expect(((await again.json()) as { twoFactorRedirect?: boolean }).twoFactorRedirect).toBe(true);
  });
});

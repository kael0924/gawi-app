import { randomBytes } from "node:crypto";
import { eq, schema } from "@gawi/db";
import { draftFromAi } from "@gawi/validation";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { open, seal } from "../src/lib/secret-box.ts";
import { req, setupApp, signUpWithWorkspace } from "./helpers.ts";

const { app, db } = setupApp();
afterAll(() => db.$pool.end());
beforeAll(() => {
  process.env.AI_KEY_SECRET = randomBytes(32).toString("base64");
});
const uniq = () => `${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.com`;
const json = async <T>(r: Promise<Response> | Response) => (await (await r).json()) as T;
const KEY = `AIza${randomBytes(27).toString("base64url").slice(0, 35)}`;

const body = {
  text: "binayaran ko kay aling nena yung 250 para sa ulam kahapon gamit gcash",
  context: {
    trackers: [{ name: "Water", unit: "ml", type: "number" }],
    accounts: ["GCash", "Wallet"],
    categories: [{ name: "Dining out", kind: "expense" as const }],
  },
};
const answer = {
  kind: "money",
  type: "expense",
  amount: 250,
  payee: "Aling Nena",
  category: "Dining out",
  account: "GCash",
  daysAgo: 1,
};

/** Stands in for Google: the key check (models list) and generateContent. */
function mockGoogle(opts: { check?: number; generate?: number; reply?: unknown } = {}) {
  const real = globalThis.fetch;
  const sent: { url: string; key: string | null }[] = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = String(input instanceof Request ? input.url : input);
    if (!url.startsWith("https://generativelanguage.googleapis.com/")) return real(input, init);
    const key = new Headers(init?.headers).get("x-goog-api-key");
    sent.push({ url, key });
    if (url.includes(":generateContent")) {
      const reply = opts.reply ?? answer;
      return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(reply) }] } }] }), {
        status: opts.generate ?? 200,
      });
    }
    return new Response(JSON.stringify({ models: [] }), { status: opts.check ?? 200 });
  });
  return sent;
}

afterEach(() => vi.restoreAllMocks());

describe("quick log helper with the person's own Gemini key", () => {
  it("does nothing until a key is connected, and refuses keys Google rejects", async () => {
    const sent = mockGoogle({ check: 400 });
    const u = await signUpWithWorkspace(app, uniq());
    expect(await json(req(app, "GET", "/api/ai/quick-log", u.headers))).toMatchObject({
      connected: false,
      available: true,
    });
    expect((await req(app, "POST", "/api/ai/quick-log", u.headers, body)).status).toBe(403);
    // Bad shapes and a missing warning acceptance never reach Google.
    expect((await req(app, "PUT", "/api/ai/key", u.headers, { key: "nope", accepted: true })).status).toBe(400);
    expect((await req(app, "PUT", "/api/ai/key", u.headers, { key: KEY })).status).toBe(400);
    expect(sent).toHaveLength(0);
    expect((await req(app, "PUT", "/api/ai/key", u.headers, { key: KEY, accepted: true })).status).toBe(400);
    expect(sent).toHaveLength(1);
    const [row] = await db.select().from(schema.userAiKeys).where(eq(schema.userAiKeys.userId, u.userId));
    expect(row).toBeUndefined();
  });

  it("stores the key encrypted, never returns it, and uses it only for its owner", async () => {
    const sent = mockGoogle();
    const u = await signUpWithWorkspace(app, uniq());
    const other = await signUpWithWorkspace(app, uniq());
    const put = await req(app, "PUT", "/api/ai/key", u.headers, { key: KEY, accepted: true });
    const text = await put.text();
    expect(put.status).toBe(200);
    expect(text).not.toContain(KEY);
    expect(JSON.parse(text)).toMatchObject({
      connected: true,
      status: "ok",
      last4: KEY.slice(-4),
      masked: `${KEY.slice(0, 4)}••••••••${KEY.slice(-4)}`,
    });

    const [row] = await db.select().from(schema.userAiKeys).where(eq(schema.userAiKeys.userId, u.userId));
    expect(row!.secret).not.toContain(KEY);
    expect(row!.secret.startsWith("v1.")).toBe(true);
    const me = await json<{ preferences: { aiAssist: boolean } }>(req(app, "GET", "/api/me", u.headers));
    expect(me.preferences.aiAssist).toBe(true);
    expect(await (await req(app, "GET", "/api/ai/quick-log", u.headers)).text()).not.toContain(KEY);

    const r = await json<{ result: typeof answer }>(req(app, "POST", "/api/ai/quick-log", u.headers, body));
    expect(r.result).toEqual(answer);
    const call = sent.find((s) => s.url.includes(":generateContent"))!;
    expect(call.key).toBe(KEY);
    expect(call.url).not.toContain(KEY);
    // Someone else can't ride on it.
    expect((await req(app, "POST", "/api/ai/quick-log", other.headers, body)).status).toBe(403);

    // Disconnect deletes it.
    expect(await json(req(app, "DELETE", "/api/ai/key", u.headers))).toMatchObject({ connected: false });
    expect(await db.select().from(schema.userAiKeys).where(eq(schema.userAiKeys.userId, u.userId))).toHaveLength(0);
    expect((await req(app, "POST", "/api/ai/quick-log", u.headers, body)).status).toBe(403);
  });

  it("marks a key Google stops accepting, and passes on quota limits plainly", async () => {
    const u = await signUpWithWorkspace(app, uniq());
    mockGoogle();
    await req(app, "PUT", "/api/ai/key", u.headers, { key: KEY, accepted: true });
    vi.restoreAllMocks();
    mockGoogle({ generate: 429 });
    expect((await req(app, "POST", "/api/ai/quick-log", u.headers, body)).status).toBe(429);
    vi.restoreAllMocks();
    mockGoogle({ generate: 403 });
    expect((await req(app, "POST", "/api/ai/quick-log", u.headers, body)).status).toBe(403);
    expect(await json(req(app, "GET", "/api/ai/quick-log", u.headers))).toMatchObject({ status: "invalid" });
  });

  it("checks keys on the model with a free token count and explains a refused key type", async () => {
    const real = globalThis.fetch;
    const urls: string[] = [];
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input instanceof Request ? input.url : input);
      if (!url.startsWith("https://generativelanguage.googleapis.com/")) return real(input, init);
      urls.push(url);
      return new Response(
        JSON.stringify({
          error: { status: "UNAUTHENTICATED", details: [{ reason: "ACCESS_TOKEN_TYPE_UNSUPPORTED" }] },
        }),
        { status: 401 },
      );
    });
    const u = await signUpWithWorkspace(app, uniq());
    const r = await req(app, "PUT", "/api/ai/key", u.headers, { key: `AQ.${KEY}`, accepted: true });
    expect(r.status).toBe(400);
    expect(((await r.json()) as { error?: string; message?: string }).error ?? "").toMatch(/kind of key/);
    expect(urls[0]).toMatch(/:countTokens$/);
  });

  it("treats an odd answer as not sure", async () => {
    const u = await signUpWithWorkspace(app, uniq());
    mockGoogle({ reply: { kind: "money", amount: -5, payee: "x" } });
    await req(app, "PUT", "/api/ai/key", u.headers, { key: KEY, accepted: true });
    const odd = await json<{ result: { kind: string } }>(req(app, "POST", "/api/ai/quick-log", u.headers, body));
    expect(odd.result.kind).toBe("unknown");
  });

  it("only opens a sealed key for its owner and when untouched", () => {
    const sealed = seal(KEY, "user-a");
    expect(open(sealed, "user-a")).toBe(KEY);
    expect(open(sealed, "user-b")).toBeNull();
    const parts = sealed.split(".");
    parts[3] = Buffer.from("tampered").toString("base64url");
    expect(open(parts.join("."), "user-a")).toBeNull();
  });

  it("maps Gemini's names to the workspace's own records and drops names that don't match", () => {
    const ctx = {
      trackers: [{ id: "t1", name: "Water", unit: "ml", type: "number" }],
      accounts: [{ id: "a1", name: "GCash" }],
      categories: [{ id: "c1", name: "Dining out", kind: "expense" }],
    };
    expect(draftFromAi({ ...answer, kind: "money", type: "expense" }, ctx)).toEqual({
      kind: "money",
      type: "expense",
      amount: 25000,
      pesos: false,
      payee: "Aling Nena",
      categoryId: "c1",
      accountId: "a1",
      daysAgo: 1,
    });
    expect(draftFromAi({ kind: "money", amount: 99.5, account: "BPI", category: "Made up" }, ctx)).toMatchObject({
      amount: 9950,
      accountId: null,
      categoryId: null,
    });
    expect(draftFromAi({ kind: "tracker", tracker: "water", value: 500 }, ctx)).toEqual({
      kind: "tracker",
      trackerId: "t1",
      value: 500,
      daysAgo: 0,
    });
    expect(draftFromAi({ kind: "tracker", tracker: "Sleep", value: 480 }, ctx)).toEqual({ kind: "unknown" });
  });
});

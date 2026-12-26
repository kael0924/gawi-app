import { draftFromAi } from "@gawi/validation";
import { afterAll, afterEach, describe, expect, it, vi } from "vitest";
import { nextReset } from "../src/routes/ai.ts";
import { req, setupApp, signUpWithWorkspace } from "./helpers.ts";

const { app, db } = setupApp();
afterAll(() => db.$pool.end());
const uniq = () => `${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.com`;
const json = async <T>(r: Promise<Response> | Response) => (await (await r).json()) as T;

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

/** Stands in for Google: records what was sent and answers like generateContent. */
function mockGemini(status = 200, reply: unknown = answer) {
  const real = globalThis.fetch;
  const sent: { url: string; init: RequestInit }[] = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = String(input instanceof Request ? input.url : input);
    if (!url.startsWith("https://generativelanguage.googleapis.com/")) return real(input, init);
    sent.push({ url, init: init ?? {} });
    return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(reply) }] } }] }), {
      status,
    });
  });
  return sent;
}

afterEach(() => {
  vi.restoreAllMocks();
  delete process.env.GEMINI_API_KEY;
  delete process.env.AI_DAILY_PER_USER;
});

describe("quick log helper (Gemini, opt-in)", () => {
  it("never calls Gemini until the person turns it on, then caps them per day", async () => {
    process.env.GEMINI_API_KEY = "test-key";
    process.env.AI_DAILY_PER_USER = "2";
    const sent = mockGemini();
    const u = await signUpWithWorkspace(app, uniq());

    const status = await json<{ available: boolean; on: boolean; left: number }>(
      req(app, "GET", "/api/ai/quick-log", u.headers),
    );
    expect(status).toMatchObject({ available: true, on: false, left: 2 });
    expect((await req(app, "POST", "/api/ai/quick-log", u.headers, body)).status).toBe(403);
    expect(sent).toHaveLength(0);

    const prefs = await json<{ aiAssist: boolean }>(
      req(app, "PATCH", "/api/me/preferences", u.headers, { aiAssist: true }),
    );
    expect(prefs.aiAssist).toBe(true);

    const first = await json<{ result: typeof answer; left: number }>(
      req(app, "POST", "/api/ai/quick-log", u.headers, body),
    );
    expect(first).toMatchObject({ result: answer, left: 1 });
    expect(sent).toHaveLength(1);
    // The key goes in a header, never the URL, and only the line and names are sent.
    expect(sent[0]!.url).not.toContain("test-key");
    expect(JSON.parse(String(sent[0]!.init.body)).contents[0].parts[0].text).toBe(
      JSON.stringify({ line: body.text, ...body.context }),
    );

    expect((await req(app, "POST", "/api/ai/quick-log", u.headers, body)).status).toBe(200);
    const over = await req(app, "POST", "/api/ai/quick-log", u.headers, body);
    expect(over.status).toBe(429);
    // Moving to another timezone doesn't start a new day for the cap.
    await req(app, "PATCH", "/api/me", u.headers, { timezone: "Pacific/Kiritimati" });
    expect((await req(app, "POST", "/api/ai/quick-log", u.headers, body)).status).toBe(429);
    expect(sent).toHaveLength(2);

    // Turning it off stops it at once.
    await req(app, "PATCH", "/api/me/preferences", u.headers, { aiAssist: false });
    expect((await req(app, "POST", "/api/ai/quick-log", u.headers, body)).status).toBe(403);
  });

  it("doesn't count a lookup Google refused, and says so plainly", async () => {
    process.env.GEMINI_API_KEY = "test-key";
    process.env.AI_DAILY_PER_USER = "1";
    mockGemini(429);
    const u = await signUpWithWorkspace(app, uniq());
    await req(app, "PATCH", "/api/me/preferences", u.headers, { aiAssist: true });
    expect((await req(app, "POST", "/api/ai/quick-log", u.headers, body)).status).toBe(429);
    const status = await json<{ left: number }>(req(app, "GET", "/api/ai/quick-log", u.headers));
    expect(status.left).toBe(1);
  });

  it("answers 503 without a key, and treats an odd answer as not sure", async () => {
    const u = await signUpWithWorkspace(app, uniq());
    await req(app, "PATCH", "/api/me/preferences", u.headers, { aiAssist: true });
    expect((await req(app, "POST", "/api/ai/quick-log", u.headers, body)).status).toBe(503);

    process.env.GEMINI_API_KEY = "test-key";
    mockGemini(200, { kind: "money", amount: -5, payee: "x" });
    const odd = await json<{ result: { kind: string } }>(req(app, "POST", "/api/ai/quick-log", u.headers, body));
    expect(odd.result.kind).toBe("unknown");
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

  it("resets at the next midnight Pacific, in and out of daylight saving", () => {
    expect(nextReset(new Date("2027-01-15T12:00:00Z")).toISOString()).toBe("2027-01-16T08:00:00.000Z");
    expect(nextReset(new Date("2027-07-15T12:00:00Z")).toISOString()).toBe("2027-07-16T07:00:00.000Z");
    // 23:30 Pacific on Jan 15 is 07:30 UTC on Jan 16: the reset is that night's midnight, not a day later.
    expect(nextReset(new Date("2027-01-16T07:30:00Z")).toISOString()).toBe("2027-01-16T08:00:00.000Z");
  });
});

// Quick log helper (Gemini, with the person's own API key). The line goes to the API with only the names Gawi
// needs to match against; Gemini answers with names, never ids, and the app maps those to its own records. Nothing is saved:
// every answer opens the same review form as the in-app parser.
import { z } from "zod";
import { MEALS as MEAL_VALUES, type Meal } from "./food.ts";
import type { QuickLogContext, QuickLogDraft } from "./quick-log.ts";

export const AI_MAX_TEXT = 300;

const name = z.string().trim().min(1).max(80);

/** A Google AI Studio key ("AIza…" today; newer formats may contain dots). Checked loosely; Google decides. */
export const aiKeyInput = z
  .object({
    key: z
      .string()
      .trim()
      .regex(/^[A-Za-z0-9._-]{30,200}$/, "That doesn't look like a Gemini API key. Copy it again from AI Studio"),
    /** The person read Google's data-use warning. */
    accepted: z.literal(true),
  })
  .strict();
export const aiQuickLogInput = z
  .object({
    text: z.string().trim().min(1, "Type what happened").max(AI_MAX_TEXT, `Keep it under ${AI_MAX_TEXT} characters`),
    context: z
      .object({
        trackers: z.array(z.object({ name, unit: z.string().max(20), type: z.string().max(20) }).strict()).max(50),
        accounts: z.array(name).max(50),
        categories: z.array(z.object({ name, kind: z.enum(["expense", "income"]) }).strict()).max(100),
      })
      .strict(),
  })
  .strict();
export type AiQuickLogInput = z.infer<typeof aiQuickLogInput>;

const opt = <T extends z.ZodType>(t: T) => t.nullish();
/** What Gemini must answer. Checked again here, so a bad or odd answer becomes "not sure" instead of a crash. */
export const aiQuickLogResult = z.object({
  kind: z.enum(["money", "tracker", "food", "task", "unknown"]),
  type: opt(z.enum(["expense", "income"])),
  /** Whole currency units (pesos), not centavos. */
  amount: opt(z.number().positive().max(100_000_000)),
  payee: opt(z.string().max(120)),
  category: opt(z.string().max(120)),
  account: opt(z.string().max(120)),
  tracker: opt(z.string().max(120)),
  value: opt(z.number().min(0).max(1_000_000)),
  food: opt(z.string().max(120)),
  meal: opt(z.enum(MEAL_VALUES)),
  servings: opt(z.number().positive().max(50)),
  daysAgo: opt(z.number().int().min(0).max(7)),
  task: opt(z.string().max(200)),
});
export type AiQuickLogResult = z.infer<typeof aiQuickLogResult>;

/** The JSON schema sent to Gemini (structured output), matching aiQuickLogResult. */
export const AI_QUICK_LOG_JSON_SCHEMA = {
  type: "object",
  properties: {
    kind: { type: "string", enum: ["money", "tracker", "food", "task", "unknown"] },
    type: { type: "string", enum: ["expense", "income"] },
    amount: { type: "number", description: "Money amount in whole units, e.g. 250 or 99.5" },
    payee: { type: "string", description: "Short shop, person or thing paid, in title case" },
    category: { type: "string", description: "Exactly one of the given category names, or omit" },
    account: { type: "string", description: "Exactly one of the given account names, or omit" },
    tracker: { type: "string", description: "Exactly one of the given tracker names" },
    value: { type: "number", description: "Tracker value in the tracker's own unit; duration trackers use minutes" },
    food: { type: "string", description: "What was eaten, as a short search phrase" },
    meal: { type: "string", enum: [...MEAL_VALUES] },
    servings: { type: "number" },
    daysAgo: { type: "integer", minimum: 0, maximum: 7, description: "0 today, 1 yesterday" },
    task: { type: "string", description: "The to-do, in the person's words" },
  },
  required: ["kind"],
} as const;

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** Turns Gemini's answer into the same draft the in-app parser makes; names that don't match are dropped. */
export function draftFromAi(r: AiQuickLogResult, ctx: QuickLogContext): QuickLogDraft {
  const daysAgo = r.daysAgo ?? 0;
  switch (r.kind) {
    case "money": {
      if (!r.amount) return { kind: "unknown" };
      const type = r.type ?? "expense";
      return {
        kind: "money",
        type,
        amount: Math.round(r.amount * 100),
        pesos: false,
        payee: (r.payee ?? "").trim().slice(0, 80),
        categoryId:
          (r.category && ctx.categories.find((c) => c.kind === type && same(c.name, r.category!))?.id) || null,
        accountId: (r.account && ctx.accounts.find((a) => same(a.name, r.account!))?.id) || null,
        daysAgo,
      };
    }
    case "tracker": {
      const t = r.tracker ? ctx.trackers.find((x) => same(x.name, r.tracker!)) : undefined;
      if (!t) return { kind: "unknown" };
      return { kind: "tracker", trackerId: t.id, value: r.value ?? null, daysAgo };
    }
    case "food": {
      const query = (r.food ?? "").trim().slice(0, 80);
      if (!query) return { kind: "unknown" };
      return { kind: "food", query, meal: (r.meal ?? null) as Meal | null, servings: r.servings ?? 1, daysAgo };
    }
    case "task": {
      const text = (r.task ?? "").trim();
      return text ? { kind: "task", text } : { kind: "unknown" };
    }
    default:
      return { kind: "unknown" };
  }
}

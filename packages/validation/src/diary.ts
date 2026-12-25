import { z } from "zod";
import { tiptapDoc } from "./notes.ts";

export const MOODS = ["Rough", "Low", "Okay", "Good", "Great"] as const;

/** Optional writing prompts. The chosen one is stored with the entry. */
export const DIARY_PROMPTS = [
  "What made today good?",
  "What are you grateful for today?",
  "What did you learn today?",
  "Who made your day easier?",
  "What would you do differently?",
  "What are you looking forward to?",
] as const;

const realDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD")
  .refine(
    (d) => !Number.isNaN(Date.parse(`${d}T00:00:00Z`)) && new Date(`${d}T00:00:00Z`).toISOString().startsWith(d),
    "Not a real date",
  );

export const diaryDateParam = z.object({ date: realDate });
export const diaryEntryInput = z.object({
  mood: z.number().int().min(1).max(5).nullable().optional(),
  content: tiptapDoc.optional(),
  prompt: z.string().trim().max(200).nullable().optional(),
  tags: z.array(z.string().trim().min(1).max(30)).max(10).optional(),
});
export const diaryMonthQuery = z.object({ month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Use YYYY-MM") });
export const diarySearchQuery = z.object({ q: z.string().trim().min(1).max(100) });
export const diaryOnThisDayQuery = z.object({ date: realDate });

export type DiaryEntryInput = z.input<typeof diaryEntryInput>;

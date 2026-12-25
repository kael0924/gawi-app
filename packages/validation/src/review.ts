import { z } from "zod";
import { localDateSchema } from "./common.ts";

/** A review covers at most a (leap) year. */
export const REVIEW_MAX_DAYS = 366;
/** Days with entries a new account needs before its first review says anything about change. */
export const REVIEW_MIN_DAYS = 14;

const spanDays = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000) + 1;

const checkRange = (r: { from: string; to: string }, ctx: z.RefinementCtx, path: string[] = []) => {
  if (r.to < r.from) ctx.addIssue({ code: "custom", message: "The end is before the start", path: [...path, "to"] });
  else if (spanDays(r.from, r.to) > REVIEW_MAX_DAYS)
    ctx.addIssue({ code: "custom", message: `Pick ${REVIEW_MAX_DAYS} days or fewer`, path: [...path, "to"] });
};

export const reviewQuery = z
  .object({ from: localDateSchema, to: localDateSchema })
  .superRefine((r, ctx) => checkRange(r, ctx));

/** "2025-01-01..2025-12-31", so a comparison is a shareable link. */
const rangeText = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}\.\.\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD..YYYY-MM-DD")
  .transform((s) => {
    const [from, to] = s.split("..") as [string, string];
    return { from, to };
  })
  .pipe(z.object({ from: localDateSchema, to: localDateSchema }).superRefine((r, ctx) => checkRange(r, ctx)));

export const compareQuery = z.object({ a: rangeText, b: rangeText });

import { z } from "zod";
import { localDateSchema } from "./common.ts";

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use HH:MM");

/** Longest range one calendar request may cover (a 6-week month grid is 42 days). */
export const CALENDAR_MAX_RANGE_DAYS = 93;
/** Longest an all-day event may span. */
export const EVENT_MAX_DAYS = 31;
export const EVENT_KINDS = ["event", "task", "bill", "loan"] as const;

/** Suggested tags, each with its colour token. Any other tag gets a colour picked from its name. */
export const EVENT_TAGS = [
  { name: "Salary", color: "money" },
  { name: "Bills", color: "food" },
  { name: "Birthday", color: "rose" },
  { name: "Work", color: "sleep" },
  { name: "Personal", color: "water" },
  { name: "Health", color: "habit" },
  { name: "Holiday", color: "task" },
] as const;
export const TAG_COLORS = ["money", "food", "rose", "sleep", "water", "habit", "task"] as const;
export type TagColor = (typeof TAG_COLORS)[number];
/** The colour of a tag: a suggested tag's own, otherwise a stable pick from its name. */
export function tagColor(tag: string): TagColor {
  const known = EVENT_TAGS.find((t) => t.name.toLowerCase() === tag.trim().toLowerCase());
  if (known) return known.color;
  let h = 0;
  for (const ch of tag.trim().toLowerCase()) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return TAG_COLORS[h % TAG_COLORS.length]!;
}

const eventBase = z.object({
  title: z.string().trim().min(1, "Give it a title").max(200),
  notes: z.string().max(5000).nullable().optional(),
  location: z.string().trim().max(200).nullable().optional(),
  startDate: localDateSchema,
  /** Inclusive last day; all-day events only. */
  endDate: localDateSchema.nullable().optional(),
  allDay: z.boolean().default(true),
  startTime: time.nullable().optional(),
  endTime: time.nullable().optional(),
  recurrence: z.string().max(120).nullable().optional(),
  tag: z.string().trim().max(24, "At most 24 characters").nullable().optional(),
});

type Shape = {
  allDay?: boolean;
  startDate?: string;
  endDate?: string | null;
  startTime?: string | null;
  endTime?: string | null;
};
function checkShape(e: Shape, ctx: z.RefinementCtx) {
  if (e.allDay === false && !e.startTime)
    ctx.addIssue({ code: "custom", path: ["startTime"], message: "Pick a start time" });
  if (e.startTime && e.endTime && e.endTime <= e.startTime)
    ctx.addIssue({ code: "custom", path: ["endTime"], message: "End after it starts" });
  if (e.startDate && e.endDate) {
    if (e.endDate < e.startDate)
      ctx.addIssue({ code: "custom", path: ["endDate"], message: "End on or after the start" });
    const days = (Date.parse(e.endDate) - Date.parse(e.startDate)) / 86_400_000;
    if (days >= EVENT_MAX_DAYS)
      ctx.addIssue({ code: "custom", path: ["endDate"], message: `At most ${EVENT_MAX_DAYS} days` });
  }
}

export const eventInput = eventBase.superRefine(checkShape);
export type EventInput = z.infer<typeof eventInput>;
// No default here: a patch that leaves out allDay must keep the event's own value, not reset it to all day.
export const eventUpdate = eventBase.extend({ allDay: z.boolean().optional() }).partial().superRefine(checkShape);
export type EventUpdate = z.infer<typeof eventUpdate>;

export const calendarQuery = z
  .object({ from: localDateSchema, to: localDateSchema })
  .refine((q) => q.to >= q.from, { message: "to must be on or after from", path: ["to"] })
  .refine((q) => (Date.parse(q.to) - Date.parse(q.from)) / 86_400_000 < CALENDAR_MAX_RANGE_DAYS, {
    message: `At most ${CALENDAR_MAX_RANGE_DAYS} days`,
    path: ["to"],
  });

/** Deleting one day of a repeating event skips it; without `on` the whole event goes. */
export const eventDeleteQuery = z.object({ on: localDateSchema.optional() });

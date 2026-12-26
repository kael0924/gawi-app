import { z } from "zod";
import { localDateSchema } from "./common.ts";

export const TRACKER_TYPES = ["number", "duration", "yes_no", "rating"] as const;
export const AGGREGATIONS = ["sum", "avg", "latest"] as const;
export const DIRECTIONS = ["increase", "decrease"] as const;
export const SCHEDULES = ["daily", "days", "weekly"] as const;
export const PRESET_KEYS = ["water", "weight", "sleep", "exercise", "habit", "skill"] as const;

export type TrackerType = (typeof TRACKER_TYPES)[number];
export type Aggregation = (typeof AGGREGATIONS)[number];
export type Direction = (typeof DIRECTIONS)[number];

export const trackerInput = z
  .object({
    name: z.string().trim().min(1, "Give it a name").max(60),
    type: z.enum(TRACKER_TYPES),
    unit: z.string().trim().max(20).default(""),
    aggregation: z.enum(AGGREGATIONS),
    goalValue: z.number().positive().nullable().default(null),
    direction: z.enum(DIRECTIONS).default("increase"),
    schedule: z.enum(SCHEDULES).default("daily"),
    /** 0 = Sunday … 6 = Saturday, used when schedule is "days". */
    days: z.array(z.number().int().min(0).max(6)).max(7).default([]),
    quickAdd: z.array(z.number().positive()).max(4).default([]),
    icon: z.string().max(30).default("target"),
    color: z.string().max(20).default("task"),
    category: z.enum(["health", "habit", "skill", "custom"]).default("custom"),
    presetKey: z.enum(PRESET_KEYS).nullable().default(null),
  })
  .refine((t) => t.type !== "rating" || t.goalValue === null || t.goalValue <= 10, {
    path: ["goalValue"],
    message: "Ratings go up to 10",
  })
  .refine((t) => t.schedule !== "days" || t.days.length > 0, { path: ["days"], message: "Pick at least one day" });
export type TrackerInput = z.infer<typeof trackerInput>;
export const trackerUpdate = z.object({
  name: z.string().trim().min(1).max(60).optional(),
  unit: z.string().trim().max(20).optional(),
  goalValue: z.number().positive().nullable().optional(),
  direction: z.enum(DIRECTIONS).optional(),
  schedule: z.enum(SCHEDULES).optional(),
  days: z.array(z.number().int().min(0).max(6)).max(7).optional(),
  quickAdd: z.array(z.number().positive()).max(4).optional(),
  archived: z.boolean().optional(),
});

export const entryInput = z.object({
  value: z.number().finite().min(0).max(1_000_000),
  /** ISO timestamp; defaults to now. For durations with a time range, this is the start. */
  occurredAt: z.iso.datetime({ offset: true }).optional(),
  endedAt: z.iso.datetime({ offset: true }).optional(),
  note: z.string().trim().max(500).optional(),
});
export type EntryInput = z.infer<typeof entryInput>;
/** Fixing a logged entry: any of its value, time, end time or note. */
export const entryUpdate = entryInput
  .extend({ endedAt: entryInput.shape.endedAt.nullable(), note: entryInput.shape.note.nullable() })
  .partial();
export type EntryUpdate = z.infer<typeof entryUpdate>;

const realDate = localDateSchema.refine(
  (d) => new Date(`${d}T00:00:00Z`).toISOString().startsWith(d),
  "Not a real date",
);
export const trackerDetailQuery = z
  .object({
    from: realDate.optional(),
    to: realDate.optional(),
    /** Days of history ending today, used when `from` is not given. */
    days: z.coerce.number().int().min(7).max(400).default(90),
    /** Baseline for "then vs now": first entry, start of year, or a date. */
    baseline: z.union([z.enum(["first", "year"]), realDate]).default("first"),
  })
  .refine((q) => !q.from || !q.to || (q.from <= q.to && (Date.parse(q.to) - Date.parse(q.from)) / 864e5 < 400), {
    path: ["from"],
    message: "Pick a range of up to 400 days",
  });

/** Presets offered when creating a tracker (PLAN §7). */
export const PRESETS: Record<(typeof PRESET_KEYS)[number], TrackerInput> = {
  water: {
    name: "Water",
    type: "number",
    unit: "ml",
    aggregation: "sum",
    goalValue: 3000,
    direction: "increase",
    schedule: "daily",
    days: [],
    quickAdd: [250, 500],
    icon: "droplet",
    color: "water",
    category: "health",
    presetKey: "water",
  },
  weight: {
    name: "Weight",
    type: "number",
    unit: "kg",
    aggregation: "latest",
    goalValue: null,
    direction: "decrease",
    schedule: "daily",
    days: [],
    quickAdd: [],
    icon: "scale",
    color: "habit",
    category: "health",
    presetKey: "weight",
  },
  sleep: {
    name: "Sleep",
    type: "duration",
    unit: "min",
    aggregation: "sum",
    goalValue: 480,
    direction: "increase",
    schedule: "daily",
    days: [],
    quickAdd: [],
    icon: "moon",
    color: "sleep",
    category: "health",
    presetKey: "sleep",
  },
  exercise: {
    name: "Exercise",
    type: "duration",
    unit: "min",
    aggregation: "sum",
    goalValue: 30,
    direction: "increase",
    schedule: "days",
    days: [1, 2, 3, 4, 5],
    quickAdd: [15, 30],
    icon: "dumbbell",
    color: "habit",
    category: "health",
    presetKey: "exercise",
  },
  habit: {
    name: "",
    type: "yes_no",
    unit: "",
    aggregation: "latest",
    goalValue: 1,
    direction: "increase",
    schedule: "daily",
    days: [],
    quickAdd: [],
    icon: "check",
    color: "habit",
    category: "habit",
    presetKey: "habit",
  },
  skill: {
    name: "",
    type: "rating",
    unit: "/10",
    aggregation: "latest",
    goalValue: 10,
    direction: "increase",
    schedule: "weekly",
    days: [],
    quickAdd: [],
    icon: "gauge",
    color: "task",
    category: "skill",
    presetKey: "skill",
  },
};

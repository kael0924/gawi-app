import { z } from "zod";
import { localDateSchema } from "./common.ts";

export const GOAL_SIZES = ["small", "medium", "big"] as const;
export type GoalSize = (typeof GOAL_SIZES)[number];
export const GOAL_SIZE_LABEL: Record<GoalSize, string> = { small: "Small", medium: "Medium", big: "Big" };
/** Finishing bonus per size (PLAN game rules). Each step gives GOAL_STEP_XP. */
export const GOAL_BONUS: Record<GoalSize, number> = { small: 100, medium: 300, big: 750 };
export const GOAL_STEP_XP = 20;
/**
 * Fairness rules (chosen 2026-12-25, not in the plan): a size needs at least this many steps for its bonus,
 * and the bonus is paid once the goal is at least GOAL_BONUS_WAIT_DAYS old, so a goal can't be made and
 * finished in one go for a big bonus. A smaller bonus is paid when a goal has fewer steps than its size needs.
 */
export const GOAL_MIN_STEPS: Record<GoalSize, number> = { small: 1, medium: 3, big: 5 };
export const GOAL_BONUS_WAIT_DAYS = 7;
export const GOAL_MAX_STEPS = 20;
export const GOAL_MAX_PER_YEAR = 25;

export const GOAL_STATUSES = ["active", "done", "paused", "dropped"] as const;
export type GoalStatus = (typeof GOAL_STATUSES)[number];

export const GOAL_LINK_TYPES = ["tracker", "savings", "loan", "debt"] as const;
export type GoalLinkType = (typeof GOAL_LINK_TYPES)[number];

/** The size the app suggests from the step count and the time span (PLAN: the user still chooses). */
export function suggestSize(steps: number, months: number): GoalSize {
  if (steps >= 10 || months >= 12) return steps >= GOAL_MIN_STEPS.big ? "big" : steps >= 3 ? "medium" : "small";
  if (steps < 5 && months < 3) return "small";
  return steps >= GOAL_MIN_STEPS.medium ? "medium" : "small";
}

/** The size whose bonus is paid: the chosen one, or smaller when the goal has too few steps for it. */
export function bonusSize(size: GoalSize, steps: number): GoalSize {
  if (size === "big" && steps >= GOAL_MIN_STEPS.big) return "big";
  if (size !== "small" && steps >= GOAL_MIN_STEPS.medium) return "medium";
  return "small";
}

const linkInput = z.object({
  type: z.enum(GOAL_LINK_TYPES),
  id: z.uuid(),
  /** Tracker unit (minutes for durations), or pesos for savings. */
  target: z.number().finite().min(-1e9).max(1e12),
});

export const goalStepInput = z.object({
  title: z.string().trim().min(1, "Name the step").max(120),
  dueDate: localDateSchema.nullable().optional(),
  link: linkInput.nullable().optional(),
});
export const goalStepUpdate = z
  .object({
    title: goalStepInput.shape.title,
    dueDate: goalStepInput.shape.dueDate,
    link: goalStepInput.shape.link,
    done: z.boolean(),
  })
  .partial();

export const goalInput = z.object({
  title: z.string().trim().min(1, "Give the goal a title").max(120),
  why: z.string().trim().max(1000).nullable().optional(),
  size: z.enum(GOAL_SIZES),
  startDate: localDateSchema.optional(),
  dueDate: localDateSchema,
  steps: z.array(goalStepInput).min(1, "Add at least one step").max(GOAL_MAX_STEPS),
});
export const goalUpdate = z
  .object({
    title: goalInput.shape.title,
    why: goalInput.shape.why,
    size: goalInput.shape.size,
    dueDate: goalInput.shape.dueDate,
    status: z.enum(["active", "paused", "dropped"]),
  })
  .partial();
export const goalListQuery = z.object({ year: z.coerce.number().int().min(2000).max(2100).optional() });
export const goalStepsOrder = z.object({ ids: z.array(z.uuid()).min(1).max(GOAL_MAX_STEPS) });
export const goalStepParam = z.object({ id: z.uuid(), stepId: z.uuid() });

export type GoalInput = z.infer<typeof goalInput>;
export type GoalStepInput = z.infer<typeof goalStepInput>;

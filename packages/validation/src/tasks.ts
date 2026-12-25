import { z } from "zod";
import { localDateSchema } from "./common.ts";

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use HH:MM");
const subtask = z.object({
  id: z.string().min(1).max(40),
  title: z.string().trim().min(1).max(200),
  done: z.boolean(),
});

export const taskInput = z.object({
  title: z.string().trim().min(1, "Give it a title").max(200),
  notes: z.string().max(5000).nullable().optional(),
  listId: z.uuid().nullable().optional(),
  dueDate: localDateSchema.nullable().optional(),
  dueTime: time.nullable().optional(),
  priority: z.number().int().min(0).max(3).optional(),
  assigneeId: z.uuid().nullable().optional(),
  recurrence: z.string().max(200).nullable().optional(),
  subtasks: z.array(subtask).max(50).optional(),
});
export type TaskInput = z.infer<typeof taskInput>;

export const taskUpdate = taskInput.partial().extend({ status: z.enum(["todo", "doing", "done"]).optional() });
export type TaskUpdate = z.infer<typeof taskUpdate>;

export const TASK_VIEWS = ["today", "upcoming", "inbox", "completed", "all"] as const;
export const taskQuery = z.object({
  view: z.enum(TASK_VIEWS).default("all"),
  list: z.uuid().optional(),
  q: z.string().trim().max(100).optional(),
});

export const taskListInput = z.object({
  name: z.string().trim().min(1, "Give it a name").max(40),
  color: z.string().max(20).optional(),
});

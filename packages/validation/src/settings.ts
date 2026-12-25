import { z } from "zod";

export const THEMES = ["light", "dark", "system"] as const;

export const preferencesInput = z
  .object({
    theme: z.enum(THEMES),
    showXp: z.boolean(),
    celebrations: z.boolean(),
  })
  .partial()
  .strict()
  .refine((p) => Object.keys(p).length > 0, "Nothing to change");

export const NAME_MAX = 60;
export const profileInput = z
  .object({
    name: z.string().trim().min(1, "Enter your name").max(NAME_MAX, `Up to ${NAME_MAX} characters`),
    timezone: z.string().min(1).max(64),
  })
  .partial()
  .strict()
  .refine((p) => Object.keys(p).length > 0, "Nothing to change");

export const deleteAccountInput = z.object({ password: z.string().min(1, "Enter your password").max(256) }).strict();

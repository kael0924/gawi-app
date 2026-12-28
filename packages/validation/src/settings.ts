import { z } from "zod";

export const THEMES = ["light", "dark", "system"] as const;

/** Modules a person can leave out of their sidebar. Today, Progress and Review always stay. */
export const HIDEABLE_MODULES = ["trackers", "food", "goals", "tasks", "calendar", "money", "notes", "diary"] as const;
export type HideableModule = (typeof HIDEABLE_MODULES)[number];

/** How soon locked notes lock again: after this much idle time, or as soon as the tab is hidden. */
export const AUTO_LOCK = ["1m", "5m", "15m", "blur"] as const;
export type AutoLock = (typeof AUTO_LOCK)[number];

export const preferencesInput = z
  .object({
    theme: z.enum(THEMES),
    showXp: z.boolean(),
    celebrations: z.boolean(),
    hiddenModules: z.array(z.enum(HIDEABLE_MODULES)).max(HIDEABLE_MODULES.length),
    notesAutoLock: z.enum(AUTO_LOCK),
    /** Ask for a fingerprint (or the vault passphrase) each time the Diary opens. */
    diaryLock: z.boolean(),
    /** true marks onboarding done (finished or skipped); it can't be undone from the client. */
    onboarded: z.literal(true),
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

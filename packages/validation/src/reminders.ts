import { z } from "zod";

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use HH:MM");

/** Most reminders one person may put on one task or tracker, and in total. */
export const REMINDERS_PER_TARGET = 5;
export const REMINDERS_PER_USER = 300;
/** Browsers one person may receive push on. */
export const PUSH_SUBSCRIPTIONS_PER_USER = 10;

/** Choices offered for a task: minutes before it's due. Date-only tasks count from 9:00 AM on the day. */
export const TASK_OFFSETS = [0, 10, 30, 60, 120, 24 * 60, 2 * 24 * 60, 7 * 24 * 60] as const;

export const reminderInput = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("task"),
    targetId: z.uuid(),
    offsetMinutes: z
      .number()
      .int()
      .min(0)
      .max(7 * 24 * 60),
  }),
  z.object({
    kind: z.literal("tracker"),
    targetId: z.uuid(),
    time,
    days: z
      .array(z.number().int().min(0).max(6))
      .max(7)
      .default([])
      .transform((d) => [...new Set(d)].sort()),
    onlyIfNotDone: z.boolean().default(true),
  }),
]);
export const reminderListQuery = z.object({ kind: z.enum(["task", "tracker"]), targetId: z.uuid() });

export const notificationSettingsInput = z
  .object({
    reminders: z.boolean(),
    bills: z.boolean(),
    events: z.boolean().default(true),
    emailDigest: z.boolean().default(true),
    quietEnabled: z.boolean(),
    quietFrom: time,
    quietTo: time,
  })
  .refine((s) => s.quietFrom !== s.quietTo, { message: "Quiet hours need a start and an end", path: ["quietTo"] });

/**
 * Push services the server will deliver to. The endpoint comes from the browser, so anything else is refused
 * (the server makes a request to this URL).
 */
const PUSH_HOSTS = [
  /^fcm\.googleapis\.com$/,
  /^android\.googleapis\.com$/,
  /^updates\.push\.services\.mozilla\.com$/,
  /^web\.push\.apple\.com$/,
  /^[a-z0-9-]+\.notify\.windows\.com$/,
];
export const isPushEndpoint = (endpoint: string) => {
  // https, a plain host (no port, no user info), then a path. Anything else is refused outright.
  const m = /^https:\/\/([a-z0-9.-]+)\/[A-Za-z0-9._~:/?#[\]@!$&'()*+,;=%-]*$/.exec(endpoint);
  return !!m && PUSH_HOSTS.some((h) => h.test(m[1]!));
};

const b64url = z.string().regex(/^[A-Za-z0-9_-]+=*$/, "Invalid key");
export const pushSubscriptionInput = z.object({
  endpoint: z.string().max(1000).refine(isPushEndpoint, "This browser's push service isn't supported"),
  keys: z.object({ p256dh: b64url.max(200), auth: b64url.max(100) }),
  label: z.string().trim().max(60).default(""),
});
export const pushUnsubscribeInput = z.object({ endpoint: z.string().max(1000) });

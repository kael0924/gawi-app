// Web push delivery. Injected into the scheduler so tests never touch the network.
import { and, type Db, eq, gt, inArray, schema } from "@gawi/db";
import { sendNotification } from "web-push";

const PS = schema.pushSubscriptions;

export type PushTarget = { endpoint: string; p256dh: string; auth: string };
export type Payload = { title: string; body: string; url: string; tag: string };
export type PushResult = "ok" | "gone" | "failed";
export type Sender = (sub: PushTarget, payload: Payload) => Promise<PushResult>;

/** The public key the browser subscribes with, or null when push isn't configured (bell still works). */
export const vapidPublicKey = () => process.env.VAPID_PUBLIC_KEY || null;

/** Real sender from env. Null without keys: notifications then stay in the app. */
export function webPushSender(): Sender | null {
  const pub = process.env.VAPID_PUBLIC_KEY;
  const priv = process.env.VAPID_PRIVATE_KEY;
  if (!pub || !priv) return null;
  // The subject is sent to push services in clear: a project contact from env, never a user's email.
  const subject = process.env.VAPID_SUBJECT || "mailto:reminders@gawi.invalid";
  const vapidDetails = { subject, publicKey: pub, privateKey: priv };
  return async (sub, payload) => {
    try {
      await sendNotification(
        { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
        JSON.stringify(payload),
        // A reminder is useless a day late; the topic lets a newer copy replace an older one.
        { vapidDetails, TTL: 6 * 3600, urgency: "normal", timeout: 10_000 },
      );
      return "ok";
    } catch (e) {
      const status = (e as { statusCode?: number }).statusCode;
      if (status === 404 || status === 410) return "gone";
      console.warn(`Web push failed (${status ?? "no response"}) via ${new URL(sub.endpoint).host}`);
      return "failed";
    }
  };
}

/** Sends to each of a user's browsers; drops ones the push service says are gone. True if any received it. */
export async function pushTo(db: Db, send: Sender, subs: (PushTarget & { id: string })[], payload: Payload) {
  let any = false;
  for (const sub of subs) {
    const r = await send(sub, payload);
    if (r === "ok") {
      any = true;
      await db.update(PS).set({ lastSuccessAt: new Date() }).where(eq(PS.id, sub.id));
    } else if (r === "gone") await db.delete(PS).where(eq(PS.id, sub.id));
  }
  return any;
}

/** Browsers to deliver to: only those whose sign-in is still live. Signed out or expired → nothing. */
export async function liveSubscriptions(db: Db, userIds: string[], now: Date) {
  if (!userIds.length) return [];
  return db
    .select({
      id: PS.id,
      userId: PS.userId,
      endpoint: PS.endpoint,
      p256dh: PS.p256dh,
      auth: PS.auth,
    })
    .from(PS)
    .innerJoin(schema.session, and(eq(schema.session.id, PS.sessionId), gt(schema.session.expiresAt, now)))
    .where(inArray(PS.userId, userIds));
}

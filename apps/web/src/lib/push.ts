"use client";
// Browser side of web push: the service worker, permission and the subscription.
import { call, client } from "./client";

const p = client.api.notifications.push;

export type PushState = "unsupported" | "ios-install" | "denied" | "off" | "on" | "desktop";

/** Inside the Gawi Mac app, which shows reminders as Mac notifications itself (its preload sets this). */
type Desktop = { notifications?: boolean; refresh?: () => void };
const desktop = () => (typeof window !== "undefined" ? (window as { gawiDesktop?: Desktop }).gawiDesktop : undefined);
export const inDesktopApp = () => !!desktop()?.notifications;
/** In the Mac app, fetch its reminder list again now (after a change), instead of at the next hourly refresh. */
export const desktopRefresh = () => desktop()?.refresh?.();

export const pushSupported = () =>
  typeof window !== "undefined" && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

const isIos = () => typeof navigator !== "undefined" && /iPad|iPhone|iPod/.test(navigator.userAgent);
const standalone = () =>
  typeof window !== "undefined" &&
  (window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as { standalone?: boolean }).standalone === true);

export async function currentSubscription() {
  if (!pushSupported()) return null;
  const reg = await navigator.serviceWorker.getRegistration("/");
  return reg ? reg.pushManager.getSubscription() : null;
}

/** "on" only when this browser is subscribed AND the server has it for the signed-in person. */
export async function pushState(serverEndpoints: string[]): Promise<PushState> {
  // iPhone and iPad only allow push for a site added to the Home Screen.
  if (inDesktopApp()) return "desktop";
  if (isIos() && !standalone()) return "ios-install";
  if (!pushSupported()) return "unsupported";
  if (Notification.permission === "denied") return "denied";
  const sub = await currentSubscription();
  return sub && serverEndpoints.includes(sub.endpoint) ? "on" : "off";
}

function keyBytes(base64url: string) {
  const pad = "=".repeat((4 - (base64url.length % 4)) % 4);
  const raw = atob((base64url + pad).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

export function browserLabel() {
  const ua = navigator.userAgent;
  const browser = /Edg\//.test(ua)
    ? "Edge"
    : /Firefox\//.test(ua)
      ? "Firefox"
      : /Chrome\//.test(ua)
        ? "Chrome"
        : /Safari\//.test(ua)
          ? "Safari"
          : "Browser";
  const os = /iPhone|iPad|iPod/.test(ua)
    ? "iOS"
    : /Android/.test(ua)
      ? "Android"
      : /Mac OS X/.test(ua)
        ? "macOS"
        : /Windows/.test(ua)
          ? "Windows"
          : /Linux/.test(ua)
            ? "Linux"
            : "";
  return os ? `${browser} on ${os}` : browser;
}

/** Asks permission (must follow a click), subscribes this browser and tells the server. */
export async function enablePush(publicKey: string) {
  const permission = await Notification.requestPermission();
  if (permission === "denied")
    throw new Error("Notifications are blocked for this site. Allow them in your browser's site settings.");
  if (permission !== "granted") throw new Error("Notifications weren't allowed.");
  const reg = await navigator.serviceWorker.register("/sw.js", { scope: "/" });
  await navigator.serviceWorker.ready;
  const sub =
    (await reg.pushManager.getSubscription()) ??
    (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(publicKey) }));
  const j = sub.toJSON();
  try {
    await call(
      p.subscribe.$post({
        json: {
          endpoint: sub.endpoint,
          keys: { p256dh: j.keys?.p256dh ?? "", auth: j.keys?.auth ?? "" },
          label: browserLabel(),
        },
      }),
    );
  } catch (e) {
    await sub.unsubscribe(); // don't leave a subscription the server refused
    throw e;
  }
}

/** Before signing out: stop this browser getting the account's reminders. Never blocks sign-out. */
export async function forgetPushOnSignOut() {
  try {
    const sub = await currentSubscription();
    if (!sub) return;
    // The server also drops it when the session ends; this covers the browser side.
    await call(p.unsubscribe.$post({ json: { endpoint: sub.endpoint } })).catch(() => undefined);
    await sub.unsubscribe();
  } catch {
    // Push isn't available here; nothing to undo.
  }
}

export async function disablePush() {
  const sub = await currentSubscription();
  if (!sub) return;
  await call(p.unsubscribe.$post({ json: { endpoint: sub.endpoint } }));
  await sub.unsubscribe();
}

/**
 * Changing the password replaces this device's session, and its push subscription goes with the old one.
 * If this browser is still subscribed (it only is for the signed-in person), register it again.
 */
export async function resyncPush() {
  if (typeof Notification === "undefined" || Notification.permission !== "granted") return;
  const sub = await currentSubscription();
  if (!sub) return;
  const j = sub.toJSON();
  await call(
    p.subscribe.$post({
      json: {
        endpoint: sub.endpoint,
        keys: { p256dh: j.keys?.p256dh ?? "", auth: j.keys?.auth ?? "" },
        label: browserLabel(),
      },
    }),
  ).catch(() => undefined);
}

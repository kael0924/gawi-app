"use client";
import { authClient } from "./auth-client";
import { forgetPushOnSignOut } from "./push";

/**
 * Ends this device's session and leaves with a full page load, so nothing of the account (query cache, routes
 * Next keeps mounted) stays in memory for whoever uses the browser next.
 */
export async function signOutAndLeave() {
  await forgetPushOnSignOut().catch(() => undefined);
  await authClient.signOut().catch(() => undefined); // also clears the cookie when the session is already gone
  window.location.replace("/sign-in");
}

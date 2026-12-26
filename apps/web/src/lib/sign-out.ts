"use client";
import { authClient } from "./auth-client";
import { forgetPushOnSignOut } from "./push";

/**
 * Ends this device's session and leaves with a full page load, so nothing of the account (query cache, routes
 * Next keeps mounted) stays in memory for whoever uses the browser next.
 */
/** Recent search results are kept per workspace under this prefix (features/search). */
export const RECENT_SEARCH_PREFIX = "gawi.search.recent.";

/** Recent searches hold titles and amounts: they go with the session, not stay for the next person. */
function forgetRecentSearches() {
  try {
    for (const key of Object.keys(localStorage)) if (key.startsWith(RECENT_SEARCH_PREFIX)) localStorage.removeItem(key);
  } catch {}
}

export async function signOutAndLeave() {
  forgetRecentSearches();
  await forgetPushOnSignOut().catch(() => undefined);
  await authClient.signOut().catch(() => undefined); // also clears the cookie when the session is already gone
  window.location.replace("/sign-in");
}

import { getSessionCookie } from "better-auth/cookies";
import { type NextRequest, NextResponse } from "next/server";

const AUTH_PAGES = ["/sign-in", "/sign-up", "/two-factor"];
// Open whether or not you're signed in: a reset link can be opened in a browser that has a session, and anyone
// can read the privacy notice and terms.
const OPEN_PAGES = ["/forgot-password", "/reset-password", "/privacy", "/terms"];

// Optimistic check only (cookie present). The API verifies the session on every request.
export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  if (OPEN_PAGES.includes(pathname)) return NextResponse.next();
  const signedIn = Boolean(getSessionCookie(request));
  const onAuthPage = AUTH_PAGES.includes(pathname);
  // The landing page is for signed-out visitors; signed-in users skip it for /today below.
  if (!signedIn && pathname === "/") return NextResponse.next();
  if (!signedIn && !onAuthPage) {
    const url = new URL("/sign-in", request.url);
    if (pathname !== "/") url.searchParams.set("next", pathname);
    return NextResponse.redirect(url);
  }
  if (signedIn && (onAuthPage || pathname === "/")) return NextResponse.redirect(new URL("/today", request.url));
  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!api|_next/static|_next/image|favicon.ico|.*\\..*).*)"],
};

import { getSessionCookie } from "better-auth/cookies";
import { type NextRequest, NextResponse } from "next/server";

const AUTH_PAGES = ["/sign-in", "/sign-up", "/two-factor"];

// Optimistic check only (cookie present). The API verifies the session on every request.
export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const signedIn = Boolean(getSessionCookie(request));
  const onAuthPage = AUTH_PAGES.includes(pathname);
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

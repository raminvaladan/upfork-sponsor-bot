import { NextResponse, type NextRequest } from "next/server";

/*
 * Panel pages without a session cookie go straight to sign-in, before any page code loads, so nobody sees an empty
 * panel flash by. Whether the cookie is still valid is the API's call: the panel's layout asks it, and sends people to
 * sign-in when it says no. The sign-in page itself forwards to /setup on a brand-new install.
 */
export function proxy(request: NextRequest) {
  if (request.cookies.has("sb_session")) return NextResponse.next();
  const url = new URL("/sign-in", request.url);
  if (request.nextUrl.pathname !== "/") url.searchParams.set("next", request.nextUrl.pathname);
  return NextResponse.redirect(url);
}

export const config = {
  matcher: ["/((?!api|_next|sign-in|setup|join|r/|icon\\.svg|favicon\\.ico|.*\\..*).*)"],
};

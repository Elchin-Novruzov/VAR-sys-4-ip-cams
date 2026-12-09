import { NextResponse } from "next/server";
import { auth } from "@/auth";

// Public: the login page, the share page of a saved clip, and the shared-clip
// file endpoint (which checks the share token itself). Everything else,
// including every video proxy route, needs a session.
// The detector PC's drawn-replay calls (/api/drawn/agent/) and the court PC's overlay uploads
// (/api/overlay/agent/) check their own Bearer token (lib/drawn.ts agentAuthorized).
const PUBLIC_PREFIXES = [
  "/login",
  "/share/",
  "/api/clips/shared/",
  "/api/version",
  "/manifest.webmanifest",
  "/api/drawn/agent/",
  "/api/overlay/agent/",
  // the court part's "Log out" (app/logout): also lands a signed-out visitor on /login
  "/logout",
];

/** The court part of the site (/court, the court PC's pages through the host Caddy): where /login returns to when
 *  the court page sent the visitor there. A path of this site under /court only. */
function courtReturn(cb: string | null): string | null {
  if (!cb || cb.startsWith("//") || cb.includes("\\")) return null;
  return cb === "/court" || cb.startsWith("/court/") ? cb : null;
}

export default auth((req) => {
  const { pathname } = req.nextUrl;
  const isLoggedIn = !!req.auth;
  const isPublic = PUBLIC_PREFIXES.some((p) => pathname.startsWith(p));
  const isLoginPage = pathname.startsWith("/login");

  if (!isLoggedIn && !isPublic) {
    if (pathname.startsWith("/api/")) {
      return NextResponse.json({ error: "unauthorized" }, { status: 401 });
    }
    const loginUrl = new URL("/login", req.nextUrl);
    loginUrl.searchParams.set("callbackUrl", pathname);
    return NextResponse.redirect(loginUrl);
  }

  if (isLoggedIn && isLoginPage) {
    const back = courtReturn(req.nextUrl.searchParams.get("callbackUrl"));
    return NextResponse.redirect(new URL(back ?? "/courts", req.nextUrl));
  }
});

export const config = {
  // api/health stays outside so it can diagnose a broken auth setup; api/court-gate answers signed-out visitors
  // too (the host Caddy's question for /court, closed to the public there)
  matcher: ["/((?!api/auth|api/health|api/court-gate|_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|ico)$).*)"],
};

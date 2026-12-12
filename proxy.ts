import { NextResponse } from "next/server";
import { auth } from "@/auth";

// Public: the login page, the share page of a saved clip, and the shared-clip
// file endpoint (which checks the share token itself). Everything else,
// including every video proxy route, needs a session (the video routes check
// it themselves, see the matcher below).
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
  // too (the host Caddy's question for /court, closed to the public there).
  // The video routes stay outside since 2026-12-10 and check the session THEMSELVES (lib/media-auth.ts
  // mediaAuthorized, first thing in each handler, 401 without it): the live HLS proxy /api/video/hls/<camera>/...
  // and the replay /api/replay/<camera>/index.m3u8, init/<key>, seg/<file>/<range>, and since 2026-12-12
  // thumb/<file>/<from>.jpg (the keyframe previews, lib/thumbs.ts: a drag asks for one per camera every few
  // pixels) -- exactly those shapes, not /api/replay/state or /offset. Here every one of them decrypted,
  // re-encrypted and re-sent the session cookie: 1-3 ms each on the one Node thread, 30-60 requests a second per
  // live viewer. Pages and every other API keep the rolling session. Anything new under those paths must call
  // mediaAuthorized, or it is public. (The static-file rule at the end would already leave a thumbnail's .jpg
  // out; it is listed with the media routes so the rule holds even if that one changes.)
  matcher: [
    "/((?!api/auth|api/health|api/court-gate|api/video/hls/[^/]+/|api/replay/[^/]+/(?:index\\.m3u8|init/[^/]+|seg/[^/]+/[^/]+|thumb/[^/]+/[^/]+)$|_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|ico)$).*)",
  ],
};

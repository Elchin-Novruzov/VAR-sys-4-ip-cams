import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { clubMode, safeTo, signInUrl } from "@/lib/club-mode";
import { screenMay } from "@/lib/screen-rules";

// Public: the login page, the share page of a saved clip, the shared-clip file endpoint (which checks the share token
// itself), and the page of a game's videos with its files (the same). Everything else,
// including every video proxy route, needs a session (the video routes check
// it themselves, see the matcher below).
// The detector PC's drawn-replay calls (/api/drawn/agent/) and the court PC's overlay uploads
// (/api/overlay/agent/) check their own Bearer token (lib/drawn.ts agentAuthorized).
const PUBLIC_PREFIXES = [
  "/login",
  "/share/",
  "/api/clips/shared/",
  // the videos of a game, for whoever has the code its players scanned (lib/games.ts: the token is the key)
  "/game/",
  "/api/games/",
  "/api/version",
  "/manifest.webmanifest",
  "/api/drawn/agent/",
  "/api/overlay/agent/",
  // the court part's "Log out" (app/logout): also lands a signed-out visitor on /login
  "/logout",
  // club mode's way in (app/court-login: a signed ticket from the court website, 404 without its secret): the page
  // that says a ticket was old or used. The ticket itself is taken outside this proxy (the matcher below)
  "/court-login",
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

  // What changes something comes from this site's own pages. To a browser every name under sslip.io is one site, so
  // a page somebody else has there could send it with this visitor's login (SameSite=Lax lets that pass): clips saved
  // in his name, drawings asked for (2026-12-24). The programs that talk to this site send no such header. The same
  // rule as app/logout.
  const from = req.headers.get("sec-fetch-site");
  if (!["GET", "HEAD", "OPTIONS"].includes(req.method) && from && from !== "same-origin" && from !== "none") {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }

  // A court's own account (lib/accounts.ts, role "court"): that court's screen. Everything it has no business with leads to
  // its game's page, the court website beside this one under /court, which knows its court
  const user = req.auth?.user;
  if (!clubMode() && user?.role === "screen" && !["/logout", "/manifest.webmanifest"].includes(pathname)) {
    const may = screenMay(user.court, req.method, pathname, req.nextUrl.searchParams, true);
    if (may === "home") return NextResponse.redirect(new URL("/court/", req.nextUrl));
    if (may === "no") return NextResponse.json({ error: "not from the court's screen" }, { status: 403 });
    return;
  }

  // On a court's own computer (lib/club-mode.ts) there is no login page and no accounts page here: the court
  // website, beside this one under /court, has both. Nothing of this runs on our server.
  if (clubMode()) {
    // (a form sent after the session ended must come back as a page, not be sent again: 303)
    const go = (to: string) => NextResponse.redirect(new URL(to, req.nextUrl), ["GET", "HEAD"].includes(req.method) ? 307 : 303);
    const callback = req.nextUrl.searchParams.get("callbackUrl");
    // /court is answered by the front on the court's port. Seen here, that front is missing: this site's own 404,
    // never a way in that would only lead back to the same place
    if (pathname === "/court" || pathname.startsWith("/court/")) return;
    if (!isLoggedIn && (isLoginPage || (!isPublic && !pathname.startsWith("/api/")))) {
      return go(signInUrl(isLoginPage ? callback : pathname + req.nextUrl.search));
    }
    // the court's own touch screen: its court's replay and live cameras, nothing else (lib/screen-rules.ts)
    if (user?.role === "screen" && !pathname.startsWith("/court-login") && !["/logout", "/manifest.webmanifest"].includes(pathname)) {
      const may = screenMay(user.court, req.method, pathname, req.nextUrl.searchParams);
      if (may === "home") return go(`/courts/${user.court}`);
      if (may === "no") return NextResponse.json({ error: "not from the court's screen" }, { status: 403 });
      return;
    }
    if (isLoggedIn && isLoginPage) return go(courtReturn(callback) ?? safeTo(callback));
    if (isLoggedIn && pathname.startsWith("/accounts")) return go(user?.role === "admin" ? "/court/#/admin" : "/courts");
    // the live cameras are the staff's there (COURT_WEB.md "Who gets in, and as what"): a player gets that court's replay
    const live = /^\/courts\/([^/]+)\/live\/?$/.exec(pathname);
    if (isLoggedIn && user?.role !== "admin" && user?.role !== "staff" && (live || /^\/cameras\/?$/.test(pathname))) return go(live ? `/courts/${live[1]}` : "/replay");
  }

  if (!isLoggedIn && !isPublic) {
    if (pathname.startsWith("/api/")) {
      return NextResponse.json({ error: "unauthorized" }, { status: 401 });
    }
    const loginUrl = new URL("/login", req.nextUrl);
    // (with its query: the replay writes the moment on screen into it, and he comes back to that one)
    loginUrl.searchParams.set("callbackUrl", pathname + req.nextUrl.search);
    return NextResponse.redirect(loginUrl);
  }

  if (isLoggedIn && isLoginPage) {
    const back = courtReturn(req.nextUrl.searchParams.get("callbackUrl"));
    return NextResponse.redirect(new URL(back ?? "/courts", req.nextUrl));
  }
});

export const config = {
  // api/health stays outside so it can diagnose a broken auth setup; api/court-gate answers signed-out visitors
  // too (the host Caddy's question for /court, closed to the public there). /court-login itself checks its ticket
  // and writes the new session; here the old session's cookie would be renewed on the same answer, after it.
  // The video routes stay outside since 2026-12-10 and check the session THEMSELVES (lib/media-auth.ts
  // mediaRefused, first thing in each handler, 401 without it): the live HLS proxy /api/video/hls/<camera>/...
  // and the replay /api/replay/<camera>/index.m3u8, init/<key>, seg/<file>/<range>, and since 2026-12-12
  // thumb/<file>/<from>.jpg (the keyframe previews, lib/thumbs.ts: a drag asks for one per camera every few
  // pixels) -- exactly those shapes, not /api/replay/state or /offset. Here every one of them decrypted,
  // re-encrypted and re-sent the session cookie: 1-3 ms each on the one Node thread, 30-60 requests a second per
  // live viewer. Pages and every other API keep the rolling session. Anything new under those paths must call
  // mediaRefused, or it is public. (The static-file rule at the end would already leave a thumbnail's .jpg
  // out; it is listed with the media routes so the rule holds even if that one changes.)
  // The court computers' own uploads (api/drawn/agent, api/overlay/agent) stay outside since 2026-12-24: what passes here is cut at 100 kB
  // (next.config.ts, proxyClientMaxBodySize) and they send megabytes. Each of them asks agentAuthorized first, before it reads anything.
  matcher: [
    "/((?!api/auth|api/drawn/agent/|api/overlay/agent/|api/health|api/court-gate|court-login$|api/video/hls/[^/]+/|api/replay/[^/]+/(?:index\\.m3u8|init/[^/]+|seg/[^/]+/[^/]+|thumb/[^/]+/[^/]+)$|_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|webp|ico)$).*)",
  ],
};

/**
 * What the court's own touch screen may open (the role "screen": a court's account on our server, lib/accounts.ts, or a ticket
 * on a court's own computer, lib/ticket.ts). It stands at the court and everybody uses it, so everything is refused that is not on this list: the replay and the live
 * cameras of ITS court, and what those two pages ask for. Not the accounts, Align, deleting, or another court. The clips
 * only on our server (`clips`), and only those it saved itself (lib/clips.ts clipsOf: the routes ask).
 *
 * Three places ask, so that no request passes unasked:
 *  - proxy.ts, for every page and API route it covers (screenMay);
 *  - lib/media-auth.ts, for the video routes the proxy leaves out (isCourtCamera);
 *  - the three routes whose court comes in the body or behind an id: POST /api/clips, /api/drawn..., /api/hifps
 *    (lib/screen-session.ts).
 * A new route is refused for a screen until it is written here.
 *
 * No imports: scripts/checks/club-mode-check.mjs and the proxy both load it.
 */
export type ScreenAnswer = "yes" | "no" | "home";

/** `court` is the ticket's. "home" = a page it may not open: back to where it belongs (proxy.ts); "no" = 403. */
export function screenMay(court: string | null | undefined, method: string, pathname: string, query: URLSearchParams, clips = false): ScreenAnswer {
  const read = method === "GET" || method === "HEAD";
  const api = pathname === "/api" || pathname.startsWith("/api/");
  const refused: ScreenAnswer = api || !read ? "no" : "home";
  if (!court) return "no";

  // the video player's second thread (public/hls.worker.js, lib/hls-loader.ts): the site's own file, the same for
  // everybody. Without it the page itself takes every piece of video of every camera apart
  if (pathname === "/hls.worker.js") return read ? "yes" : "no";
  if (clips && read && /^(?:\/clips(?:\/[0-9a-f]{24})?|\/api\/clips\/[0-9a-f]{24}\/(?:file|still))$/.test(pathname)) return "yes";
  if (!api) {
    // the two pages, exactly as this site writes their addresses (an escaped letter in a path is somebody trying).
    // Their data requests (?_rsc=...) come with the same path; a form or a server action has no business here
    const own = pathname === `/courts/${court}` || pathname === `/courts/${court}/live`;
    return read && own ? "yes" : refused;
  }

  if (pathname === "/api/version") return read ? "yes" : "no";
  // these name their court in the query: every `court` there must be its own, and there must be one
  if (["/api/replay/state", "/api/live/cameras", "/api/overlay/marks", "/api/overlay/available"].includes(pathname)) {
    const asked = query.getAll("court");
    return read && asked.length > 0 && asked.every((c) => c === court) ? "yes" : "no";
  }
  // one camera's drawings
  const overlay = /^\/api\/overlay\/([^/]+)$/.exec(pathname);
  if (overlay) return read && isCourtCamera(court, overlay[1]) ? "yes" : "no";
  // saving a moment, a drawn replay, the 120 fps view: the route itself looks at the court
  if (pathname === "/api/clips" || pathname === "/api/drawn" || pathname === "/api/hifps") return method === "POST" ? "yes" : "no";
  if (/^\/api\/drawn\/[A-Za-z0-9_-]+(?:\/file)?$/.test(pathname) && !pathname.startsWith("/api/drawn/agent")) return read ? "yes" : "no";
  return "no";
}

/** Whether a camera path is one of this court's: `court1-north`, never `court10-north` for court1. */
export function isCourtCamera(court: string, camera: string): boolean {
  return /^[a-z0-9][a-z0-9_-]*$/.test(camera) && camera.startsWith(`${court}-`) && camera.length > court.length + 1;
}

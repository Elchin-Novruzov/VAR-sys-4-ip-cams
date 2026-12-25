/** The court a person looked at last (2026-12-21). The club has four courts now, so the header's Replay and Cameras
 *  can no longer open "the" court: they open the court of the page you are on, else the last one you opened, else
 *  (a first visit) the list. The court website's menu (padel_analytics inout/court_web app.js
 *  rememberVarCourt) writes the same cookie from its tablet's court, so Replay there opens that court too. */
export const COURT_COOKIE = "padel_last_court"; // until 2026-12-23 "padel_court": the name of the court website's session cookie

/** `/courts/court1/live` -> `court1`, any other path -> null. */
export function courtFromPath(path: string): string | null {
  const m = /^\/courts\/([^/?#]+)/.exec(path);
  return m ? decodeURIComponent(m[1]) : null;
}

/** The court for Replay and Cameras: the only court, else the remembered one if it exists, else null (the list). */
export function pickCourt(slugs: string[], remembered: string | null | undefined): string | null {
  if (slugs.length === 1) return slugs[0];
  return remembered && slugs.includes(remembered) ? remembered : null;
}

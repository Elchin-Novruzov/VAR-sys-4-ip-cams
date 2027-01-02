/**
 * For how long a sign-in is good from now on, in seconds (auth.ts, every page that renews it asks again).
 *
 * "Remember me" decides for a person, as on the labeling site. A court's own screen, tablet or TV (a court's account,
 * lib/accounts.ts, the role "screen") stays signed in (1 January 2027, the founder: nobody should have to sign a tablet
 * in again every 30 days): 400 days is the longest a browser keeps a cookie, and whatever page is open renews it, the
 * court website's too, every 20 minutes (padel_analytics court_web/static/app.js, keepSiteLogin). It ends at once when
 * the account is deleted or gets a new password or another court (auth.ts, screenNow).
 * On a court's own computer a ticket is good for 12 hours (lib/ticket.ts), for a screen too: the court website gives it
 * the next one by itself.
 *
 * No imports: scripts/checks/session-age-check.ts loads it.
 */
export const DEFAULT_MAX_AGE = 8 * 60 * 60; // 8 hours
export const REMEMBER_MAX_AGE = 30 * 24 * 60 * 60; // 30 days
export const SCREEN_MAX_AGE = 400 * 24 * 60 * 60; // 400 days

export function sessionAge(token: { role?: unknown; remember?: unknown; endAt?: unknown } | null | undefined, now = Date.now()): number {
  // a ticket's session: what is left of it, never more
  if (typeof token?.endAt === "number") return Math.max(1, Math.floor(token.endAt - now / 1000));
  if (token?.role === "screen") return SCREEN_MAX_AGE;
  return token?.remember === true ? REMEMBER_MAX_AGE : DEFAULT_MAX_AGE;
}

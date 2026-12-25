/**
 * "Club mode" (2026-12-23): this site running on a court's own computer in the club, without our database. The
 * founder's decision of that day: the replay videos stay on each court's own computer, our server keeps only data.
 *
 * The court website beside it (padel_analytics inout/court_web) knows the accounts, so there is no login and no
 * accounts page here: it sends a visitor over with a signed ticket (lib/ticket.ts, app/court-login). Saved clips and
 * the cameras' clock corrections are files (lib/clip-files.ts, lib/offsets.ts). The front on the court's port gives
 * both sites one address: /court/... is the court website, everything else is this site.
 *
 * On = COURT_TICKET_SECRET (32 characters or more) and no MONGODB_URI. Our own server has the database and no such
 * secret, so nothing of this is on there. Read from the environment on every call; no imports, so proxy.ts, pages,
 * route handlers and auth.ts can all ask.
 */
export function ticketSecret(): string | null {
  const secret = process.env.COURT_TICKET_SECRET ?? "";
  return secret.length >= 32 ? secret : null;
}

export function clubMode(): boolean {
  return ticketSecret() !== null && !process.env.MONGODB_URI;
}

/** The address share links are made with (PUBLIC_URL), without a slash at its end; null when it is not set (or is
 *  not a web address): then the address in the visitor's browser is the best there is. */
export function publicUrl(): string | null {
  const raw = (process.env.PUBLIC_URL ?? "").trim();
  if (!raw) return null;
  try {
    const u = new URL(raw);
    if (u.protocol !== "https:" && u.protocol !== "http:") return null;
    return (u.origin + u.pathname).replace(/\/+$/, "");
  } catch {
    return null;
  }
}

/** How many days a saved clip stays (CLIP_KEEP_DAYS); null = until somebody deletes it. Files only (club mode): a
 *  clip of the database stays, as it always has. */
export function clipKeepDays(): number | null {
  if (!clubMode()) return null;
  const n = Number(process.env.CLIP_KEEP_DAYS);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** How much room the saved clips may take (CLIP_KEEP_GB, a part of the replay's folder): beyond it the oldest of whoever
 *  holds the most go, or a busy court's clips would push its recordings out. null = no such limit. */
export function clipKeepGb(): number | null {
  if (!clubMode()) return null;
  const n = Number(process.env.CLIP_KEEP_GB);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** Where a sign-in may lead: a page of this site, nothing else ("//other.host", "/\other.host", a script, an API
 *  route and a path with dots in it all become the list of courts). */
export function safeTo(raw: string | null | undefined): string {
  const HOME = "/courts";
  // (a browser drops tabs and line ends inside an address and reads "\" as "/": such a path is not ours)
  if (!raw || raw.length > 1000 || !raw.startsWith("/") || raw.startsWith("//") || /[\\\u0000-\u0020\u007f]/.test(raw)) return HOME;
  let u: URL;
  try {
    u = new URL(raw, "http://here");
  } catch {
    return HOME;
  }
  if (u.host !== "here") return HOME;
  return /^\/(?:(?:courts|clips)(?:\/[A-Za-z0-9_-]+)*|replay|cameras)$/.test(u.pathname) ? u.pathname + u.search : HOME;
}

/** The way in: the court website signs the visitor in and sends him back to `to` with a ticket. */
export function signInUrl(to: string | null | undefined): string {
  return `/court/go/replay?to=${encodeURIComponent(safeTo(to))}`;
}

import { createHmac, timingSafeEqual } from "node:crypto";
import { ticketSecret } from "./club-mode";
import { loginEnded } from "./ended";
import type { SessionRole } from "./types";

/**
 * The ticket that signs a visitor in here in club mode (2026-12-23). The court website knows the accounts; it writes
 * who the visitor is, signs it with the secret both sites of this computer share (COURT_TICKET_SECRET) and sends the
 * browser to /court-login?t=<ticket>&to=<page>. The format is the one the court website already uses for its own
 * tokens (padel_analytics inout/court_web/site_auth.py sign(), lib/court-assert.ts):
 *
 *   v1.<base64url JSON>.<base64url HMAC-SHA256(secret, "v1." + payload)>
 *   { aud: "replay", sub, name, role: "admin" | "staff" | "player" | "screen", court: "court1" | null, jti, iat, exp,
 *     home?: "http://192.168.66.20:8080" | "https://court.example.com" }
 *
 * It is good for a minute and for ONE sign-in: it travels in an address, and an address stays in a browser's history
 * and in logs. Which ones were used is kept in memory until they are too old anyway; after a restart of this site
 * every ticket from before the restart is refused, so "once" holds across it (the visitor presses "Sign in again"
 * and has a new one).
 *
 * The role "screen" is the court's own touch screen, which players use without a login: it always comes with its
 * court (lib/screen-rules.ts says what it may open).
 *
 * `home` is where the visitor had the court website open, when that is another address than this one: its own port, or
 * its address from anywhere, for somebody who stands in the club ("I am on the club's Wi-Fi"). Every way back leads there
 * (components/site-mode.tsx). A person is signed in there and not here, and a court's screen must not be left at this
 * address: it answers only while the replay runs, and without it the screen could not even start a game (2026-12-24).
 */
export type Ticket = { sub: string; name: string; role: SessionRole; court: string | null; jti: string; iat: number; home?: string };

/** A session made from a ticket ends this long after the ticket was written, however often it is renewed. */
export const TICKET_SESSION_S = 12 * 60 * 60;
/** How old a ticket may be, and how far its clock may run ahead of ours (both sites run on one computer). */
const TICKET_AGE_S = 60;
const AHEAD_S = 5;

const ROLES: readonly SessionRole[] = ["admin", "staff", "player", "screen"];
const COURT_RE = /^[a-z0-9][a-z0-9_-]{0,23}$/;
/** The only things `home` may be, in the club and from outside (/court: the court website under our server's main
 *  address); anything else is no `home`, not a bad ticket. */
const HOME_RE = /^(?:http:\/\/(?:[A-Za-z0-9.-]+|\[[0-9A-Fa-f:.]{2,45}\]):\d{1,5}|https:\/\/[A-Za-z0-9.-]+(?::\d{1,5})?(?:\/court)?)$/;

/** The tickets used, by jti, with the second until which they must be remembered. On globalThis: the dev server
 *  gives each route its own copy of this module. */
const G = globalThis as unknown as { __padelTicketsV1?: Map<string, number> };

/** The ticket if it can be used now, else null. Nothing is used up. */
export function checkTicket(token: unknown): Ticket | null {
  const secret = ticketSecret();
  if (!secret || typeof token !== "string" || token.length > 4096) return null;
  const parts = token.split(".");
  if (parts.length !== 3 || parts[0] !== "v1") return null;
  const want = Buffer.from(createHmac("sha256", secret).update(`v1.${parts[1]}`).digest("base64url"));
  const got = Buffer.from(parts[2]);
  if (got.length !== want.length || !timingSafeEqual(got, want)) return null;

  let c: Record<string, unknown>;
  try {
    c = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
  } catch {
    return null;
  }
  if (typeof c !== "object" || c === null || c.aud !== "replay") return null;
  const { sub, name, role, court, jti, iat, exp, home } = c;
  if (typeof sub !== "string" || !sub || sub.length > 200) return null;
  if (typeof jti !== "string" || jti.length < 8 || jti.length > 200) return null;
  if (!ROLES.includes(role as SessionRole)) return null;
  if (court !== null && court !== undefined && (typeof court !== "string" || !COURT_RE.test(court))) return null;
  if (role === "screen" && !court) return null;

  if (typeof iat !== "number" || typeof exp !== "number" || !Number.isFinite(iat) || !Number.isFinite(exp)) return null;
  const now = Date.now() / 1000;
  if (now >= exp || now - iat > TICKET_AGE_S || iat - now > AHEAD_S) return null;
  // written before this site started (iat is a whole second): the list of used tickets went with the last run
  if (iat + 1 <= now - process.uptime()) return null;
  if (used(now).has(jti)) return null;
  // written, and then the account was deleted or changed, before the visitor came with it
  if (loginEnded(sub, iat)) return null;
  return {
    sub,
    name: typeof name === "string" && name.trim() ? name.trim().slice(0, 80) : sub.slice(0, 80),
    role: role as SessionRole,
    court: (court as string | null | undefined) ?? null,
    jti,
    iat,
    ...(typeof home === "string" && home.length <= 120 && HOME_RE.test(home) ? { home } : {}),
  };
}

/** Use a ticket: the first call with a good one gets it, every later one null. (No await between the look and the
 *  note, so two requests with the same ticket cannot both pass.) */
export function takeTicket(token: unknown): Ticket | null {
  const t = checkTicket(token);
  if (t) used().set(t.jti, t.iat + TICKET_AGE_S + AHEAD_S);
  return t;
}

function used(now = Date.now() / 1000): Map<string, number> {
  const seen = (G.__padelTicketsV1 ??= new Map());
  for (const [jti, until] of seen) if (until < now) seen.delete(jti);
  return seen;
}

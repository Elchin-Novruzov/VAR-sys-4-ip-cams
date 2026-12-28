import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { decode } from "next-auth/jwt";
import { screenNow } from "./accounts";
import { loginEnded } from "./ended";
import { isCourtCamera } from "./screen-rules";
import { TICKET_SESSION_S } from "./ticket";

/**
 * The session check of the video routes (since 2026-12-10): the live HLS proxy (/api/video/hls/<camera>/...) and
 * the replay playlist, init sections and segments (/api/replay/<camera>/index.m3u8, init/..., seg/...). proxy.ts
 * leaves exactly these out of the Auth.js middleware, so each of their route handlers calls mediaRefused() with
 * its camera FIRST and gives the answer it returns. A video route that skipped it would be public: after adding
 * one, grep that every route under app/api/video/hls and app/api/replay/[camera] calls it.
 *
 * Why: the middleware runs Auth.js's whole session cycle on every request it covers -- decrypt the session token,
 * encrypt it again with a new expiry, send a new ~0.6-0.9 KB Set-Cookie. That measured 0.9-1.1 ms of CPU per
 * request here (3-4 ms with Next's routing, more on the VPS's shared core), and a six-camera live viewer makes
 * 30-60 media requests a second (low-latency HLS: a held playlist reload and a 200 ms part per camera): 2-4
 * tablets filled the site's one thread. The cookie also changed on every answer, so HTTP/2 could not compress it.
 * Here a cookie value is decrypted once and the verdict kept for at most a minute, never past the session's own
 * expiry, and nothing is re-issued. The session still rolls on everything else the pages ask for (the pages,
 * /api/replay/state, /api/live/cameras, /api/version every 5 min...), all still behind the middleware.
 *
 * Accepted is what the middleware accepts for a signed-in visitor: a session token this site issued (the same
 * secret, the cookie's name as the salt, as Auth.js encrypts it) that has not expired. One role is held to less
 * (2026-12-23): the court's own touch screen ("screen", lib/screen-rules.ts) gets its own court's
 * cameras and no other's. And a login of club mode may be over before its time (lib/ended.ts): that is asked on
 * every request, never kept with the verdict.
 *
 * Null = go on. Else the answer to give: 401 for a visitor who is not signed in (the middleware's own for /api/),
 * 403 for a screen asking for another court's camera.
 */
export async function mediaRefused(req: Request, camera: string): Promise<Response | null> {
  const header = req.headers.get("cookie");
  let signedIn = false;
  if (header?.includes("authjs.session-token")) {
    const jar = readCookies(header);
    for (const name of SESSION_COOKIES) {
      const token = sessionToken(jar, name);
      const who = token ? await verdict(name, token) : null;
      if (!who || (who.login && loginEnded(who.login.sub, who.login.iat))) continue;
      if (who.courts === "all" || isCourtCamera(who.courts.only, camera)) return null;
      signedIn = true;
    }
  }
  return signedIn
    ? NextResponse.json({ error: "this screen is for its own court only" }, { status: 403 })
    : NextResponse.json({ error: "unauthorized" }, { status: 401 });
}

/** Auth.js's session cookie: `__Secure-` on https (the real site), plain on http (local tests, the court PC's
 *  simulation of the site). Both are read, so the check does not depend on how a request's protocol is detected;
 *  each is verified with its own name as the salt, which is how Auth.js issues it, so a token moved from one name
 *  to the other does not decrypt. */
const SESSION_COOKIES = ["__Secure-authjs.session-token", "authjs.session-token"];

/** How long one cookie value's verdict is kept. The pages' own polls roll the cookie every few seconds, so a
 *  viewer's media requests cost about one decryption per new value (instead of one per request). */
const KEEP_MS = 60_000;
/** Cookie values kept at once: a viewer brings ~12-30 new ones a minute while the session rolls. */
const KEEP_MAX = 1000;

/** Which courts' video a signed-in visitor gets: every court's, or a screen's own. login: a ticket's session (club
 *  mode): whose, and when the ticket was written. */
type Who = { courts: "all" | { only: string }; login?: { sub: string; iat: number } };
/** `who` is the pending decryption until it settles, so the six players starting together with a new cookie
 *  share one; null = not signed in. */
type Verdict = { until: number; who: Promise<Who | null> };
// On globalThis: the dev server gives each route its own copy of this module; the live and replay routes share
// one cache.
const G = globalThis as unknown as { __padelMediaAuthV2?: Map<string, Verdict> };

function verdict(name: string, token: string): Promise<Who | null> {
  const cache = (G.__padelMediaAuthV2 ??= new Map());
  // keyed by a hash (~2 us): refusals are kept too, and a signed-out client's made-up cookies (up to 16 KB each)
  // must not fill memory
  const key = createHash("sha256").update(name).update("\0").update(token).digest("base64url");
  const now = Date.now();
  const seen = cache.get(key);
  if (seen && now < seen.until) return seen.who;
  if (seen) cache.delete(key);
  const v: Verdict = { until: now + KEEP_MS, who: Promise.resolve(null) };
  // a refused token stays refused (it cannot become valid), so a "no" is kept for the minute as well
  v.who = readSession(name, token).then((s) => {
    if (s === null) return null;
    v.until = Math.min(v.until, s.end);
    return s.who;
  });
  remember(cache, key, v, now);
  return v.who;
}

function remember(cache: Map<string, Verdict>, key: string, v: Verdict, now: number) {
  if (cache.size >= KEEP_MAX) {
    for (const [k, old] of cache) if (old.until <= now) cache.delete(k);
    // still full (far more viewers than a club has): drop the oldest
    for (const k of cache.keys()) {
      if (cache.size < KEEP_MAX) break;
      cache.delete(k);
    }
  }
  cache.set(key, v);
}

/** When the session in this token ends (ms) and whose courts it opens, or null: not a token this site issued
 *  (another secret, another cookie name, tampered, garbage), no expiry, expired, or a screen without its court.
 *  Never throws. */
async function readSession(name: string, token: string): Promise<{ end: number; who: Who } | null> {
  const secret = secrets();
  if (!secret.length) return null;
  try {
    // the same decryption the middleware's session check runs (@auth/core lib/actions/session.js: jwt.decode with
    // the cookie name as salt); it refuses an expired token itself, with 15 s of clock tolerance, and we are
    // stricter by those 15 s
    const payload = await decode({ token, secret, salt: name });
    const end = typeof payload?.exp === "number" ? payload.exp * 1000 : NaN;
    if (!payload || !(end > Date.now())) return null;
    const login =
      typeof payload.endAt === "number"
        ? { sub: String(payload.id).replace(/^court:/, ""), iat: payload.endAt - TICKET_SESSION_S }
        : undefined;
    if (payload.role !== "screen") return { end, who: { courts: "all", login } };
    // (a court's account that was deleted or given a new password: its films stop too, within a minute)
    if (!login && (await screenNow(String(payload.id), typeof payload.stamp === "string" ? payload.stamp : undefined)) === null) return null;
    return payload.court ? { end, who: { courts: { only: payload.court }, login } } : null;
  } catch {
    return null;
  }
}

/** The secret(s) sessions are encrypted with, resolved as next-auth resolves them (next-auth lib/env.js, then
 *  @auth/core setEnvDefaults): AUTH_SECRET, else NEXTAUTH_SECRET, else the rotation list AUTH_SECRET_3..1.
 *  Read on every call: a dev server started before the variable existed picks it up without a restart. */
function secrets(): string[] {
  const one = process.env.AUTH_SECRET ?? process.env.NEXTAUTH_SECRET;
  if (one) return [one];
  return [3, 2, 1].map((i) => process.env[`AUTH_SECRET_${i}`]).filter((s): s is string => !!s);
}

/** The Cookie header as Auth.js reads it (its vendored `cookie.parse`): the first of two equal names wins, blanks
 *  around names and values are dropped, %-escapes are decoded. */
function readCookies(header: string): Map<string, string> {
  const jar = new Map<string, string>();
  for (const pair of header.split(";")) {
    const eq = pair.indexOf("=");
    if (eq < 0) continue;
    const name = pair.slice(0, eq).trim();
    if (!name || jar.has(name)) continue;
    let value = pair.slice(eq + 1).trim();
    if (value.includes("%")) {
      try {
        value = decodeURIComponent(value);
      } catch {
        // kept as sent, like Auth.js does
      }
    }
    jar.set(name, value);
  }
  return jar;
}

/** One session cookie's token as Auth.js's SessionStore assembles it: the cookie itself or, for a token too big
 *  for one cookie, its chunks `<name>.0`, `<name>.1`, ... joined in order (every non-empty cookie whose name
 *  starts with the session cookie's name, sorted by the number after the last dot). */
function sessionToken(jar: Map<string, string>, name: string): string {
  const keys = [...jar.keys()].filter((k) => k.startsWith(name) && jar.get(k));
  keys.sort((a, b) => parseInt(a.split(".").pop() || "0") - parseInt(b.split(".").pop() || "0"));
  return keys.map((k) => jar.get(k)).join("");
}

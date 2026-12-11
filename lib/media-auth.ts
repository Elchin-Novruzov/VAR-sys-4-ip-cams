import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { decode } from "next-auth/jwt";

/**
 * The session check of the video routes (since 2026-12-10): the live HLS proxy (/api/video/hls/<camera>/...) and
 * the replay playlist, init sections and segments (/api/replay/<camera>/index.m3u8, init/..., seg/...). proxy.ts
 * leaves exactly these out of the Auth.js middleware, so each of their route handlers calls mediaAuthorized()
 * FIRST and answers `unauthorized()` when it says no. A video route that skipped it would be public: after adding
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
 * secret, the cookie's name as the salt, as Auth.js encrypts it) that has not expired. There is no role check:
 * the middleware has none for these routes either (proxy.ts only asks "signed in?").
 */
export async function mediaAuthorized(req: Request): Promise<boolean> {
  const header = req.headers.get("cookie");
  if (!header || !header.includes("authjs.session-token")) return false;
  const jar = readCookies(header);
  for (const name of SESSION_COOKIES) {
    const token = sessionToken(jar, name);
    if (token && (await verdict(name, token))) return true;
  }
  return false;
}

/** The answer of a video route to a visitor who is not signed in: the middleware's own 401 for /api/. */
export function unauthorized(): Response {
  return NextResponse.json({ error: "unauthorized" }, { status: 401 });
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

/** `ok` is the pending decryption until it settles, so the six players starting together with a new cookie
 *  share one. */
type Verdict = { until: number; ok: Promise<boolean> };
// On globalThis: the dev server gives each route its own copy of this module; the live and replay routes share
// one cache.
const G = globalThis as unknown as { __padelMediaAuthV1?: Map<string, Verdict> };

function verdict(name: string, token: string): Promise<boolean> {
  const cache = (G.__padelMediaAuthV1 ??= new Map());
  // keyed by a hash (~2 us): refusals are kept too, and a signed-out client's made-up cookies (up to 16 KB each)
  // must not fill memory
  const key = createHash("sha256").update(name).update("\0").update(token).digest("base64url");
  const now = Date.now();
  const seen = cache.get(key);
  if (seen && now < seen.until) return seen.ok;
  if (seen) cache.delete(key);
  const v: Verdict = { until: now + KEEP_MS, ok: Promise.resolve(false) };
  // a refused token stays refused (it cannot become valid), so a "no" is kept for the minute as well
  v.ok = sessionEnd(name, token).then((end) => {
    if (end === null) return false;
    v.until = Math.min(v.until, end);
    return true;
  });
  remember(cache, key, v, now);
  return v.ok;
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

/** When the session in this token ends (ms), or null: not a token this site issued (another secret, another
 *  cookie name, tampered, garbage), no expiry, or expired. Never throws. */
async function sessionEnd(name: string, token: string): Promise<number | null> {
  const secret = secrets();
  if (!secret.length) return null;
  try {
    // the same decryption the middleware's session check runs (@auth/core lib/actions/session.js: jwt.decode with
    // the cookie name as salt); it refuses an expired token itself, with 15 s of clock tolerance, and we are
    // stricter by those 15 s
    const payload = await decode({ token, secret, salt: name });
    const end = typeof payload?.exp === "number" ? payload.exp * 1000 : NaN;
    return end > Date.now() ? end : null;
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

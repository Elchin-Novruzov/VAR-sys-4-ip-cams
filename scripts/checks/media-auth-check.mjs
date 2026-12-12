// Media auth check (2026-12-10). Since then proxy.ts leaves the video routes out of the Auth.js middleware and
// each of them checks the session itself (lib/media-auth.ts): the live HLS proxy (/api/video/hls/...) and the
// replay playlist, init sections, segments and (since 2026-12-12) keyframe thumbnails (/api/replay/<camera>/...;
// a thumbnail's .jpg is also outside the middleware by the static-file rule, so the route's own check is all
// that keeps a recorded moment private). This asks a running site, without a
// browser, that every one of them still refuses whoever is not signed in (no cookie, garbage, another secret,
// expired, the other cookie name, tampered), accepts a signed-in cookie (also split in two, as Auth.js splits a
// big one) and sends no new session cookie back, while a page API still rolls the session. It also checks the
// live proxy's own changes of that day: playlists gzipped, the init section kept by the browser, a dead MediaMTX
// session answered 404 (the page restarts the player) instead of 502.
//
//   AUTH_SECRET=<the secret of the site under test> BASE=http://127.0.0.1:3001 node scripts/checks/media-auth-check.mjs
//
// Run it from var-replay/: it imports next-auth to sign the cookies, like mint-session.mjs. The secret is the one
// the site under test runs with (a local `.next/standalone` run or the dev server: the one in .env.local). Never
// the real site's secret: a minted cookie is an admin session.
//
// Environment:
//   BASE         site URL (default http://localhost:3000)
//   AUTH_SECRET  the site's secret (required)
//   COOKIE       session cookie name (default __Secure-authjs.session-token for an https BASE, else
//                authjs.session-token; it follows AUTH_URL's protocol when the site has one)
//   COURT        court slug for the page API that must still roll the session (default court1)
//   LIVE_CAM     a camera publishing now (default court1-north)
//   REPLAY_CAM   a camera with recordings (default court1-north)
//   THUMBS       0 when the site under test runs with THUMBS=0 (its thumbnails then answer 404 signed in)
// Prints OK / FAIL per step, SKIP where the site has nothing to ask for (a camera not streaming, an empty
// buffer); exit code 1 on any FAIL. Light: about 140 small requests.
import { randomUUID } from "node:crypto";
import { encode } from "next-auth/jwt";

const BASE = (process.env.BASE ?? "http://localhost:3000").replace(/\/$/, "");
const SECRET = process.env.AUTH_SECRET;
if (!SECRET) {
  console.error("set AUTH_SECRET (the secret of the site under test)");
  process.exit(1);
}
const SECURE = "__Secure-authjs.session-token";
const PLAIN = "authjs.session-token";
const COOKIE = process.env.COOKIE ?? (BASE.startsWith("https:") ? SECURE : PLAIN);
const OTHER = COOKIE === SECURE ? PLAIN : SECURE;
const COURT = process.env.COURT ?? "court1";
const LIVE_CAM = process.env.LIVE_CAM ?? "court1-north";
const REPLAY_CAM = process.env.REPLAY_CAM ?? "court1-north";
const THUMB_WANT = /^(0|off|false|no)$/i.test((process.env.THUMBS ?? "").trim()) ? 404 : 200;

const fails = [];
const say = (state, what, detail = "") => {
  if (state === "FAIL") fails.push(what);
  console.log(`${state.padEnd(4)} ${what}${detail ? `  (${detail})` : ""}`);
};
const check = (ok, what, detail) => say(ok ? "OK" : "FAIL", what, detail);

// ---------------------------------------------------------------- cookies
const user = { id: "media-auth-check", sub: "media-auth-check", email: "check@local", name: "Media auth check", role: "admin" };
const mint = (salt, maxAge = 3600, secret = SECRET) => encode({ token: user, secret, salt, maxAge });
const valid = await mint(COOKIE);
const parts = valid.split(".");
// JWE compact form: header . (empty key) . iv . ciphertext . tag -- one character of the ciphertext changed
parts[3] = (parts[3][0] === "A" ? "B" : "A") + parts[3].slice(1);
const tampered = parts.join(".");
const half = Math.floor(valid.length / 2);
const REFUSED = [
  ["no cookie", null],
  ["garbage", `${COOKIE}=not-a-session-token`],
  ["another secret", `${COOKIE}=${await mint(COOKIE, 3600, "not-the-site-secret-0123456789abcdef0123456789")}`],
  ["expired 2 min ago", `${COOKIE}=${await mint(COOKIE, -120)}`],
  ["the other cookie name's token", `${COOKIE}=${await mint(OTHER)}`],
  ["tampered", `${COOKIE}=${tampered}`],
];
const SIGNED_IN = `${COOKIE}=${valid}`;
const CHUNKED = `${COOKIE}.0=${valid.slice(0, half)}; ${COOKIE}.1=${valid.slice(half)}`;

// ---------------------------------------------------------------- requests
async function get(url, cookie) {
  const headers = { "accept-encoding": "gzip" };
  if (cookie) headers.cookie = cookie;
  const t = performance.now();
  const res = await fetch(url, { headers, redirect: "manual" });
  const body = Buffer.from(await res.arrayBuffer()); // fetch has already undone the gzip
  return { status: res.status, headers: res.headers, body, ms: performance.now() - t };
}
const short = (url) => url.slice(BASE.length).replace(/session=[0-9a-f-]+/, "session=…");

/** Every refused cookie -> 401 {"error":"unauthorized"}; a signed-in cookie, whole and in chunks -> `want`, with no
 *  Set-Cookie (the proxy re-issued the session on every one of these before). Returns the signed-in answer. */
async function gate(label, url, want) {
  for (const [what, cookie] of REFUSED) {
    const r = await get(url, cookie);
    const body = r.body.toString("utf8");
    check(r.status === 401 && body.includes('"unauthorized"'), `${label}: ${what} -> 401`, `${r.status} ${short(url)}`);
  }
  const r = await get(url, SIGNED_IN);
  check(r.status === want, `${label}: signed in -> ${want}`, `${r.status}, ${r.body.length} B, ${r.ms.toFixed(0)} ms`);
  const cookies = r.headers.getSetCookie();
  check(cookies.length === 0, `${label}: no Set-Cookie on the answer`, cookies.length ? cookies[0].slice(0, 60) : "none");
  const c = await get(url, CHUNKED);
  check(c.status === want, `${label}: signed in, cookie in two chunks -> ${want}`, String(c.status));
  return r;
}

const median = (a) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)];

console.log(`media auth check against ${BASE} (cookie ${COOKIE})\n`);

// ---------------------------------------------------------------- replay
const replayBase = `${BASE}/api/replay/${encodeURIComponent(REPLAY_CAM)}/`;
const pl = await gate("replay playlist", `${replayBase}index.m3u8`, 200);
const text = pl.status === 200 ? pl.body.toString("utf8") : "";
const initUri = [...text.matchAll(/#EXT-X-MAP:URI="([^"]+)"/g)].at(-1)?.[1];
const segUri = text.split("\n").filter((l) => l.endsWith(".m4s")).at(-1);
if (initUri && segUri) {
  const init = await gate("replay init", new URL(initUri, replayBase).href, 200);
  check(/immutable/.test(init.headers.get("cache-control") ?? ""), "replay init: still immutable", init.headers.get("cache-control"));
  const seg = await gate("replay segment", new URL(segUri, replayBase).href, 200);
  check(/immutable/.test(seg.headers.get("cache-control") ?? ""), "replay segment: still immutable", seg.headers.get("cache-control"));
  // that segment's keyframe thumbnail (lib/thumbs.ts): seg/<file>/<from>-<to>.m4s -> thumb/<file>/<from>.jpg. Made
  // on request if the background job has not reached it yet (~0.1 s); a 404 signed in means thumbnails are off
  // (THUMBS=0 here too) or ffmpeg is missing or failing on the site
  const m = /(?:^|\/)seg\/([^/]+)\/(\d+)-\d+\.m4s$/.exec(segUri);
  if (m) {
    const thumb = await gate("replay thumbnail", new URL(`thumb/${m[1]}/${m[2]}.jpg`, replayBase).href, THUMB_WANT);
    if (thumb.status === 200) {
      check(thumb.headers.get("content-type") === "image/jpeg", "replay thumbnail: a JPEG", thumb.headers.get("content-type"));
      check(/immutable/.test(thumb.headers.get("cache-control") ?? ""), "replay thumbnail: immutable", thumb.headers.get("cache-control"));
    }
  } else say("SKIP", `replay thumbnail: the segment URL has another shape (${segUri})`);
} else {
  // an empty buffer: made-up names still reach the handlers -- 401 without a session, 404 with one
  say("SKIP", `replay init/segment from the playlist: ${REPLAY_CAM} has no segments; made-up names instead`);
  await gate("replay init (made up)", `${replayBase}init/0000000000000000.mp4`, 404);
  await gate("replay segment (made up)", `${replayBase}seg/2000-01-01_00-00-00-000000/0-1.m4s`, 404);
}
// a thumbnail of no recording: refused before anything is looked up (the session check comes first), 404 signed in
await gate("replay thumbnail (made up)", `${replayBase}thumb/2000-01-01_00-00-00-000000/0.jpg`, 404);
if (pl.status === 200) {
  const ms = [];
  for (let i = 0; i < 20; i++) ms.push((await get(`${replayBase}index.m3u8?_HLS_skip=YES`, SIGNED_IN)).ms);
  say("INFO", "replay playlist delta, 20 in a row", `median ${median(ms).toFixed(1)} ms`);
}

// ---------------------------------------------------------------- live
const liveBase = `${BASE}/api/video/hls/${encodeURIComponent(LIVE_CAM)}/`;
const multi = await gate("live index", `${liveBase}index.m3u8`, 200);
const media = multi.status === 200 ? multi.body.toString("utf8").split("\n").find((l) => l && !l.startsWith("#")) : undefined;
if (!media) {
  say("SKIP", `live details: ${LIVE_CAM} answered ${multi.status} (not streaming?)`);
} else {
  const mediaUrl = new URL(media, liveBase).href;
  const mp = await gate("live media playlist", mediaUrl, 200);
  const enc = mp.headers.get("content-encoding") ?? "none";
  const vary = mp.headers.get("vary") ?? "";
  if (mp.body.length > 2048) check(enc === "gzip", "live playlist gzipped", `${mp.body.length} B of text, ${enc}`);
  else say("INFO", "live playlist small, sent as is", `${mp.body.length} B, ${enc}`);
  check(/accept-encoding/i.test(vary), "live playlist: Vary: Accept-Encoding", vary || "none");
  const mapUri = /#EXT-X-MAP:URI="([^"]+)"/.exec(mp.body.toString("utf8"))?.[1];
  if (mapUri) {
    const initUrl = new URL(mapUri, mediaUrl).href;
    const init = await gate("live init", initUrl, 200);
    const cc = init.headers.get("cache-control") ?? "";
    check(/private/.test(cc) && /max-age=3600/.test(cc), "live init kept by the browser", cc);
  } else say("SKIP", "live init: no EXT-X-MAP in the media playlist");
  if (/[?&]session=/.test(mediaUrl)) {
    const dead = mediaUrl.replace(/session=[^&]+/, `session=${randomUUID()}`);
    const r = await get(dead, SIGNED_IN);
    check(r.status === 404, "live: a dead MediaMTX session -> 404 (not 502)", String(r.status));
  } else say("SKIP", "live dead session: the playlist URL carries no session");
  const unknown = await get(`${BASE}/api/video/hls/court1-det-no-such-camera-x/index.m3u8`, SIGNED_IN);
  check(unknown.status === 404, "live: unknown camera -> 404", String(unknown.status));
  const ms = [];
  for (let i = 0; i < 20; i++) ms.push((await get(mediaUrl, SIGNED_IN)).ms);
  say("INFO", "live media playlist, 20 in a row", `median ${median(ms).toFixed(1)} ms`);
}

// ---------------------------------------------------------------- still behind the middleware
const stateUrl = `${BASE}/api/replay/state?court=${encodeURIComponent(COURT)}`;
const signedOut = await get(stateUrl, null);
check(signedOut.status === 401, "replay state: signed out -> 401 (the middleware)", String(signedOut.status));
const state = await get(stateUrl, SIGNED_IN);
const rolled = state.headers.getSetCookie().some((c) => c.startsWith(`${COOKIE}=`));
check(state.status === 200 && rolled, "replay state: signed in -> 200 and the session rolls (new Set-Cookie)", `${state.status}, ${rolled ? "rolled" : "no Set-Cookie"}`);
const page = await get(`${BASE}/courts`, null);
check(page.status === 307 || page.status === 302, "a page signed out -> redirect to /login", `${page.status} ${page.headers.get("location") ?? ""}`);

console.log(fails.length ? `\n${fails.length} FAILED:\n- ${fails.join("\n- ")}` : "\nall OK");
process.exit(fails.length ? 1 : 0);

// Club mode check (2026-12-23): this site on a court's own computer, without our database (lib/club-mode.ts, HANDOVER
// "On a court's own computer"). It starts the PRODUCTION build by itself, several times, on scratch ports, with scratch
// folders and a small stand-in for the media server, asks it as every kind of visitor would, and proves:
//   1  saved clips are files (written last to first, a failed or cut-off save leaves nothing, a crash's rest goes)
//   2  deleting: who may, what goes, what never goes (links, folders that are not a clip's), CLIP_KEEP_DAYS; a full disk:
//      whose clips go; more clips than one page shows
//   3  Align in OFFSETS_FILE: kept over a restart; missing, broken or not readable = no corrections, never an error
//   4  the ticket: every way one can be wrong, used once, 12 hours and not a second more, no redirect loop; a post from
//      another website's page
//   5  the court's touch screen: what it may open, and every refusal; a minute a clip, 30 an hour; its way back
//   6  signing out, no accounts here        7  share links and the QR code, with and without PUBLIC_URL
//   8  the small things: old drawings, further security cameras, the court PC's own programs, a long video in pieces,
//      whose drawing is made next, a court without line cameras
//   9  without the secret, and with a database beside the secret, nothing of this is on
//   10 the whole way in through the front on the court's port (padel_analytics court_web/front.mjs, when it is there)
//   11 logins that are over: an account deleted or changed, a tablet removed (COURT_ENDED_FILE)
//   12 outside the club: one or two cameras at a time, the server's choice (lib/entrance.ts, lib/chosen-cameras.ts)
//   13 the computer's clock is put back while the site runs
//   14 the replay page in a real Chrome: only when playwright-core is in the folder this is started from (README), or SKIP
//   15 the saved clips in the same Chrome: a deleted one goes from the screen, another language comes, every time
//   16 a clip around a cut of the network: each film has what its camera recorded, the clip says how long it is and what
//      it lacks; in Chrome also the note, the QR sheet, and its cameras playing on one clock
//   17 the court's screen when nobody answers at the game's page (Chrome): it stays, says so, and goes when somebody does
//   18 the replay page in the same Chrome, with pictures that play: a moment that is deleted, a hole, a time typed in,
//      the score of now, "Live", nobody answers
//   19 the pictures in the same Chrome: an open live page gets its picture back by itself, the replay shows the picture
//      of the moment asked for, a browser without the cameras' format is told so
//   20 the replay's player in the same Chrome, and in Playwright's Firefox when it is there: one picture on and back, a line
//      drawn on a picture, the time bar and the keys, a hole in the internet line and a line that is too slow, the screen
//      stays on, the score that comes with the answer to a tap
//   21 saving a moment, and the saved clips: the rally first, one sheet one clip, whose clips a player sees, the live
//      cameras for the staff only, what a file is called, the link on plain http, how large one camera is (Chrome)
//   22 the replay on a phone (low, on its side, turned while it is open) and of one camera; the phone's Back, the moment in
//      the address, a session that is over, the way back to the court website, the court's screen and its games
//   23 nobody leaves the court's screen (Chrome): no link away, no window, no download, no menu at a long press; the whole
//      glass at a touch, also while one camera is large; as an app it is the game's website, anybody else's is this one
//   24 the court's standing touch screen: every page of the replay fits it (Chrome)
//   25 the players' keys on a phone and on the court's screen, the steps while the picture stands, and the way to the whole deck and back
//      (Chrome). All other parts ask for "More tools" by themselves
//
//   pnpm build
//   node scripts/checks/club-mode-check.mjs
//
// Nothing outside the scratch folder is written, nothing real is asked: no internet, no camera. Seven minutes.
// Every part runs in a process of its own: a Node before 24.16 can end by itself on Windows (lib/node-version.ts). A part it
// ended, or whose site it ended, says so and is run again; on a newer Node that is a FAIL like any other.
// Environment:
//   PORT0    first of five free ports (default 13100: the site, the media stand-in, the court website's, the front)
//   SITE     the folder of the build (default .next/standalone)
//   ONLY     run some parts only, e.g. ONLY=4,5
//   KEEP=1   leave the scratch folder and say where it is
//   VERBOSE=1  a line for every single request
// Prints OK / FAIL per step; exit code 1 on any FAIL.
import { spawn } from "node:child_process";
import { createHash, createHmac, randomBytes } from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import { createRequire, syncBuiltinESMExports } from "node:module";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { mock } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { decode, encode } from "next-auth/jwt";
import { register as registerCjs } from "tsx/cjs/api";
import { register } from "tsx/esm/api";

// the few parts of lib/ asked directly are TypeScript (what `node --import tsx` does)
registerCjs();
register();
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const lib = (name) => import(new URL(`../../lib/${name}.ts`, import.meta.url).href);
const { DICT } = await lib("i18n/dictionary");
const { camLabel } = await lib("i18n/translate");
const { momentOf } = await lib("clip-clock");
const { canFall } = await lib("node-version");
const { qrCode } = await lib("qr");

const SITE = path.resolve(process.env.SITE ?? path.join(ROOT, ".next", "standalone"));
const PORT0 = Number(process.env.PORT0 ?? 13100);
const PORT = { site: PORT0, media: PORT0 + 1, court: PORT0 + 2, front: PORT0 + 3, link: PORT0 + 4 };
const ONLY = (process.env.ONLY ?? "").split(",").map((s) => s.trim()).filter(Boolean);
const VERBOSE = process.env.VERBOSE === "1";
const FRONT = path.resolve(ROOT, "../padel_analytics/inout/court_web/front.mjs");
if (!fs.existsSync(path.join(SITE, "server.js"))) {
  console.error(`no build in ${SITE}: pnpm build first`);
  process.exit(1);
}

const SCRATCH = process.env.CLUB_CHECK_SCRATCH; // (a part's own: see the end of this file)
const FALLEN = 0xc0000409; // how such a Node ends
let fell = false;
const SECRET = randomBytes(24).toString("base64url"); // the ticket's, 32 characters
const AUTH_SECRET = randomBytes(32).toString("base64url");
const MTX_PASS = randomBytes(12).toString("base64url");
const AGENT = randomBytes(12).toString("base64url");
const PLAIN = "authjs.session-token";
const SECURE = "__Secure-authjs.session-token";
const HOUR = 3_600_000;
const DAY = 24 * HOUR;

// ------------------------------------------------------------------------------------------------- saying what came out
let count = 0;
const fails = [];
let logOfSite = () => "";
function check(ok, what, detail = "") {
  count++;
  if (!ok) fails.push(what);
  console.log(`${ok ? "OK  " : "FAIL"} ${what}${detail !== "" ? `  (${detail})` : ""}`);
  return ok;
}
/** Many small questions of one kind: one line when all are right, a line for each that is not. */
async function table(what, rows, ask) {
  let bad = 0;
  for (const row of rows) {
    const [name, wrong] = await ask(...row).catch((e) => [String(row[0]), `no answer: ${e.message}`]);
    count++;
    if (wrong) {
      bad++;
      fails.push(`${what}: ${name}`);
      console.log(`FAIL ${what}: ${name}  (${wrong})`);
    } else if (VERBOSE) console.log(`     ${name}`);
  }
  console.log(`${bad ? "FAIL" : "OK  "} ${what}  (${rows.length - bad} of ${rows.length})`);
}
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
async function until(ask, ms = 15_000, every = 50) {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(every)) {
    const got = await Promise.resolve(ask()).catch(() => null);
    if (got) return got;
  }
  return null;
}

// ------------------------------------------------------------------------------------------------- one request, one visitor
/** Exactly this path and these headers (fetch would tidy both up). */
function send({ port = PORT.site, method = "GET", path: p, headers = {}, body, from }) {
  return new Promise((done, failed) => {
    const req = http.request({ host: "127.0.0.1", port, method, path: p, headers, agent: false, localAddress: from }, (res) => {
      const got = [];
      res.on("data", (d) => got.push(d));
      res.on("error", failed);
      res.on("end", () => {
        const raw = Buffer.concat(got);
        const text = raw.toString("utf8");
        let json = null;
        if (/json/.test(res.headers["content-type"] ?? "")) try { json = JSON.parse(text); } catch { /* shown as text */ }
        done({ status: res.statusCode, headers: res.headers, location: res.headers.location ?? null, cookies: res.headers["set-cookie"] ?? [], raw, text, json });
      });
    });
    req.setTimeout(30_000, () => req.destroy(new Error("no answer in 30 s")));
    req.on("error", failed);
    req.end(body);
  });
}

/** A visitor with a cookie jar, as a browser keeps one: the last word on a name counts, an expired one is gone, a
 *  `Secure` one only travels on https. */
class Visitor {
  jar = new Map();
  constructor({ host = "192.168.1.50:8080", proto = null, port = PORT.site, cookies = {} } = {}) {
    Object.assign(this, { host, proto, port });
    for (const [k, v] of Object.entries(cookies)) this.jar.set(k, { value: v, secure: false });
  }
  take(lines) {
    for (const line of lines) {
      const [pair, ...attrs] = line.split(";").map((s) => s.trim());
      const eq = pair.indexOf("=");
      const at = Object.fromEntries(attrs.map((a) => { const i = a.indexOf("="); return i < 0 ? [a.toLowerCase(), true] : [a.slice(0, i).toLowerCase(), a.slice(i + 1)]; }));
      const over = at["max-age"] !== undefined ? Number(at["max-age"]) <= 0 : at.expires !== undefined && Date.parse(at.expires) <= Date.now();
      if (over || !pair.slice(eq + 1)) this.jar.delete(pair.slice(0, eq));
      else this.jar.set(pair.slice(0, eq), { value: pair.slice(eq + 1), secure: !!at.secure, attrs: at });
    }
  }
  async ask(method, p, { headers = {}, json, body } = {}) {
    const h = { Host: this.host, ...(this.proto ? { "X-Forwarded-Proto": this.proto } : {}), ...headers };
    const cookie = [...this.jar].filter(([, c]) => !c.secure || this.proto === "https").map(([k, c]) => `${k}=${c.value}`).join("; ");
    if (cookie) h.Cookie = cookie;
    if (json !== undefined) { body = JSON.stringify(json); h["Content-Type"] = "application/json"; }
    if (body !== undefined) h["Content-Length"] = Buffer.byteLength(body);
    const r = await send({ port: this.port, method, path: p, headers: h, body });
    this.take(r.cookies);
    return r;
  }
  get = (p, o) => this.ask("GET", p, o);
  /** Follow redirects as a browser does; the steps, the last one the page. */
  async walk(p, most = 8) {
    const steps = [];
    for (let at = p, i = 0; i < most; i++) {
      const r = await this.ask("GET", at, { headers: { Accept: "text/html" } });
      steps.push({ at, status: r.status, r });
      if (![301, 302, 303, 307, 308].includes(r.status)) return steps;
      const next = new URL(r.location, `http://${this.host}${at}`);
      if (next.host !== this.host) { steps.push({ at: next.href, status: 0, r }); return steps; }
      at = next.pathname + next.search + next.hash;
    }
    return steps;
  }
  session() { return this.jar.get(PLAIN) ?? this.jar.get(SECURE) ?? null; }
  signedIn() { return !!this.session(); }
  /** What this site wrote into the session (the test knows the secret). */
  async claims() {
    const name = this.jar.has(PLAIN) ? PLAIN : SECURE;
    return this.signedIn() ? decode({ token: this.session().value, secret: AUTH_SECRET, salt: name }) : null;
  }
}
/** A session as this site makes one, without a sign-in (`token` as auth.ts fills it). */
const minted = async (token, maxAge = HOUR / 1000, name = PLAIN) => ({ [name]: await encode({ token, secret: AUTH_SECRET, salt: name, maxAge }) });

// ------------------------------------------------------------------------------------------------- tickets
const b64 = (s) => Buffer.from(s).toString("base64url");
const nowS = () => Math.floor(Date.now() / 1000);
function ticket(over = {}, { secret = SECRET, payload } = {}) {
  const iat = nowS();
  const claims = { aud: "replay", sub: "7", name: "Leyla", role: "staff", court: null, jti: randomBytes(9).toString("base64url"), iat, exp: iat + 60, ...over };
  for (const k of Object.keys(claims)) if (claims[k] === undefined) delete claims[k];
  const p = `v1.${payload ?? b64(JSON.stringify(claims))}`;
  return `${p}.${createHmac("sha256", secret).update(p).digest("base64url")}`;
}
const door = (t, to = "/courts") => `/court-login?t=${encodeURIComponent(t)}&to=${encodeURIComponent(to)}`;
async function signedIn(claims = {}, opts = {}) {
  const v = new Visitor(opts);
  const r = await v.get(door(ticket(claims), opts.to));
  if (r.status !== 303 || !v.signedIn()) throw new Error(`the ticket was not taken: ${r.status} ${r.location}`);
  return v;
}
const screenOf = (court, opts) => signedIn({ sub: `device:${court}`, name: "Court tablet", role: "screen", court }, opts);

// ------------------------------------------------------------------------------------------------- the media server's stand-in
/** The two answers this site needs of MediaMTX: who publishes, and the live playlists. Like the real one on a court's
 *  computer it wants the site's own user and password. (The replay and the clips come out of its recordings.) */
const media = {
  publishing: ["court1-north", "court1-south", "court1-cam3", "court1-cam6", "court1-det-cam1", "court2-north", "court10-north"],
  refused: 0,
  server: null,
  async start() {
    this.server = http.createServer((req, res) => {
      const u = new URL(req.url, "http://media");
      if (req.headers.authorization !== `Basic ${Buffer.from(`site:${MTX_PASS}`).toString("base64")}`) {
        this.refused++;
        res.writeHead(401).end();
        return;
      }
      if (u.pathname === "/v3/paths/list") {
        res.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify({ items: this.publishing.map((name) => ({ name, ready: true })) }));
        return;
      }
      const live = /^\/([^/]+)\/index\.m3u8$/.exec(u.pathname);
      if (live && this.publishing.includes(live[1])) {
        res.writeHead(200, { "Content-Type": "application/vnd.apple.mpegurl" }).end(`#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=1\nvideo1_stream.m3u8?of=${live[1]}\n`);
        return;
      }
      res.writeHead(404).end();
    });
    this.server.listen(PORT.media, "127.0.0.1");
    await new Promise((up, down) => { this.server.once("listening", up); this.server.once("error", down); });
  },
  async stop() {
    this.server?.closeAllConnections();
    await new Promise((done) => (this.server ? this.server.close(done) : done()));
    this.server = null;
  },
};
const videoOf = (camera) => Buffer.concat([Buffer.from(`video of ${camera} `), Buffer.alloc(4000, camera)]);

/** The bytes of what people say, in every made-up recording. */
const SOUND = Buffer.from("what people say on court");
/** One real picture, 320 x 180 and blue (H.264), and what a player has to know of it: for what Chrome is to play. */
const BLUE = Buffer.from(`000000cc65888404bc4628000953c7000121e8e000238b${"27".repeat(19)}${"5d75d7".repeat(55)}80`, "hex");
const AVCC = Buffer.from("0142c00bffe100186742c00bdc1419f9f011000003000100000300040f142b8001000568ce0f2c80", "hex");
/** A recording file as MediaMTX writes one (fragmented MP4 with its `mtxi` box): `sec` seconds from `at`, one keyframe
 *  and one more frame a second, and beside them the sound of the camera's microphone. Every file is a stream of its own,
 *  as after a cut. Without a real picture in it (its bytes say its second: 1, 2, 3 ...), enough for the replay's
 *  playlists and pieces and for a clip; `real`: a blue one, which plays. */
function recording(at, sec, real = false) {
  const u32 = (...n) => { const b = Buffer.alloc(4 * n.length); n.forEach((v, i) => b.writeUInt32BE(v >>> 0, i * 4)); return b; };
  const u64 = (n) => { const b = Buffer.alloc(8); b.writeBigUInt64BE(BigInt(n)); return b; };
  const box = (type, ...of) => { const body = Buffer.concat(of); return Buffer.concat([u32(8 + body.length), Buffer.from(type, "latin1"), body]); };
  const SCALE = 90_000;
  const track = (id, kind, entry, size) => box("trak",
    box("tkhd", u32(3, 0, 0, id), Buffer.alloc(60), size),
    box("mdia",
      box("mdhd", u32(0, 0, 0, SCALE, 0, 0)),
      box("hdlr", u32(0, 0), Buffer.from(kind), Buffer.alloc(13)),
      box("minf", box("stbl", box("stsd", u32(0, 1), entry), ...["stts", "stsc", "stco"].map((t) => box(t, u32(0, 0))), box("stsz", u32(0, 0, 0))))));
  const picture = Buffer.concat([u32(0, 1, 0, 0, 0, 0), u32((320 << 16) | 180, 0x480000, 0x480000, 0), Buffer.from([0, 1]), Buffer.alloc(32), Buffer.from([0, 24, 255, 255])]);
  const file = [
    box("ftyp", Buffer.from("isom"), u32(512), Buffer.from("isomiso5")),
    box("moov",
      box("mvhd", u32(0, 0, 0, 1000, sec * 1000), Buffer.alloc(80)),
      track(1, "vide", box("avc1", picture, ...(real ? [box("avcC", AVCC)] : [])), u32(320 << 16, 180 << 16)), track(2, "soun", box("mp4a", Buffer.alloc(28)), u32(0, 0)),
      box("mvex", box("trex", u32(0, 1, 1, 0, 0, 0)), box("trex", u32(0, 2, 1, 0, 0, 0))),
      box("udta", box("mtxi", u32(0), createHash("md5").update(`stream ${at}`).digest(), u64(0), u64(0), u64(BigInt(Math.round(at)) * 1_000_000n)))),
  ];
  for (let s = 0; s < sec; s++) {
    const two = real ? [BLUE, BLUE] : [Buffer.alloc(40, s + 1), Buffer.alloc(20, s + 1)];
    const part = (id, dataAt, ...rows) => box("traf", box("tfhd", u32(0x020000, id)), box("tfdt", u32(0x01000000), u64(s * SCALE)), box("trun", u32(0x701, rows.length, dataAt), ...rows));
    const moof = (dataAt) => box("moof", box("mfhd", u32(0, s + 1)),
      part(1, dataAt, u32(SCALE / 2, two[0].length, 0x02000000), u32(SCALE / 2, two[1].length, 0x01010000)), part(2, dataAt + two[0].length + two[1].length, u32(SCALE, SOUND.length, 0x02000000)));
    file.push(moof(moof(0).length + 8), box("mdat", ...two, SOUND));
  }
  return Buffer.concat(file);
}
/** What a saved film holds: its tracks, how long it plays (s), and of which seconds of the recording its pictures are. */
function filmOf(b) {
  const after = (box) => b.indexOf(box, 0, "latin1") + 4;
  return { tracks: [...b.toString("latin1").matchAll(/hdlr[\s\S]{8}(\w{4})/g)].map((m) => m[1]).join(), sound: b.includes(SOUND), sec: b.readUInt32BE(after("mvhd") + 16) / 1000,
    seconds: [...new Set(b.subarray(after("mdat")))].map((v) => v - 1).join(" ") };
}
const nameAt = (ms) => { const d = new Date(ms); const p = (n, w = 2) => String(n).padStart(w, "0"); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}-${p(d.getMinutes())}-${p(d.getSeconds())}-${p(d.getMilliseconds() * 1000, 6)}`; };

// ------------------------------------------------------------------------------------------------- a computer with its folders
const running = new Set();
process.on("exit", () => { for (const c of running) c.kill(); });
/** A program of this part: it ends with it, and an end of its own is noticed. */
function program(args, opts) {
  const child = spawn(process.execPath, args, { windowsHide: true, ...opts });
  running.add(child);
  child.once("exit", (code) => { if ((code ?? 0) >>> 0 === FALLEN) fell = true; });
  return child;
}
/** Only what a program needs to run: nothing of the shell this check was started from. */
const CLEAN = Object.fromEntries(["PATH", "Path", "SystemRoot", "windir", "TEMP", "TMP", "HOME", "USERPROFILE"].flatMap((k) => (process.env[k] ? [[k, process.env[k]]] : [])));

let recorded = 0;
/** One court computer: its folders and its settings, and a minute recorded by every camera but the sixth; or `cameras`,
 *  from which second to which each of them did, `real` with pictures that play. `start()` runs the site on them. */
function computer(name, over = {}, cameras = null, real = false) {
  const dir = path.join(SCRATCH, name);
  const at = (...p) => path.join(dir, ...p);
  for (const d of ["recordings", "clips", "private"]) fs.mkdirSync(at(d), { recursive: true });
  fs.writeFileSync(at("courts.json"), JSON.stringify({ courts: [
    { slug: "court1", name: "Court 1", club: "Test", retentionHours: 4, cameras: [
      { path: "court1-north", label: "North end", fps: 25, group: "var" }, { path: "court1-south", label: "South end", fps: 25, group: "var" }] },
    { slug: "court2", name: "Court 2", club: "Test", retentionHours: 4, cameras: [{ path: "court2-north", label: "North end", fps: 25, group: "var" }] },
    { slug: "court10", name: "Court 10", club: "Test", retentionHours: 4, cameras: [{ path: "court10-north", label: "North end", fps: 25, group: "var" }] },
  ] }));
  const began = (recorded = Date.now() - 120_000);
  cameras ??= Object.fromEntries(["court1-north", "court1-south", "court1-cam3", "court1-det-cam1", "court2-north", "court10-north"].map((cam) => [cam, [[0, 60]]]));
  for (const [cam, parts] of Object.entries(cameras)) {
    fs.mkdirSync(at("recordings", cam), { recursive: true });
    for (const [from, to] of parts) fs.writeFileSync(at("recordings", cam, `${nameAt(began + from * 1000)}.mp4`), recording(began + from * 1000, to - from, real));
  }
  const url = `http://127.0.0.1:${PORT.media}`;
  // what padel_analytics court_web/replay_config.py sets (site_env)
  const env = {
    NODE_ENV: "production", PORT: String(PORT.site), HOSTNAME: "127.0.0.1", AUTH_TRUST_HOST: "true", AUTH_SECRET, COURT_TICKET_SECRET: SECRET,
    MONGODB_URI: "", RECORDINGS_DIR: at("recordings"), CLIPS_DIR: at("clips"), OFFSETS_FILE: at("private", "offsets.json"), COURTS_FILE: at("courts.json"),
    COURT_ENDED_FILE: at("private", "ended.json"),
    MEDIAMTX_PLAYBACK_URL: url, MEDIAMTX_HLS_URL: url, MEDIAMTX_API_URL: url, MEDIAMTX_READ_USER: "site", MEDIAMTX_READ_PASS: MTX_PASS,
    DRAWN_AGENT_TOKEN: AGENT, PUBLISH_PASS: AGENT, THUMBS: "0", COURT_PC_COURT: "", PUBLIC_URL: "", CLIP_KEEP_DAYS: "30", ...over,
  };
  let child = null;
  let log = "";
  const me = {
    dir, at, env, began,
    clips: () => fs.readdirSync(at("clips")).sort(),
    log: () => log,
    async start(more = {}) {
      const free = await new Promise((ok) => { const s = net.createServer().once("error", () => ok(false)).once("listening", () => s.close(() => ok(true))).listen(PORT.site, "127.0.0.1"); });
      if (!free) throw new Error(`port ${PORT.site} is taken: PORT0=...`);
      const all = { ...CLEAN, ...env, ...more };
      for (const k of Object.keys(all)) if (all[k] === undefined) delete all[k];
      log = "";
      logOfSite = me.log;
      child = program(["server.js"], { cwd: SITE, env: all, stdio: ["ignore", "pipe", "pipe"] });
      for (const s of [child.stdout, child.stderr]) s.on("data", (d) => (log += d));
      if (!(await until(async () => (await send({ path: "/api/version" })).status === 200, 30_000))) throw new Error(`the site did not start:\n${log}`);
      return me;
    },
    /** As a power cut ends it: nothing of the site's gets to run. */
    async stop() {
      if (!child) return;
      if (child.exitCode === null && child.signalCode === null) { // (one that has ended by itself says so no second time)
        const gone = new Promise((done) => child.once("exit", done));
        child.kill("SIGKILL");
        await gone;
      }
      running.delete(child);
      child = null;
    },
  };
  return me;
}

/** A clip as an earlier run left it, `ageMs` old. */
function oldClip(pc, ageMs, over = {}) {
  const made = Date.now() - ageMs;
  const id = Math.floor(made / 1000).toString(16).padStart(8, "0") + randomBytes(8).toString("hex");
  const file = "court1-north.mp4";
  fs.mkdirSync(pc.at("clips", id));
  fs.writeFileSync(pc.at("clips", id, file), videoOf("court1-north"));
  const doc = { id, courtSlug: "court1", label: `made ${Math.round(ageMs / DAY)} days ago`, start: new Date(made - 60_000), durationSec: 10,
    cameras: [{ path: "court1-north", label: "North end", file, bytes: 4000 }], createdBy: "court:7", createdAt: new Date(made), shareToken: randomBytes(12).toString("base64url"), ...over };
  fs.writeFileSync(pc.at("clips", id, "clip.json"), JSON.stringify(doc));
  return { id, token: doc.shareToken };
}
/** So many seconds after the newest computer's recordings began. */
const second = (s) => new Date(recorded + s * 1000).toISOString();
const saveBody = (over = {}) => ({ courtSlug: "court1", start: second(20), durationSec: 10, label: "Match point", ...over });
const save = (v, over, opts = {}) => v.ask("POST", "/api/clips", { json: saveBody(over), ...opts });
/** (the site's first look at the media server has two seconds: on the first start after a build it can miss a camera without a recording) */
const sixthThere = (v) => until(async () => (await v.get("/api/live/cameras?court=court1")).json?.cameras.includes("court1-cam6"), 8000);
const words = (key, lang = "en") => DICT[key][lang];
/** What the server tells a page's code (components/site-mode.tsx, components/nav-links.tsx). */
const told = (page, name) => { const m = new RegExp(`${name}\\\\":(true|false)`).exec(page.text); return m ? m[1] === "true" : null; };
/** What a page says, without its code. */
const visible = (html) => html.replace(/<script[\s\S]*?<\/script>/g, " ").replace(/<style[\s\S]*?<\/style>/g, " ").replace(/<!--.*?-->/g, "").replace(/<[^>]+>/g, " ")
  .replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&").replace(/\s+/g, " ");

// ================================================================================================= the parts
async function clipsAsFiles() {
  const pc = await computer("clips").start();
  const staff = await signedIn();
  await sixthThere(staff);
  const start = second(20.7);
  const r = await save(staff, { start, label: "  Match point  " });
  const id = r.json?.clip?.id;
  check(r.status === 201 && /^[0-9a-f]{24}$/.test(id), "staff save a moment", r.status);
  const cams = ["court1-north", "court1-south", "court1-cam3", "court1-det-cam1"];
  const files = fs.readdirSync(pc.at("clips", id)).sort();
  check(files.join() === [...cams.map((c) => `${c}.mp4`), "clip.json"].sort().join(), "one video a camera and clip.json, nothing else", files.join(" "));
  const onDisk = (camera) => fs.readFileSync(pc.at("clips", id, `${camera}.mp4`));
  const films = cams.map((c) => filmOf(onDisk(c)));
  check(films.every((f) => f.seconds === "20 21 22 23 24 25 26 27 28 29 30" && f.sec === 10), "every camera of the court was cut at that moment", `${films[0].sec} s, seconds ${films[0].seconds}`);
  check(films.every((f) => f.tracks === "vide" && !f.sound), "the pictures only: what the cameras' microphones heard is in none of them", films.map((f) => f.tracks).join(" "));
  const doc = JSON.parse(fs.readFileSync(pc.at("clips", id, "clip.json"), "utf8"));
  check(Object.keys(doc).join() === "id,courtSlug,label,start,durationSec,cameras,createdBy,createdAt,shareToken,missing" && doc.id === id && doc.label === "Match point" && doc.start === start && doc.durationSec === 10
    && doc.cameras.length === 4 && Object.keys(doc.cameras[0]).join() === "path,label,file,bytes" && doc.createdBy === "court:7" && doc.shareToken.length === 16,
    "clip.json is the description the database would hold");
  check(JSON.stringify(doc.missing) === '{"of":10,"cameras":[{"label":"Camera 6","sec":0}]}' && JSON.stringify(r.json.clip.missing) === JSON.stringify(doc.missing), "with the camera that has nothing of it, and the answer names it too", JSON.stringify(doc.missing));
  const list = await staff.get("/api/clips");
  check(list.json?.clips.length === 1 && list.json.clips[0].id === id && list.json.clips[0].label === "Match point", "it is in the list");
  check(!list.text.includes(pc.dir.replace(/\\/g, "\\\\")) && !list.text.includes('"file"'), "the list tells no file names");
  const page = await staff.get("/clips");
  check(page.status === 200 && visible(page.text).includes("Match point"), "and on the clips page");
  check((await staff.get(`/clips/${id}`)).status === 200, "it has its own page");
  const f = await staff.get(`/api/clips/${id}/file?camera=court1-south`);
  check(f.status === 200 && f.raw.equals(onDisk("court1-south")), "its video plays", `${f.raw.length} B`);
  const some = await staff.get(`/api/clips/${id}/file?camera=court1-south`, { headers: { Range: "bytes=3-9" } });
  check(some.status === 206 && some.raw.equals(onDisk("court1-south").subarray(3, 10)), "in pieces too (Range)");
  await table("no other file comes out of a clip", [["court2-north"], ["../../courts.json"], ["clip.json"], ["court1-north.mp4"], [""]], async (camera) => {
    const x = await staff.get(`/api/clips/${id}/file?camera=${encodeURIComponent(camera)}`);
    return [camera || "(none)", x.status === 404 ? "" : x.status];
  });
  await table("made-up clips are not found, never an error page", [["0".repeat(24)], ["x"], ["..%2f..%2fcourts.json"], ["%00"], [id.toUpperCase().replace(/^/, "Z").slice(0, 24)], ["thumbs"]], async (bad) => {
    const [a, b] = [await staff.get(`/clips/${bad}`), await staff.get(`/api/clips/${bad}/file?camera=court1-north`)];
    // (the page's frame is on its way before the clip is looked for, so "not found" comes as a page, not as a 404)
    return [bad, a.text.includes(words("nf.title")) && b.status === 404 ? "" : `${a.status} ${b.status}`];
  });

  // a save that fails leaves nothing behind
  const before = pc.clips().join();
  const none = await save(staff, { start: second(65) });
  check(none.status === 503 && none.json?.error === "nothing recorded at that time" && pc.clips().join() === before, "nothing recorded then: said, and nothing left", none.text);
  // (a disk that takes no film: in the place of the clips' folder lies a file)
  fs.renameSync(pc.at("clips"), pc.at("away"));
  fs.writeFileSync(pc.at("clips"), "");
  const refused = await save(staff);
  fs.unlinkSync(pc.at("clips"));
  fs.renameSync(pc.at("away"), pc.at("clips"));
  check(refused.status === 503 && refused.json?.error === "the clip could not be saved" && pc.clips().join() === before, "the disk takes no film: said, and nothing left", refused.text);
  // a clip comes out of the recordings: the media server need not answer, or even run
  await media.stop();
  fs.renameSync(pc.at("recordings", "court1-south"), pc.at("away"));
  const three = await save(staff, { label: "Without the south" });
  fs.renameSync(pc.at("away"), pc.at("recordings", "court1-south"));
  await media.start();
  check(three.status === 201 && three.json.clip.cameras.map((c) => c.path.slice(7)).join() === "north,cam3,det-cam1", "a camera that has nothing is left out, and a save needs no media server", three.json?.clip?.cameras.map((c) => c.path).join(" "));
  const odd = await save(staff, { courtSlug: "court2", durationSec: 9.358601 });
  const plain = JSON.parse(fs.readFileSync(pc.at("clips", odd.json.clip.id, "clip.json"), "utf8"));
  check(plain.durationSec === 9.359 && filmOf(fs.readFileSync(pc.at("clips", odd.json.clip.id, "court2-north.mp4"))).sec === 9.359, "near the live edge a clip is as long as it can be, no whole seconds", plain.durationSec);
  check(Object.keys(plain).join() === "id,courtSlug,label,start,durationSec,cameras,createdBy,createdAt,shareToken" && Object.keys(plain.cameras[0]).join() === "path,label,file,bytes", "and of a clip that lacks nothing nothing is said");
  await staff.ask("DELETE", `/api/clips/${odd.json.clip.id}`);
  await table("a wrong wish is refused before anything is cut", [
    ["another court", { courtSlug: "court9" }, 404], ["no moment", { start: "x" }, 400], ["a second", { durationSec: 1 }, 400], ["three minutes", { durationSec: 180 }, 400],
  ], async (name, over, want) => { const x = await save(staff, over); return [name, x.status === want ? "" : x.status]; });

  // the power goes in the middle of a save: what that leaves is a part of a film, and no clip.json, which is written last
  // (a film is cut in a few milliseconds: the last one and clip.json may carry the very same time)
  const made = Object.fromEntries(files.map((f) => [f, fs.statSync(pc.at("clips", id, f)).mtimeMs]));
  check(files.every((f) => made[f] <= made["clip.json"]), "clip.json is written last", JSON.stringify(made));
  await pc.stop();
  const torn = "6".repeat(24);
  fs.mkdirSync(pc.at("clips", torn));
  fs.writeFileSync(pc.at("clips", torn, "court1-north.mp4"), onDisk("court1-north").subarray(0, 700));
  // and what else may lie in that folder
  const notes = pc.at("clips", "thumbs", "court1-north");
  fs.mkdirSync(notes, { recursive: true });
  fs.writeFileSync(path.join(notes, "keep.jpg"), "x");
  fs.mkdirSync(pc.at("clips", "overlay"));
  fs.writeFileSync(pc.at("clips", "overlay", "keep.json"), "{}");
  fs.mkdirSync(pc.at("clips", "0123456789abcdef01234567 copy"));
  fs.writeFileSync(pc.at("clips", "a".repeat(24)), "a file, not a folder");
  const outside = pc.at("private", "outside");
  fs.mkdirSync(outside);
  fs.writeFileSync(path.join(outside, "keep.mp4"), "x");
  const longAgo = new Date(Date.now() - 3 * HOUR);
  fs.symlinkSync(outside, pc.at("clips", "b".repeat(24)), "junction");
  const garbled = "c".repeat(24);
  fs.mkdirSync(pc.at("clips", garbled));
  fs.writeFileSync(pc.at("clips", garbled, "clip.json"), '{ "id": "ccc');
  fs.utimesSync(pc.at("clips", garbled), longAgo, longAgo);
  fs.utimesSync(outside, longAgo, longAgo);

  await pc.start();
  await sleep(300);
  check(pc.clips().includes(torn), "started again at once, the torn folder is still there: a save may be running");
  const again = await staff.get("/api/clips");
  check(again.json?.clips.map((c) => c.label).join() === "Without the south,Match point", "the clips are all there after a restart, newest first; a broken description takes nothing down",
    again.json?.clips.map((c) => c.label).join());
  check((await staff.get("/clips")).status === 200 && /cannot be read/.test(pc.log()), "and the log names it");
  await pc.stop();
  fs.utimesSync(pc.at("clips", torn), longAgo, longAgo);
  await pc.start();
  check(await until(() => !pc.clips().includes(torn), 5000), "an hour later it goes at the start");
  check(fs.existsSync(path.join(notes, "keep.jpg")) && fs.existsSync(pc.at("clips", "overlay", "keep.json")) && pc.clips().includes("0123456789abcdef01234567 copy")
    && pc.clips().includes("a".repeat(24)) && pc.clips().includes("b".repeat(24)) && fs.existsSync(path.join(outside, "keep.mp4")) && pc.clips().includes(garbled),
    "nothing else goes: thumbnails, drawings, a copy, a file, a link to another folder, a clip whose description is broken");
  await pc.stop();
  // a folder of our server's clips (their descriptions are in the database) must not be emptied by mistake
  const many = Array.from({ length: 21 }, (_, i) => `${"d".repeat(22)}${i.toString(16).padStart(2, "0")}`);
  for (const m of many) { fs.mkdirSync(pc.at("clips", m)); fs.utimesSync(pc.at("clips", m), longAgo, longAgo); }
  await pc.start();
  await until(() => /left as they are/.test(pc.log()), 5000);
  check(many.every((m) => pc.clips().includes(m)) && /left as they are/.test(pc.log()), "21 folders without a description are not a crash's: none goes, the log says so");
  await pc.stop();
}

async function deleting() {
  const pc = computer("delete");
  const young = oldClip(pc, 29 * DAY);
  const old = oldClip(pc, 31 * DAY);
  await pc.start();
  check(await until(() => !pc.clips().includes(old.id), 5000), "a clip of 31 days goes at the start (CLIP_KEEP_DAYS=30)");
  check(pc.clips().includes(young.id), "one of 29 days stays");
  const full = computer("full", { CLIP_KEEP_GB: "0.00003" }); // room for 30,000 bytes; an old clip here has 4,000
  const rows = [19, 17, 15, 13, 11, 9, 7, 5, 3].map((d) => oldClip(full, d * DAY).id); // the oldest first
  const there = () => full.clips().sort().join();
  await pc.stop();
  await full.start();
  check(await until(() => there() === rows.slice(2).sort().join(), 5000), "clips beyond CLIP_KEEP_GB: the oldest go at the start", full.clips().length);
  const saver = await signedIn();
  const big = (await save(saver)).json?.clip;
  const has = big?.cameras.reduce((n, c) => n + c.bytes, 0) ?? 0;
  const fit = Math.floor((30_000 - has) / 4000); // so many old ones have room beside the new one
  check(has > 4000 && fit > 0 && fit < 7 && (await until(() => there() === [big.id, ...rows.slice(-fit)].sort().join(), 9000)), "and after a save, at once; the new one stays", `${has} bytes, ${full.clips().length} clips`);
  await full.stop();
  // whose: of whoever has the most, or one account that saves and saves would push a referee's clips out
  const shared = computer("shared", { CLIP_KEEP_GB: "0.00003" });
  const referee = [20, 18].map((d) => oldClip(shared, d * DAY).id);
  const hers = [16, 14, 12, 10, 8, 6, 4, 2, 1].map((d) => oldClip(shared, d * DAY, { createdBy: "court:9" }).id);
  const left = (...want) => shared.clips().join() === want.sort().join();
  await shared.start();
  check(await until(() => left(...referee, ...hers.slice(4)), 5000), "one account has nine clips, a referee two older ones: the four that must go are the first one's oldest", `${shared.clips().filter((c) => referee.includes(c)).length} of the referee's are left`);
  const next = (await save(await signedIn({ sub: "9", name: "Aysel", role: "player" }))).json?.clip?.id;
  check(!!next && (await until(() => left(...referee, ...hers.slice(5), next), 9000)), "after her next save too: the referee's stay", `${shared.clips().length} clips`);
  await shared.stop();
  await moreThanAPage();
  await pc.start();
  const admin = await signedIn({ sub: "1", name: "Rauf", role: "admin" });
  const staff = await signedIn();
  const player = await signedIn({ sub: "9", name: "Aysel", role: "player" });
  const screen = await screenOf("court1");
  for (const lang of ["en", "ru", "az"]) {
    staff.jar.set("padel_lang", { value: lang });
    const text = visible((await staff.get("/clips")).text);
    const want = words("clips.keep", lang).replace("{n}", "30");
    check(text.includes(want), `the clips page says how long they stay (${lang})`, want);
  }
  staff.jar.delete("padel_lang");
  const bins = async (v) => ((await v.get("/clips")).text.match(/clip-bin/g) ?? []).length;
  check((await bins(admin)) > 0 && (await bins(staff)) > 0 && (await bins(player)) === 0, "admins and staff have the button, players not");

  const made = (await save(staff)).json.clip;
  const link = `/api/clips/shared/${made.shareToken}/file?camera=court1-north`;
  check((await send({ path: link })).status === 200, "its share link plays without a login");
  const say = (p, h = {}) => ({ headers: { "Sec-Fetch-Site": "same-origin", ...h } });
  await table("who may not delete", [
    ["nobody signed in", new Visitor(), 401, {}], ["a player", player, 403, {}], ["the court's screen", screen, 403, {}],
    ["a page of another site", staff, 403, { "Sec-Fetch-Site": "cross-site" }], ["another program on this address", staff, 403, { "Sec-Fetch-Site": "same-site" }],
  ], async (name, v, want, h) => {
    const r = await v.ask("DELETE", `/api/clips/${made.id}`, say(0, h));
    return [name, r.status === want && fs.existsSync(pc.at("clips", made.id, "clip.json")) ? "" : r.status];
  });
  const outside = pc.at("private", "outside");
  fs.mkdirSync(outside);
  fs.writeFileSync(path.join(outside, "keep.mp4"), "x");
  const bare = "e".repeat(24);
  fs.mkdirSync(pc.at("clips", bare));
  fs.symlinkSync(outside, pc.at("clips", "b".repeat(24)), "junction");
  fs.writeFileSync(path.join(outside, "clip.json"), fs.readFileSync(pc.at("clips", made.id, "clip.json")));
  await table("what is not a clip cannot be deleted", [["f".repeat(24)], [bare], ["thumbs"], ["..%2f..%2fprivate"], [".."], [`${made.id}%2f..%2f${young.id}`]], async (id) => {
    const r = await staff.ask("DELETE", `/api/clips/${id}`, say());
    return [id, [404, 405, 307, 308].includes(r.status) && pc.clips().includes(bare) && fs.existsSync(path.join(outside, "keep.mp4")) && pc.clips().includes(young.id) ? "" : `${r.status} ${r.text.slice(0, 80)}`];
  });
  // a link to another folder that even holds a description: what lies behind it is not ours to delete
  const linked = await staff.ask("DELETE", `/api/clips/${"b".repeat(24)}`, say());
  check(linked.status === 404 && fs.readdirSync(outside).join() === "clip.json,keep.mp4", "nor what lies behind a link to another folder", linked.status);
  const shown = (await staff.get("/api/clips")).json.clips.map((c) => c.id);
  check(shown.includes(made.id) && !shown.includes("b".repeat(24)) && (await staff.get(`/clips/${"b".repeat(24)}`)).text.includes(words("nf.title")), "and it is no clip on the pages either");

  const watched = fs.openSync(pc.at("clips", made.id, "court1-north.mp4"), "r"); // somebody is watching it
  fs.symlinkSync(outside, pc.at("clips", made.id, "inside"), "junction");
  const gone = await staff.ask("DELETE", `/api/clips/${made.id}`, say());
  fs.closeSync(watched);
  check(gone.status === 200 && gone.json?.ok === true, "staff delete a clip", gone.status);
  check(await until(() => !pc.clips().includes(made.id), 3000), "its folder is gone, though somebody was watching");
  check(fs.existsSync(path.join(outside, "keep.mp4")), "a link inside it was not followed");
  const after = [await send({ path: link }), await send({ path: `/share/${made.shareToken}` }), await staff.get(`/api/clips/${made.id}/file?camera=court1-north`), await staff.ask("DELETE", `/api/clips/${made.id}`, say())];
  check(after.every((r) => r.status === 404) && (await staff.get(`/clips/${made.id}`)).text.includes(words("nf.title")) && !(await staff.get("/clips")).text.includes(made.id),
    "its link, its page and its videos are gone at once", after.map((r) => r.status).join(" "));
  check((await admin.ask("DELETE", `/api/clips/${young.id}`, say())).status === 200 && !pc.clips().includes(young.id), "an admin deletes one from an earlier run");
  await pc.stop();

  // once a day, without a restart (the clock is the test's)
  const daily = computer("daily");
  process.env.CLIPS_DIR = daily.at("clips");
  const { keepClipsClean } = await lib("clip-files");
  mock.timers.enable({ apis: ["setInterval"] });
  keepClipsClean(30);
  const late = oldClip(daily, 31 * DAY);
  await sleep(200);
  mock.timers.tick(DAY - 1000);
  await sleep(200);
  const still = daily.clips().includes(late.id);
  mock.timers.tick(2000);
  check(still && (await until(() => !daily.clips().includes(late.id), 3000)), "and once a day while the site runs");
  mock.timers.reset();

  const forever = computer("forever", { CLIP_KEEP_DAYS: "" });
  const veryOld = oldClip(forever, 400 * DAY);
  await forever.start();
  await sleep(300);
  const v = await signedIn();
  const text = visible((await v.get("/clips")).text);
  check(forever.clips().includes(veryOld.id) && text.includes("made 400 days ago") && !text.includes("they go by themselves"), "without CLIP_KEEP_DAYS clips stay, and the page promises nothing");
  await forever.stop();
}

/** The clips page shows 200; the ones before them are one tap further. */
async function moreThanAPage() {
  const pc = computer("many");
  // the newest first; and between them another one's, which are not hers and do not count
  const ids = Array.from({ length: 205 }, (_, i) => oldClip(pc, (i + 1) * HOUR, { createdBy: "court:9" }).id);
  for (const h of [0.5, 100.5, 199.5, 204.5]) oldClip(pc, h * HOUR);
  await pc.start();
  const player = await signedIn({ sub: "9", name: "Aysel", role: "player" });
  const listed = (r) => [...r.text.matchAll(/href="\/clips\/([0-9a-f]{24})"/g)].map((m) => m[1]).join();
  const older = (r) => /href="(\/clips\?before=[^"]*)"/.exec(r.text)?.[1] ?? null;
  const first = await player.get("/clips");
  check(listed(first) === ids.slice(0, 200).join() && older(first) === `/clips?before=${ids[199]}`, "205 clips of a player's, and other people's between them: her newest 200, and a link to the older ones", older(first));
  const second = await player.get(older(first) ?? "/clips");
  check(listed(second) === ids.slice(200).join() && older(second) === null, "behind it the other five, and no further link");
  for (const lang of ["en", "ru", "az"]) {
    const v = await signedIn({ sub: "9", role: "player" }, { cookies: { padel_lang: lang } });
    check(visible((await v.get("/clips")).text).includes(words("clips.older", lang)), `the link's words (${lang})`, words("clips.older", lang));
  }
  await table("an address that names no clip shows the newest", [["?before="], ["?before=x"], ["?before=../../courts.json"], [`?before=${ids[50]}&before=${ids[60]}`]],
    async (q) => { const r = await player.get(`/clips${q}`); return [q.slice(0, 40), r.status === 200 && listed(r) === listed(first) ? "" : `${r.status} ${listed(r).length}`]; });
  await (await signedIn()).ask("DELETE", `/api/clips/${ids[199]}`);
  check(listed(await player.get(`/clips?before=${ids[199]}`)) === ids.slice(200).join(), "the clip in the address was deleted meanwhile: the same five");
  const none = await player.get(`/clips?before=${ids[204]}`);
  check((none.status === 307 && none.location === "/clips") || /NEXT_REDIRECT;replace;\/clips;307/.test(none.text), "nothing older any more: back to the newest, not an empty page", none.status);
  await pc.stop();

  // our own server has them in its database: the same there (asked of the program itself; the database is this list)
  delete process.env.COURT_TICKET_SECRET;
  const { ObjectId } = await import("mongodb");
  let docs = Array.from({ length: 7 }, (_, i) => { const at = Date.now() - (i + 1) * HOUR; return { _id: new ObjectId(Math.floor(at / 1000).toString(16) + randomBytes(8).toString("hex")), createdAt: new Date(at), createdBy: ["a@b.example", "c@d.example", "65f000000000000000000001"][i % 3] }; });
  const all = docs.map((d) => String(d._id));
  globalThis._mongoClientPromise = Promise.resolve({ db: () => ({ collection: () => ({
    find: (q, { sort, limit }) => ({ toArray: async () => docs.filter((d) => (!q.createdAt || d.createdAt < q.createdAt.$lt) && (!q.createdBy || q.createdBy.$in.includes(d.createdBy))).sort((a, b) => sort.createdAt * (a.createdAt - b.createdAt)).slice(0, limit) }),
    findOne: async (q) => docs.find((d) => d._id.equals(q._id)) ?? null,
  }) }) });
  const { clipFileName, clipsOf, getClipFor, listClips } = await lib("clips");
  const page = async (...args) => (await listClips(...args)).map((d) => String(d._id)).join();
  const [one, two] = [await page(3), await page(3, all[2])];
  docs = docs.filter((_, i) => i !== 2);
  check(one === all.slice(0, 3).join() && two === all.slice(3, 6).join() && (await page(3, all[2])) === two, "with a database the older ones are behind the same link, also of a clip deleted meanwhile");
  // (an account's clips carry its e-mail address, or its id when it has none)
  const anna = clipsOf({ role: "player", email: "a@b.example", id: "65f000000000000000000001" });
  const hers = await page(9, undefined, anna), others = await Promise.all([all[0], all[1]].map((id) => getClipFor(id, anna)));
  check(hers === [0, 3, 5, 6].map((i) => all[i]).join() && others[0] && others[1] === null && (await page(9, undefined, clipsOf({ role: "staff", email: "x@y.example" }))).split(",").length === 6, "and there too a player's own are all she sees, staff see everybody's", `${hers.split(",").length} of ${docs.length}`);
  delete globalThis._mongoClientPromise;
  // (our server's clock is not the club's)
  const zone = process.env.TZ;
  process.env.TZ = "UTC";
  process.env.COURTS_FILE = pc.at("courts.json");
  const called = await clipFileName({ courtSlug: "court1", label: "Net touch", start: new Date("2026-12-24T07:01:26Z"), cameras: [{ path: "court1-north", label: "North end" }] }, "court1-north", "en");
  if (zone === undefined) delete process.env.TZ;
  else process.env.TZ = zone;
  check(called === "Net touch, Court 1, 2026-12-24 11-01.mp4", "and a downloaded video has the club's time in its name", called);
}

async function align() {
  const pc = await computer("align").start();
  const file = pc.at("private", "offsets.json");
  const staff = await signedIn();
  const state = async (v = staff) => (await v.get("/api/replay/state?court=court1")).json?.cameras;
  const first = await state();
  check(first?.["court1-north"].offsetMs === 0 && first["court1-north"].ranges.length === 1, "no file yet: no corrections", `${first?.["court1-north"].ranges.length} span`);
  const put = (v, offsetMs, camera = "court1-north", court = "court1") => v.ask("PUT", "/api/replay/offset", { json: { court, camera, offsetMs } });
  await table("who may not align, and what is no correction", [
    ["nobody signed in", new Visitor(), 500, 401], ["a player", await signedIn({ role: "player" }), 500, 403], ["the court's screen", await screenOf("court1"), 500, 403],
    ["40 s", staff, 40_000, 400], ["not a number", staff, "x", 400], ["another court's camera", staff, 500, 404, "court2-north"], ["no camera", staff, 500, 404, "../x"],
  ], async (name, v, ms, want, camera) => { const r = await put(v, ms, camera); return [name, r.status === want && !fs.existsSync(file) ? "" : r.status]; });
  const offered = await Promise.all([staff, await signedIn({ role: "admin" }), await signedIn({ role: "player" }), await screenOf("court1")].map(async (v) => told(await v.get("/courts/court1"), "align")));
  check(offered.join() === "true,true,false,false", "and who is not offered the button either", offered.join());
  check((await put(staff, -1400)).json?.offsetMs === -1400 && (await put(staff, 250, "court1-south")).status === 200, "staff align two cameras");
  const written = JSON.parse(fs.readFileSync(file, "utf8"));
  check(written["court1-north"]?.offsetMs === -1400 && written["court1-south"]?.offsetMs === 250 && written["court1-north"].updatedBy === "court:7" && !!Date.parse(written["court1-north"].updatedAt)
    && fs.readdirSync(pc.at("private")).join() === "offsets.json", "OFFSETS_FILE holds both, whole, and nothing lies beside it");
  const moved = await state();
  check(moved["court1-north"].offsetMs === -1400 && moved["court1-north"].ranges[0][0] === first["court1-north"].ranges[0][0] - 1400, "the replay shows them at once");
  const live = await staff.get("/api/live/cameras?court=court1");
  check(live.json?.offsets?.["court1-north"] === -1400, "the live page too");
  // (20.7 s after the beginning by the court's clock: 22.1 s into the north camera's recording, 20.45 s into the south's)
  const cut = (await save(staff, { start: second(20.7) })).json.clip;
  const begins = ["court1-north", "court1-south", "court1-cam3"].map((c) => filmOf(fs.readFileSync(pc.at("clips", cut.id, `${c}.mp4`))).seconds.split(" ")[0]);
  check(begins.join() === "22,20,20" && cut.start === second(20.7) && cut.durationSec === 10, "a clip is cut with them", begins.join());
  await Promise.all(Array.from({ length: 20 }, (_, i) => put(staff, i, i % 2 ? "court1-north" : "court1-cam3")));
  const many = JSON.parse(fs.readFileSync(file, "utf8"));
  check(many["court1-north"].offsetMs % 2 === 1 && many["court1-cam3"].offsetMs % 2 === 0 && many["court1-south"].offsetMs === 250, "twenty saves at once: none is lost, the file is whole");
  await put(staff, -1400);
  await pc.stop();
  await pc.start();
  check((await state())["court1-north"].offsetMs === -1400, "they are there after a restart");
  await pc.stop();

  await table("a file that cannot be used is no corrections, never an error", [
    ["cut off in the middle", () => fs.writeFileSync(file, '{ "court1-north": { "offsetMs": -14')],
    ["empty", () => fs.writeFileSync(file, "")],
    ["a list", () => fs.writeFileSync(file, "[1, 2]")],
    ["a word", () => fs.writeFileSync(file, "null")],
    ["senseless values", () => fs.writeFileSync(file, '{ "court1-north": { "offsetMs": "x" }, "court1-south": null, "court1-cam3": { "offsetMs": 9e9 } }')],
    ["a folder of that name", () => fs.mkdirSync(file)],
  ], async (name, breakIt) => {
    fs.rmSync(file, { recursive: true, force: true });
    breakIt();
    await pc.start();
    const [s, page, cams] = [await staff.get("/api/replay/state?court=court1"), await staff.get("/courts/court1"), await staff.get("/api/live/cameras?court=court1")];
    const none = Object.values(s.json?.cameras ?? { x: { offsetMs: 1 } }).every((c) => c.offsetMs === 0);
    await pc.stop();
    return [name, s.status === 200 && none && page.status === 200 && cams.status === 200 ? "" : `${s.status} ${page.status} ${cams.status}`];
  });
  fs.rmSync(file, { recursive: true, force: true });
  fs.writeFileSync(file, "\uFEFF" + '{ "court1-south": { "offsetMs": 300 } }');
  await pc.start();
  check((await state())["court1-south"].offsetMs === 300, "a file saved by hand with Notepad is read");
  fs.writeFileSync(file, "{ broken");
  const over = await put(staff, 700);
  check(over.status === 200 && JSON.parse(fs.readFileSync(file, "utf8"))["court1-north"].offsetMs === 700 && fs.readFileSync(`${file}.broken`, "utf8") === "{ broken",
    "a save over a broken file works, and what was in it is kept beside it");
  await pc.stop();
}

async function tickets() {
  const pc = await computer("tickets").start();
  // (used a few seconds later, below)
  const written = nowS();
  const early = ticket();
  // ---- the good ones
  await table("a good ticket opens the page it names", [
    ["/courts", "/courts"], ["/courts/court1", "/courts/court1"], ["/courts/court1/live", "/courts/court1/live"], ["/courts/court1?back=20&camera=court1-north", "/courts/court1?back=20&camera=court1-north"],
    ["/clips", "/clips"], ["/clips/0123456789abcdef01234567", "/clips/0123456789abcdef01234567"], ["/replay", "/replay"], ["/cameras", "/cameras"],
    // and nothing that is not a page of this site
    ["//evil.example/courts", "/courts"], ["https://evil.example/", "/courts"], ["/\\evil.example", "/courts"], ["/courts/../accounts", "/courts"], ["/courts/court1/..%2f..", "/courts"], ["/\t/evil.example", "/courts"],
    ["/api/clips", "/courts"], ["/accounts", "/courts"], ["/logout", "/courts"], ["/court/", "/courts"], ["/login", "/courts"], ["javascript:alert(1)", "/courts"], ["", "/courts"], [`/courts?${"x".repeat(2000)}`, "/courts"],
  ], async (to, want) => {
    const v = new Visitor();
    const r = await v.get(door(ticket(), to));
    return [to.slice(0, 60) || "(nothing)", r.status === 303 && r.location === want && v.signedIn() ? "" : `${r.status} ${r.location}`];
  });
  await sleep(Math.max(0, (written + 4) * 1000 - Date.now()));
  const staff = new Visitor();
  const r = await staff.get(door(early));
  const c = await staff.claims();
  check(c.id === "court:7" && c.name === "Leyla" && c.role === "staff" && c.court === null, "the session is the ticket's: who, name, role, court", `${c.id} ${c.name} ${c.role}`);
  const at = staff.session().attrs;
  check(at.httponly && at.samesite?.toLowerCase() === "lax" && at.path === "/" && !at.domain && !at.secure, "its cookie is hidden from scripts and stays on this site");
  check(r.headers["cache-control"] === "no-store" && r.headers["referrer-policy"] === "no-referrer" && r.cookies.filter((l) => /session-token=/.test(l)).length === 1 && !r.cookies.some((l) => decodeURIComponent(l).includes(early.slice(0, 40))),
    "the answer is not kept, and nobody is told the ticket", r.cookies.map((l) => l.split(";")[0].slice(0, 60)).join(" "));
  check(c.endAt - written - 12 * 3600 in [0, 1] && Math.abs(c.exp - c.endAt) <= 1, "it ends 12 hours after the ticket was written, not after it was used", `${12 * 3600 - (c.exp - nowS())} s of them are over`);
  for (let i = 0; i < 3; i++) { await sleep(700); await staff.get(["/courts", "/api/replay/state?court=court1", "/clips"][i]); }
  const later = await staff.claims();
  check(later.iat > c.iat && later.endAt === c.endAt && Math.abs(later.exp - c.exp) <= 1, "using the site renews the cookie, never its end");
  await table("every role arrives as itself", [["admin", null], ["staff", null], ["player", null], ["player", "court2"], ["screen", "court1"]], async (role, court) => {
    const t = await (await signedIn({ role, court })).claims();
    return [`${role} ${court ?? ""}`, t.role === role && (t.court ?? null) === court ? "" : JSON.stringify(t)];
  });

  // ---- the end of the 12 hours
  const last = new Visitor({ cookies: await minted({ sub: "court:7", id: "court:7", name: "Leyla", role: "admin", remember: false, court: null, endAt: nowS() + 3 }) });
  const at1 = await last.get("/courts");
  const cam1 = await last.get("/api/replay/court1-north/index.m3u8");
  await sleep(3500);
  const at2 = await last.get("/courts");
  const cam2 = await new Visitor({ cookies: { [PLAIN]: last.session()?.value ?? "x" } }).get("/api/replay/court1-north/index.m3u8");
  check(at1.status === 200 && cam1.status === 200 && at2.status === 307 && cam2.status === 401, "at the end of the 12 hours the pages and the videos close, renewed or not", `${at1.status} ${cam1.status} -> ${at2.status} ${cam2.status}`);
  const noRole = new Visitor({ cookies: await minted({ sub: "x", id: "x", name: "Nobody" }) });
  const session = await noRole.get("/api/auth/session");
  check(session.json?.user?.role === "player" && (await noRole.ask("DELETE", `/api/clips/${"a".repeat(24)}`)).status === 403 && (await noRole.ask("PUT", "/api/replay/offset", { json: {} })).status === 403,
    "a session that does not say its role is a player's, never staff's", session.json?.user?.role);

  // ---- the bad ones
  const good = ticket();
  const [v1, body, sig] = good.split(".");
  const flip = (s, i = 3) => s.slice(0, i) + (s[i] === "A" ? "B" : "A") + s.slice(i + 1);
  const n = nowS();
  const bad = [
    ["no ticket", null], ["empty", ""], ["a word", "hello"], ["another secret", ticket({}, { secret: "x".repeat(40) })], ["signature changed", `${v1}.${body}.${flip(sig)}`], ["signature cut", good.slice(0, -1)],
    ["no signature", `${v1}.${body}.`], ["two parts", `${v1}.${body}`], ["four parts", `${good}.x`], ["another version", good.replace("v1.", "v2.")],
    ["the role changed after signing", `${v1}.${b64(JSON.stringify({ ...JSON.parse(Buffer.from(body, "base64url")), role: "admin" }))}.${sig}`],
    ["for another site", ticket({ aud: "court-web" })], ["for nobody", ticket({ aud: undefined })], ["a list of sites", ticket({ aud: ["replay"] })],
    ["over", ticket({ iat: n - 70, exp: n - 10 })], ["over this second", ticket({ exp: n })], ["two minutes old, good for a year", ticket({ iat: n - 120, exp: n + 31_536_000 })], ["from the future", ticket({ iat: n + 30, exp: n + 90 })],
    ["no time", ticket({ iat: undefined })], ["no end", ticket({ exp: undefined })], ["times as words", ticket({ iat: String(n), exp: String(n + 60) })], ["no number", ticket({ iat: null, exp: null })],
    ["no role", ticket({ role: undefined })], ["a made-up role", ticket({ role: "owner" })], ["ADMIN", ticket({ role: "ADMIN" })], ["__proto__", ticket({ role: "__proto__" })],
    ["a screen without its court", ticket({ role: "screen", court: null })], ["a screen of every court", ticket({ role: "screen", court: "" })], ["a court with a slash", ticket({ role: "screen", court: "court1/../court2" })], ["a court as a list", ticket({ court: ["court1"] })],
    ["nobody", ticket({ sub: "" })], ["a number", ticket({ sub: 7 })], ["no jti", ticket({ jti: undefined })], ["a short jti", ticket({ jti: "abc" })], ["a jti as a list", ticket({ jti: ["abcdefghijkl"] })],
    ["not JSON", ticket({}, { payload: b64("{") })], ["null", ticket({}, { payload: b64("null") })], ["a list", ticket({}, { payload: b64("[]") })], ["too long", ticket({ name: "x".repeat(5000) })],
  ];
  await table("a bad ticket opens nothing", bad, async (name, t) => {
    const v = new Visitor();
    const p = t === null ? "/court-login?to=%2Fclips" : door(t, "/clips");
    const r = await v.get(p);
    if (r.status !== 303 || r.location !== "/court-login/again?to=%2Fclips" || r.cookies.length) return [name, `${r.status} ${r.location} ${r.cookies.length} cookies`];
    const page = await v.get(r.location);
    return [name, page.status === 200 && page.text.includes('href="/court/go/replay?to=%2Fclips"') && !v.signedIn() ? "" : `the page: ${page.status}`];
  });
  for (const lang of ["en", "ru", "az"]) {
    const text = visible((await new Visitor({ cookies: { padel_lang: lang } }).get("/court-login/again?to=https://evil.example")).text);
    check(text.includes(words("again.title", lang)) && text.includes(words("again.button", lang)), `the page says it in ${lang}, with one button`, words("again.button", lang));
  }
  const evil = await new Visitor().get("/court-login/again?to=%2F%2Fevil.example&to=x");
  check(evil.text.includes('href="/court/go/replay?to=%2Fcourts"') && !evil.text.includes("evil.example\""), "it leads nowhere else");

  // ---- once
  const once = ticket();
  const [a, b] = [new Visitor(), new Visitor()];
  await a.get(door(once));
  const second = await b.get(door(once));
  check(a.signedIn() && !b.signedIn() && second.location.startsWith("/court-login/again"), "a used ticket opens nothing");
  const crowd = ticket();
  const all = await Promise.all(Array.from({ length: 12 }, async () => { const v = new Visitor(); await v.get(door(crowd)); return v.signedIn(); }));
  check(all.filter(Boolean).length === 1, "twelve at the same moment: one gets in", all.filter(Boolean).length);
  const peek = ticket();
  const head = await new Visitor().ask("HEAD", door(peek));
  const opened = new Visitor();
  await opened.get(door(peek));
  check(head.status === 405 && opened.signedIn(), "only looking at the address does not use it up");
  await table("only a visit takes a ticket", [["POST"], ["PUT"], ["DELETE"]], async (m) => { const v = new Visitor(); const x = await v.ask(m, door(ticket())); return [m, x.status === 405 && !v.signedIn() ? "" : x.status]; });
  const unused = ticket();
  await sleep(1100);
  await pc.stop();
  await pc.start();
  const fromBefore = await new Visitor().get(door(unused));
  check(fromBefore.location.startsWith("/court-login/again"), "a ticket from before a restart is refused (the used ones are forgotten with it)");
  check((await signedIn()).signedIn(), "a new one is taken");
  // somebody else signs in where a player still is
  const shared = await signedIn({ sub: "9", name: "Aysel", role: "player" });
  await shared.get(door(ticket({ sub: "1", name: "Rauf", role: "admin" })));
  const now = await shared.claims();
  check(now.id === "court:1" && now.role === "admin", "a new ticket takes the place of the session that was there");
  await shared.get(door(ticket({ role: "nobody" })));
  check((await shared.claims()).id === "court:1", "a bad one leaves it alone");

  // ---- signed out: to the court website, once
  await table("a signed-out visitor is sent to the court website with his page", [
    ["/", "/courts"], ["/courts", "/courts"], ["/courts/court1?back=20&camera=a%2Bb+c", "/courts/court1?back=20&camera=a%2Bb+c"], ["/courts/court1/live", "/courts/court1/live"], ["/clips/0123456789abcdef01234567", "/clips/0123456789abcdef01234567"],
    ["/accounts", "/courts"], ["/replay", "/replay"], ["/nothing/here", "/courts"], ["/login", "/courts"], ["/login?callbackUrl=%2Fcourts%2Fcourt1%3Fback%3D5", "/courts/court1?back=5"],
    ["/login?callbackUrl=https%3A%2F%2Fevil.example", "/courts"], ["/login?callbackUrl=%2Fcourt%2F%23%2Flive", "/courts"],
  ], async (p, to) => {
    const wrong = [];
    for (const [host, proto] of [["192.168.1.50:8080", null], ["192.168.1.50:8080", "http"], ["court.example", "https"], ["localhost:8080", null]]) {
      const x = await new Visitor({ host, proto }).get(p);
      const want = `/court/go/replay?to=${encodeURIComponent(to)}`;
      if (x.status !== 307 || x.location !== want) wrong.push(`${host} ${proto}: ${x.status} ${x.location}`);
    }
    return [p, wrong.join(" | ")];
  });
  const posted = await new Visitor().ask("POST", "/courts", { body: "x=1", headers: { "Content-Type": "application/x-www-form-urlencoded" } });
  check(posted.status === 303 && posted.location === "/court/go/replay?to=%2Fcourts", "a form sent after the session ended comes back as a page (303)", posted.status);
  await table("programs get an answer, not a page", [["/api/clips", 401], ["/api/replay/state?court=court1", 401], ["/api/replay/court1-north/index.m3u8", 401], ["/api/video/hls/court1-north/index.m3u8", 401], ["/api/version", 200], ["/api/health", 200], ["/manifest.webmanifest", 200]],
    async (p, want) => { const x = await new Visitor().get(p); return [p, x.status === want ? "" : x.status]; });
  const here = await new Visitor().walk("/court/go/replay?to=%2Fcourts");
  check(here.length === 1 && here[0].status === 404, "without the front in between /court is this site's own 404, not a circle", `${here.length} step, ${here.at(-1).status}`);
  // whichever way the protocol is told, the session that was given is the one that is read
  await table("signed in, the site opens at once", [["192.168.1.50:8080", null], ["192.168.1.50:8080", "http"], ["court.example", "https"], ["127.0.0.1:8080", null], ["localhost", "http"]], async (host, proto) => {
    const v = await signedIn({}, { host, proto });
    const steps = await v.walk("/courts/court1");
    const name = [...v.jar.keys()].filter((k) => k.endsWith("session-token")).join();
    return [`${host} ${proto ?? "(not told)"}`, steps.length === 1 && steps[0].status === 200 && name === (proto === "https" ? SECURE : PLAIN) ? "" : `${steps.map((s) => s.status).join(" ")} ${name}`];
  });
  const known = await signedIn();
  // a page somebody else has under a name of the same site (to a browser everything under sslip.io is one) sends his cookie along
  await table("what changes something comes from this site's own pages", [["another site", "cross-site", 403], ["another name of the same site", "same-site", 403], ["its own page", "same-origin", 201], ["a program, which says nothing", null, 201]],
    async (name, site, want) => {
      const had = pc.clips().length;
      const headers = site ? { "Sec-Fetch-Site": site } : {};
      const x = [await save(known, {}, { headers }), await known.ask("POST", "/api/drawn", { json: { courtSlug: "court1", seconds: 30 }, headers })];
      return [name, x.every((r) => r.status === want) && pc.clips().length - had === (want === 201 ? 1 : 0) ? "" : `${x.map((r) => r.status).join(" ")}, ${pc.clips().length - had} saved`];
    });
  check((await known.get("/courts/court1", { headers: { "Sec-Fetch-Site": "cross-site" } })).status === 200, "a link on another site opens a page as before");
  await table("signed in, the login page leads on", [["/login", "/courts"], ["/login?callbackUrl=%2Fclips", "/clips"], ["/login?callbackUrl=%2Fcourt%2F%23%2Flive", "/court/#/live"], ["/login?callbackUrl=%2F%2Fevil.example", "/courts"]],
    async (p, want) => { const x = await known.get(p); return [p, x.status === 307 && x.location === want ? "" : `${x.status} ${x.location}`]; });
  await pc.stop();
}

async function touchScreen() {
  const pc = await computer("screen").start();
  const staff = await signedIn();
  const screen = await screenOf("court1");
  const mine = (await save(staff)).json.clip;
  // real pieces of another court's recording: the addresses staff's player asks for
  const pieces = async (cam) => {
    const text = (await staff.get(`/api/replay/${cam}/index.m3u8`)).text;
    return { init: /URI="([^"]+)"/.exec(text)?.[1], seg: text.split("\n").find((l) => l.endsWith(".m4s")) };
  };
  const [own, theirs] = [await pieces("court1-north"), await pieces("court2-north")];
  const drawn = async (v, court) => (await v.ask("POST", "/api/drawn", { json: { courtSlug: court, seconds: 30 } })).json?.request?.id;
  const [ownDrawn, theirDrawn] = [await drawn(screen, "court1"), await drawn(staff, "court2")];
  const from = pc.began;
  await table("it may open its court", [
    ["/courts/court1"], ["/courts/court1/live"], ["/courts/court1?back=15"], ["/api/version"], ["/api/replay/state?court=court1"], ["/api/live/cameras?court=court1"], ["/api/overlay/marks?court=court1"],
    ["/api/overlay/available?court=court1"], [`/api/overlay/court1-det-cam1?from=${from}&to=${from + 60_000}`], ["/api/replay/court1-north/index.m3u8"], [`/api/replay/court1-north/${own.init}`], [`/api/replay/court1-north/${own.seg}`],
    ["/api/replay/court1-cam3/index.m3u8"], ["/api/video/hls/court1-north/index.m3u8"], ["/api/video/hls/court1-cam6/index.m3u8"], [`/api/drawn/${ownDrawn}`], ["/hls.worker.js"],
  ], async (p) => { const x = await screen.get(p); return [p, x.status === 200 && x.raw.length ? "" : `${x.status} ${x.location ?? ""}`]; });
  const hi = await screen.ask("POST", "/api/hifps", { json: { courtSlug: "court1", camera: "court1-det-cam1", at: from + 20_000 } });
  check(!!ownDrawn && hi.status === 201, "and ask for a drawn replay and the 120 fps view");
  const page = await screen.get("/courts/court1");
  const text = visible(page.text);
  check(page.text.includes('href="/court/#/live"') && text.includes(words("scr.back")), "one large way back to the game", words("scr.back"));
  check(!/href="\/clips|href="\/courts"|href="\/accounts|#\/admin|#\/games|href="\/logout/.test(page.text) && !text.includes(words("nav.clips")), "no menu");
  for (const lang of ["ru", "az"]) {
    const v = await screenOf("court1", { cookies: { padel_lang: lang } });
    check(visible((await v.get("/courts/court1/live")).text).includes(words("scr.back", lang)), `in its language (${lang})`, words("scr.back", lang));
  }

  // the court website's own port, when the screen stands there: this one is open only while the replay runs
  const OWN = "http://192.168.66.20:8080";
  const back = async (home, p = "/courts/court1") => {
    const v = await signedIn({ sub: "device:court1", name: "Court tablet", role: "screen", court: "court1", home });
    await v.get(p); // (what the ticket said is in the session now, not only in the first answer)
    return /href="([^"]+)" class="screen-back/.exec((await v.get(p)).text)?.[1];
  };
  await table("the way back leads where the screen came from; what is no such address is no address, not a bad ticket", [
    ["nothing said", undefined, "/court"], ["the court website's port", OWN, OWN], ["by its name", "http://court-pc:8080", "http://court-pc:8080"], ["IPv6", "http://[fd00::5]:8080", "http://[fd00::5]:8080"],
    ["its address from anywhere", "https://court.example", "https://court.example"], ["with a port", "https://court.example:443", "https://court.example:443"], ["beside our replay", "https://club.example/court", "https://club.example/court"],
    ["no port", "http://192.168.66.20", "/court"], ["a page there", `${OWN}/x`, "/court"], ["another page", "https://club.example/courts", "/court"], ["a name before it", "http://a@evil.example:80", "/court"], ["the same", "https://a@evil.example", "/court"], ["a script", "javascript:alert(1)", "/court"],
    ["a second line", `${OWN}\n`, "/court"], ["too long", `http://${"a".repeat(120)}:80`, "/court"], ["a number", 8080, "/court"], ["a list", [OWN], "/court"], ["empty", "", "/court"],
  ], async (name, home, want) => { const got = await back(home); return [name, got === `${want}/#/live` ? "" : got]; });
  check((await back(OWN, "/courts/court1/live")) === `${OWN}/#/live`, "on the live page too");
  const person = await signedIn({ home: OWN });
  check((await person.claims()).home === OWN && (await person.get("/courts/court1")).text.includes(`href="${OWN}/#/live"`), "and so does the menu of somebody who came from there");

  await table("every other page leads home", [
    ["/"], ["/courts"], ["/courts/"], ["/courts/court2"], ["/courts/court2/live"], ["/courts/court2?back=5"], ["/courts/court10"], ["/courts/court1/other"], ["/courts/COURT2"], ["/courts/court%32"], ["/courts/%63ourt2"], ["/courts/court1%2f..%2fcourt2"],
    ["/courts/court1/../court2"], ["/courts/court1/%2e%2e/court2"], ["/courts//court2"], ["/replay"], ["/cameras"], ["/clips"], [`/clips/${mine.id}`], ["/accounts"], [`/share/${mine.shareToken}`], ["/login"], ["/nothing"], ["/courts/court2?_rsc=1"],
  ], async (p) => {
    const steps = await screen.walk(p);
    const end = steps.at(-1);
    return [p, end.status === 200 && new URL(end.at, "http://x").pathname === "/courts/court1" && !steps.some((s) => s.status === 200 && s !== end) ? "" : steps.map((s) => `${s.status} ${s.at}`).join(" -> ")];
  });
  await table("and everything else is refused", [
    ["GET", "/api/clips"], ["GET", `/api/clips/${mine.id}/file?camera=court1-north`], ["DELETE", `/api/clips/${mine.id}`], ["GET", `/api/clips/shared/${mine.shareToken}/file?camera=court1-north`],
    ["GET", "/api/accounts"], ["POST", "/api/accounts"], ["PATCH", "/api/accounts/1"], ["DELETE", "/api/accounts/1"], ["PUT", "/api/replay/offset", { court: "court1", camera: "court1-north", offsetMs: 5 }],
    ["GET", "/api/replay/state"], ["GET", "/api/replay/state?court=court2"], ["GET", "/api/replay/state?court=court10"], ["GET", "/api/replay/state?court=court1&court=court2"], ["GET", "/api/replay/state?court=court2&court=court1"], ["POST", "/api/replay/state?court=court1"],
    ["GET", "/api/live/cameras?court=court2"], ["GET", "/api/live/cameras"], ["GET", "/api/overlay/marks?court=court2"], ["GET", "/api/overlay/available?court=court2"], ["GET", `/api/overlay/court2-north?from=1&to=2`], ["GET", `/api/overlay/court10-north?from=1&to=2`],
    ["GET", `/api/overlay/court1%2ddet-cam1?from=1&to=2`], ["GET", "/api/replay/court2-north/index.m3u8"], ["GET", `/api/replay/court2-north/${theirs.init}`], ["GET", `/api/replay/court2-north/${theirs.seg}`],
    ["GET", `/api/replay/court2-north/thumb/2000-01-01_00-00-00-000000/0.jpg`], ["GET", "/api/replay/court10-north/index.m3u8"], ["GET", "/api/replay/court2%2dnorth/index.m3u8"], ["GET", "/api/video/hls/court2-north/index.m3u8"],
    ["GET", "/api/video/hls/court2-north/video1_stream.m3u8?court=court1"], ["GET", "/api/video/hls/court10-north/index.m3u8"], ["GET", "/api/video/hls/court1-north/../court2-north/index.m3u8"], ["GET", "/api/replay/court1/index.m3u8"],
    ["POST", "/api/clips", saveBody({ courtSlug: "court2" })], ["POST", "/api/clips", saveBody({ courtSlug: undefined })], ["POST", "/api/drawn", { courtSlug: "court2", seconds: 30 }], ["POST", "/api/drawn", { seconds: 30 }],
    ["POST", "/api/hifps", { courtSlug: "court2", camera: "court2-det-cam1", at: from }], ["GET", `/api/drawn/${theirDrawn}`], ["GET", `/api/drawn/${theirDrawn}/file?name=x`], ["GET", "/api/drawn/nothing"], ["GET", "/api/drawn/agent/next?court=court1"],
    ["POST", "/api/drawn/agent/x/chunk?cam=court1-det-cam1&start=1&end=2"], ["POST", "/api/drawn/agent/x/status"], ["PUT", "/api/overlay/agent/court1-det-cam1/static"], ["PUT", "/api/overlay/agent/court1-det-cam1/chunk/1"],
    ["PUT", "/api/overlay/agent/marks/court1/x"], ["GET", "/api/overlay/agent/stream"],
    ["POST", "/courts/court1"], ["POST", "/courts/court2"], ["POST", "/login"], ["GET", "/api/nothing"],
  ], async (method, p, json) => {
    const x = await screen.ask(method, p, json ? { json } : {});
    // (the court computers' own addresses ask for their password and look at no session)
    return [`${method} ${p}`, x.status === (/^\/api\/(drawn|overlay)\/agent\//.test(p) ? 401 : 403) ? "" : `${x.status} ${x.text.slice(0, 60)}`];
  });
  check(pc.clips().filter((c) => /^[0-9a-f]{24}$/.test(c)).length === 1 && !fs.existsSync(pc.at("private", "offsets.json")), "and nothing came of it: one clip, no correction");
  // (a request the site can place at 127.0.0.1 only, through no front: still the session decides)
  const sly = await send({ path: "/courts/court2", headers: { Host: "x", Cookie: `${PLAIN}=${screen.session().value}`, "x-middleware-subrequest": "proxy:proxy:proxy:proxy:proxy", "X-Forwarded-Host": "y" } });
  check(sly.status === 307 && sly.location === "/courts/court1", "the framework's own headers open nothing", `${sly.status} ${sly.location}`);
  const strays = [{ role: "screen", endAt: nowS() + 600 }, { role: "screen", court: "", endAt: nowS() + 600 }];
  await table("a screen that does not say its court gets nothing", strays.map((t, i) => [i, t]), async (i, t) => {
    const v = new Visitor({ cookies: await minted({ sub: "s", id: "s", name: "s", ...t }) });
    const got = [await v.get("/courts/court1"), await v.get("/api/replay/state?court=court1"), await v.get("/api/replay/court1-north/index.m3u8"), await v.get("/api/video/hls/court1-north/index.m3u8"), await save(v)];
    return [JSON.stringify(t), got.every((x) => [401, 403].includes(x.status)) ? "" : got.map((x) => x.status).join(" ")];
  });

  // ---- what it saves
  const first = await save(screen, { start: second(0), durationSec: 60, label: "" });
  const s = first.json;
  check(first.status === 201 && s.share?.url === `http://192.168.1.50:8080/share/${s.clip.shareToken}` && s.share.wifiOnly === true, "it saves a minute, and the answer brings the link for the phones", s.share?.url);
  check(JSON.stringify(s.share.qr) === JSON.stringify(qrCode(s.share.url)), "with its QR code");
  const phone = await send({ path: new URL(s.share.url).pathname, headers: { Host: "192.168.1.50:8080" } });
  check(phone.status === 200 && (await send({ path: `/api/clips/shared/${s.clip.shareToken}/file?camera=court1-north` })).status === 200, "a phone opens it without a login");
  await table("not longer than a minute", [[61, 400], [120, 400], [60.5, 400]], async (sec, want) => { const x = await save(screen, { durationSec: sec }); return [`${sec} s`, x.status === want ? "" : x.status]; });
  for (let i = 0; i < 3; i++) await save(screen, { start: second(65) }); // (nothing recorded then)
  let saved = 1;
  for (; saved < 40; saved++) if ((await save(screen, { durationSec: 10 })).status !== 201) break;
  const full = await save(screen);
  check(saved === 30 && full.status === 429 && full.json.error === "too many clips this hour", "30 clips an hour; the three that failed did not count", `${saved}, then ${full.status}`);
  check((await save(await screenOf("court1"))).status === 429, "a second screen of the court does not double them");
  check((await save(staff)).status === 201, "staff are not counted");
  await pc.stop();
  await pc.start();
  check((await save(await screenOf("court1"))).status === 429, "a restart does not give them back");
  check((await save(await screenOf("court2"), { courtSlug: "court2" })).status === 201, "another court's screen has its own");
  await pc.stop();
}

async function signingOut() {
  const pc = await computer("out").start();
  const admin = await signedIn({ sub: "1", name: "Rauf", role: "admin" });
  const page = await admin.get("/courts");
  check(told(page, "club") === true && page.text.includes("/court/#/admin"), "the menu is a court computer's: no Accounts, Admin is the court website's");
  const acc = await admin.get("/accounts");
  check(acc.status === 307 && acc.location === "/court/#/admin", "an old link to /accounts leads there", acc.location);
  check((await (await signedIn()).get("/accounts")).location === "/courts", "staff's to the courts");
  check((await admin.get("/api/accounts")).status !== 200, "and its data does not open", (await admin.get("/api/accounts")).status);
  const cross = await admin.ask("POST", "/logout", { headers: { "Sec-Fetch-Site": "cross-site" } });
  check(cross.status === 403 && admin.signedIn(), "another site cannot sign anybody out");
  const value = admin.session().value;
  const out = await admin.ask("POST", "/logout", { headers: { "Sec-Fetch-Site": "same-origin" } });
  check(out.status === 303 && out.location === "/court/", "Sign out leads to the court website", `${out.status} ${out.location}`);
  check(!admin.signedIn() && (await admin.get("/courts")).status === 307, "and the session is really gone", `${out.cookies.length} Set-Cookie`);
  const secure = await signedIn({}, { host: "court.example", proto: "https" });
  await secure.ask("POST", "/logout", { headers: { "Sec-Fetch-Site": "same-origin" } });
  check(!secure.signedIn(), "on https too");
  check((await new Visitor().ask("POST", "/logout")).location === "/court/" && value.length > 100, "somebody already signed out lands there as well");
  await pc.stop();
}

async function shareLinks() {
  const here = await computer("links").start();
  const staff = await signedIn();
  const clip = (await save(staff)).json.clip;
  const wifi = Object.fromEntries(["en", "ru", "az"].map((l) => [l, words("clip.wifi", l)]));
  // (the browser knows its own address, so there the line comes with the page's code; at 127.0.0.1 the site knows a better one)
  check(told(await staff.get(`/clips/${clip.id}`), "wifiOnly") === true, "no PUBLIC_URL: the clip's page knows that its link needs the club's Wi-Fi");
  for (const lang of ["en", "ru", "az"]) {
    const at = await signedIn({}, { host: "127.0.0.1:8080", cookies: { padel_lang: lang } });
    check(visible((await at.get(`/clips/${clip.id}`)).text).includes(wifi[lang]), `and says it (${lang})`, wifi[lang]);
  }
  const shared = await send({ path: `/share/${clip.shareToken}`, headers: { Host: "192.168.1.50:8080" } });
  check(shared.status === 200 && !shared.text.includes("court:7") && !shared.text.includes(wifi.en), "the shared page tells neither who saved it nor about the Wi-Fi he is on");
  // the screen at the court may show the site as 127.0.0.1: on a phone that would be the phone
  const local = await screenOf("court1", { host: `127.0.0.1:${PORT.site}` });
  const link = new URL((await save(local)).json.share.url);
  const lan = Object.values(os.networkInterfaces()).flat().some((a) => a.family === "IPv4" && !a.internal && /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(a.address));
  check(link.port === String(PORT.site) && (lan ? !/^(127\.|localhost)/.test(link.hostname) : true), "a link made at 127.0.0.1 carries this computer's address in the club", lan ? "a private address" : "this computer has none");
  await here.stop();

  const out = await computer("public", { PUBLIC_URL: "https://court.example/" }).start();
  const v = await screenOf("court1");
  const s = (await save(v)).json;
  check(s.share.url === `https://court.example/share/${s.clip.shareToken}` && s.share.wifiOnly === false, "PUBLIC_URL is the address of every link", s.share.url);
  const st = await signedIn();
  const p = await st.get(`/clips/${s.clip.id}`);
  check(p.text.includes(`https://court.example/share/${s.clip.shareToken}`) && told(p, "wifiOnly") === false && !visible(p.text).includes(wifi.en), "on the clip's page too, without the Wi-Fi line");
  await out.stop();

  // the QR maker (lib/qr.ts): three codes that python segno made the same and OpenCV read (2026-12-23)
  const print = (t) => { const q = qrCode(t); return q ? `${q.size} ${createHash("sha256").update(q.path).digest("hex").slice(0, 16)}` : "none"; };
  await table("the QR codes are the known ones", QR_KNOWN, async (t, want) => [t.slice(0, 50), print(t) === want ? "" : print(t)]);
  check(qrCode("x".repeat(213)) !== null && qrCode("x".repeat(214)) === null, "213 characters fit, 214 give no code instead of a wrong one");
}
const QR_KNOWN = [
  ["http://192.168.1.50:8080/share/AbCdEfGhIjKlMnOp", "41 df3ce67d8736c0bc"],
  ["https://court.example/share/0123456789abcdef", "41 27a5edb0a2019cdc"],
  [`https://court.example/share/${"Zz09_-".repeat(20)}`, "57 60aab1cb0b8af108"],
];

async function smallThings() {
  const pc = computer("small");
  fs.mkdirSync(pc.at("clips", "drawn", "old-request"), { recursive: true });
  fs.writeFileSync(pc.at("clips", "drawn", "old-request", "court1-det-cam1_0.mp4"), "x");
  await pc.start();
  check(await until(() => fs.readdirSync(pc.at("clips", "drawn")).length === 0, 5000), "the drawings of an earlier run go at the start");
  const staff = await signedIn();
  const cams = (await staff.get("/api/live/cameras?court=court1")).json?.cameras.join(" ");
  check(cams === "court1-north court1-south court1-cam3 court1-cam6 court1-det-cam1", "the third to ninth security cameras join by themselves, before the line cameras", cams);
  const page = visible((await staff.get("/courts/court1/live")).text);
  check(page.includes("Camera 3") && page.includes("Camera 6"), "by name");
  check((await staff.get("/api/video/hls/court1-cam6/index.m3u8")).status === 200, "and they play");
  const agent = (token) => send({ path: "/api/drawn/agent/next?court=court1", headers: { Authorization: `Bearer ${token}` } });
  check((await agent("wrong")).status === 401 && [200, 204].includes((await agent(AGENT)).status), "the court computer's own programs come in with their password", (await agent(AGENT)).status);
  const health = (await send({ path: "/api/health" })).json;
  check(health?.ok === true && Object.keys(health).join() === "ok,env,recordings,node" && Object.keys(health.env).join() === "AUTH_SECRET,AUTH_URL,MONGODB_URI,MEDIAMTX_PLAYBACK_URL,MEDIAMTX_HLS_URL,MEDIAMTX_API_URL"
    && health.recordings.cameras["court1-north"] === 1, "/api/health is what it was");
  check(media.refused === 0, "the media server never refused this site");
  await sleep(200);
  check(pc.log().includes("can end by itself on Windows") === canFall(process), "a Node that can end by itself is named in the log, another not", process.version);
  await table("which ones can", [["v24.15.0", true], ["v24.16.0", false], ["v24.24.0", false], ["v26.15.1", false], ["v22.24.0", true], ["v24.15.0", false, "linux"]],
    async (version, want, platform = "win32") => [`${version} ${platform}`, canFall({ version, platform }) === want ? "" : `said ${!want}`]);
  await inPieces(pc, staff);
  await drawingsInTurn(staff);
  await withoutLineCameras(pc, staff);
  await pc.stop();
}

/** A clip's page has a player for every camera, and a browser opens six connections: a player that asks for everything
 *  from here on gets a piece, or six of them would hold every connection there is. */
async function inPieces(pc, staff) {
  const clip = oldClip(pc, 5000);
  const video = randomBytes(2_500_000);
  fs.writeFileSync(pc.at("clips", clip.id, "court1-north.mp4"), video);
  const MB = 1024 * 1024;
  await table("a clip's video comes in pieces of 1 MB to one who does not say how much he wants", [
    ["from the start", "bytes=0-", 206, 0, MB], ["from the middle", "bytes=1000000-", 206, 1_000_000, 1_000_000 + MB], ["near the end", "bytes=2000000-", 206, 2_000_000, 2_500_000],
    ["one who says it gets all of it", "bytes=0-2400000", 206, 0, 2_400_001], ["the last 500", "bytes=-500", 206, 2_499_500, 2_500_000], ["past the end", "bytes=2500000-", 416, 0, 0], ["a download", null, 200, 0, 2_500_000],
  ], async (name, range, status, a, b) => {
    const wrong = [];
    for (const p of [`/api/clips/${clip.id}/file?camera=court1-north`, `/api/clips/shared/${clip.token}/file?camera=court1-north`]) {
      const r = await staff.get(p, { headers: range ? { Range: range } : {} });
      if (r.status !== status || !r.raw.equals(video.subarray(a, b)) || (status === 206 && r.headers["content-range"] !== `bytes ${a}-${b - 1}/2500000`)) wrong.push(`${r.status} ${r.raw.length} ${r.headers["content-range"]}`);
    }
    return [name, wrong.join(" | ")];
  });
  const links = [...(await staff.get(`/share/${clip.token}`)).text.matchAll(/href="([^"]*\/file\?[^"]*)" download/g)].map((m) => m[1].replace(/&amp;/g, "&"));
  const rest = await staff.get(links[0] ?? "/none", { headers: { Range: "bytes=1000000-" } });
  check(links.length === 1 && rest.status === 206 && rest.raw.equals(video.subarray(1_000_000)), "a download that broke off gets all of the rest: a phone takes a piece for the whole file", `${links.length} links, ${rest.status}, ${rest.raw.length} bytes`);
}

/** Whose drawing the court computer makes next: the oldest of whoever has the fewest waiting; one person has six waiting
 *  at most. */
async function drawingsInTurn(staff) {
  const player = await signedIn({ sub: "9", name: "Aysel", role: "player" });
  const now = Date.now();
  const wish = async (v, minutesAgo) => (await v.ask("POST", "/api/drawn", { json: { courtSlug: "court2", seconds: 30, to: now - minutesAgo * 60_000 } })).json?.request?.id;
  const agent = (p, over = {}) => send({ path: `/api/drawn/agent/${p}`, ...over, headers: { Authorization: `Bearer ${AGENT}`, ...over.headers } });
  const next = async () => (await agent("next?court=court2")).json?.request?.id;
  const state = async (id) => { const r = (await player.get(`/api/drawn/${id}`)).json?.request; return `${r?.state} ${r?.message}`; };
  const hers = {};
  for (const m of [1, 2, 3, 4, 5, 6]) hers[m] = await wish(player, m);
  const his = await wish(staff, 10);
  check((await next()) === his && (await next()) === hers[1], "one has asked for six drawings: the next one is somebody else's only one, then her oldest");
  const both = await wish(staff, 2);
  hers[7] = await wish(player, 7);
  const six = await state(hers[2]);
  hers[8] = await wish(player, 8);
  hers[9] = await wish(player, 9);
  check(both === hers[2] && six === "waiting null" && (await state(hers[2])) === "waiting null", "one that two people wait for stays when she gives it up", await state(hers[2]));
  check((await state(hers[3])) === "error superseded" && (await state(hers[4])) === "waiting null", "with more than six waiting her oldest is given up, and its page is told", await state(hers[3]));
  const piece = await agent(`${hers[3]}/chunk?cam=court2-det-cam1&start=1000&end=6000`, { method: "POST", body: "x", headers: { "Content-Length": 1 } });
  const rest = [];
  for (let id; (id = await next()); ) rest.push(id);
  check(piece.status === 410 && rest.join() === [2, 4, 5, 6, 7, 8, 9].map((m) => hers[m]).join(), "nobody draws it any more; the others come in the order they were asked for", `${piece.status}, ${rest.length} more`);
  const told = [(await player.get(`/api/drawn/${hers[9]}`)).text, (await agent(`next?court=court2`)).text, (await player.ask("POST", "/api/drawn", { json: { courtSlug: "court2", seconds: 30, to: now - 9 * 60_000 } })).text];
  check(told[2].includes(hers[9]) && !/"by"|court:9|court:7/.test(told.join()), "and no answer says who asked");
}

/** `"calls": false` in the courts file (the court website writes it): a court without line cameras has no calls, no
 *  drawings, no statistics and no 3D of its games, and a club without any has no Highlights. */
async function withoutLineCameras(pc, staff) {
  const { courts } = JSON.parse(fs.readFileSync(pc.at("courts.json"), "utf8"));
  const NEED = ["rc.stats", "rc.calls", "rc.drawings"];
  const look = async (court, lang = "en") => {
    staff.jar.set("padel_lang", { value: lang });
    const r = await staff.get(`/courts/${court}`);
    const has = [...r.text.matchAll(/<button[^>]*>([\s\S]*?)<\/button>/g)].map((m) => visible(m[1]).trim());
    const menu = r.text.includes('href="/court/#/highlights"') && r.text.includes('href="/court/#/games"') ? "Highlights" : r.text.includes('href="/court/#/games"') ? "none" : "no menu";
    return `${["3D", ...NEED.map((k) => words(k, lang))].filter((w) => has.includes(w)).length} of 4, ${has.includes(words("rc.annotate", lang)) ? "Annotate" : "no Annotate"}, ${menu}`;
  };
  await table("a court without line cameras offers nothing that needs them", [
    // (court2 has no detector camera and no call yet: its Calls wait for the first one, 2026-12-27, and so do its Stats, 2026-12-29)
    ["nothing said", {}, "4 of 4, Annotate, Highlights", "2 of 4, Annotate, Highlights"],
    ["one court of three", { court1: false }, "0 of 4, Annotate, Highlights", "2 of 4, Annotate, Highlights"],
    ["said to have them", { court1: true, court2: false }, "4 of 4, Annotate, Highlights", "0 of 4, Annotate, Highlights"],
    ["none has", { court1: false, court2: false, court10: false }, "0 of 4, Annotate, none", "0 of 4, Annotate, none"],
  ], async (name, calls, one, two) => {
    fs.writeFileSync(pc.at("courts.json"), JSON.stringify({ courts: courts.map((c) => (c.slug in calls ? { ...c, calls: calls[c.slug] } : c)) }));
    await sleep(1300); // (the file is looked at once a second)
    const got = [];
    for (const lang of ["en", "ru", "az"]) got.push(...[await look("court1", lang), await look("court2", lang)].map((x, i) => (x === [one, two][i] ? "" : `${lang} court${i + 1}: ${x}`)));
    return [name, got.filter(Boolean).join(" | ")];
  });
  staff.jar.delete("padel_lang");
}

/** Our own server: a database, no such secret. Here without the database too, as `pnpm dev` on a laptop. */
async function asBefore() {
  const account = { sub: "65f000000000000000000001", id: "65f000000000000000000001", email: "a@b.example", name: "Anna", role: "admin", remember: true };
  for (const [name, env] of [["no database, no secret", { COURT_TICKET_SECRET: undefined }], ["a short secret", { COURT_TICKET_SECRET: "x".repeat(31) }], ["a database beside the secret", { MONGODB_URI: "mongodb://127.0.0.1:1/none?serverSelectionTimeoutMS=300" }]]) {
    const pc = computer(`before-${name.replace(/\W+/g, "-")}`, env);
    const old = oldClip(pc, 400 * DAY);
    const bare = "e".repeat(24);
    fs.mkdirSync(pc.at("clips", bare));
    const longAgo = new Date(Date.now() - 3 * HOUR);
    fs.utimesSync(pc.at("clips", bare), longAgo, longAgo);
    fs.mkdirSync(pc.at("clips", "drawn", "old-request"), { recursive: true });
    fs.writeFileSync(pc.at("private", "offsets.json"), '{ "court1-north": { "offsetMs": 300 } }');
    await pc.start();
    await sleep(300);
    const db = !!env.MONGODB_URI;
    const v = new Visitor({ cookies: await minted(account) });
    const out = new Visitor();
    await table(name, [
      ["no way in by ticket", async () => { const x = await out.get(door(ticket())); return x.status === 404 && !out.signedIn() ? "" : x.status; }],
      ["nor its page", async () => { const x = await out.get("/court-login/again"); return x.status === 404 ? "" : x.status; }],
      ["the login page is there", async () => { const x = await out.get("/login"); return x.status === 200 && /name="email"/.test(x.text) && /name="password"/.test(x.text) ? "" : x.status; }],
      ["by name and password only", async () => { const x = await out.get("/api/auth/providers"); return Object.keys(x.json ?? {}).join() === "credentials" ? "" : x.text.slice(0, 200); }],
      ["that address takes no endless question", async () => {
        const ask = (headers, body) => send({ method: "POST", path: "/api/auth/callback/credentials", headers: { "Content-Type": "application/x-www-form-urlencoded", ...headers }, body }).then((x) => x.status, (e) => e.code ?? e.message);
        const [long, open, short] = [await ask({ "Content-Length": 100_001 }, Buffer.alloc(100_001, "v")), await ask({ "Transfer-Encoding": "chunked" }, Buffer.alloc(50_000, "v")), await ask({ "Content-Length": 21 }, "email=a&password=bcde")];
        return long === 413 && open === 413 && short !== 413 && short < 500 ? "" : `${long} ${open} ${short}`;
      }],
      ["no other address keeps more than 100 kB of a question in memory", async () => {
        const ask = async (size) => (await v.ask("POST", "/api/drawn", { json: { courtSlug: "court1", seconds: 1, more: "x".repeat(size) } })).json?.error;
        const [small, big] = [await ask(1000), await ask(150_000)];          // (what is cut off is no JSON any more, so the court it names is not known)
        return small === "seconds: 5 to 600" && big === "unknown court" ? "" : `${small} / ${big}`;
      }],
      ["a signed-out visitor goes to it, and from there to the moment in the address", async () => { const x = await out.get("/courts/court1?at=5"); return x.status === 307 && x.location === "/login?callbackUrl=%2Fcourts%2Fcourt1%3Fat%3D5" ? "" : `${x.status} ${x.location}`; }],
      ["a session of the site as it was keeps working", async () => {
        const x = await v.get("/courts");
        const c = await v.claims();
        return x.status === 200 && c.role === "admin" && c.email === "a@b.example" && c.remember === true && c.endAt === undefined && Math.abs(c.exp - nowS() - 30 * 86_400) < 5 ? "" : `${x.status} ${JSON.stringify(c)}`;
      }],
      ["the menu has its Accounts", async () => (told(await v.get("/courts"), "club") === false ? "" : "no")],
      ["the accounts page opens", async () => { const x = await v.get("/accounts"); return x.status === 200 ? "" : `${x.status} ${x.location}`; }],
      ["the clips are the database's", async () => { const x = await v.get("/clips"); return x.status === 200 && !x.text.includes(old.id) && visible(x.text).includes(db ? words("clips.dbDown").split("{")[0].trim() : words("clips.noDb")) ? "" : visible(x.text).slice(0, 300); }],
      ["a save without one fails as it did", async () => { const x = await save(v); return x.status === 503 ? "" : x.status; }],
      ["corrections come from the database only", async () => { const x = await v.get("/api/replay/state?court=court1"); return x.json?.cameras["court1-north"].offsetMs === 0 ? "" : JSON.stringify(x.json).slice(0, 200); }],
      ["a post of somebody else's page is refused, its own is not", async () => {
        const [a, b] = [await save(v, {}, { headers: { "Sec-Fetch-Site": "same-site" } }), await save(v, {}, { headers: { "Sec-Fetch-Site": "same-origin" } })];
        return a.status === 403 && b.status === 503 ? "" : `${a.status} ${b.status}`;
      }],
      ["a video asked for from here on comes whole", async () => {
        const id = (await v.ask("POST", "/api/drawn", { json: { courtSlug: "court1", seconds: 30 } })).json?.request?.id;
        const video = randomBytes(1_500_000);
        await send({ method: "POST", path: `/api/drawn/agent/${id}/chunk?cam=court1-det-cam1&start=1000&end=6000`, headers: { Authorization: `Bearer ${AGENT}`, "Content-Length": video.length }, body: video });
        const x = await v.get(`/api/drawn/${id}/file?name=court1-det-cam1_1000.mp4`, { headers: { Range: "bytes=0-" } });
        return x.status === 206 && x.raw.equals(video) ? "" : `${x.status} ${x.raw.length}`;
      }],
      ["a session that says screen is no screen here", async () => {
        const s = new Visitor({ cookies: await minted({ sub: "s", id: "s", name: "s", role: "player", remember: false }) });
        return (await s.get("/courts/court2")).status === 200 ? "" : "refused";
      }],
      ["Sign out leads to the login page", async () => { const x = await v.ask("POST", "/logout"); return x.status === 303 && x.location === "/login" && !v.signedIn() ? "" : `${x.status} ${x.location}`; }],
      ["no file is tidied up", async () => (pc.clips().includes(old.id) && pc.clips().includes(bare) && fs.existsSync(pc.at("clips", "drawn", "old-request")) ? "" : pc.clips().join())],
    ], async (what, ask) => [what, await ask()]);
    await pc.stop();
  }
}

/** The court's port as the club sees it: the front, this site behind it and a stand-in for the court website, which signs
 *  the visitor in as the real one does (padel_analytics court_web/replay_ticket.py). */
async function throughTheFront() {
  if (!fs.existsSync(FRONT)) return void console.log("SKIP the front is not in this copy of the repository");
  const pc = await computer("front").start();
  const seen = [];
  let who = { sub: "7", name: "Leyla", role: "staff", court: null };
  const court = http.createServer((req, res) => {
    seen.push({ method: req.method, url: req.url, from: req.socket.remoteAddress, padel: req.headers["x-padel"] ?? null, cookie: req.headers.cookie ?? "" });
    const u = new URL(req.url, "http://court");
    if (u.pathname === "/go/replay") {
      const to = u.searchParams.get("to") ?? "/courts";
      res.writeHead(303, { Location: who ? `/court-login?t=${ticket(who)}&to=${encodeURIComponent(to)}` : `/court/?next=${encodeURIComponent(`/go/replay?to=${to}`)}` }).end();
    } else if (u.pathname === "/api/logout" && req.method === "POST" && req.headers["x-padel"] === "1") {
      who = null;
      res.writeHead(200, { "Content-Type": "application/json", "Set-Cookie": "padel_session=; Path=/; Max-Age=0" }).end('{"ok":true}');
    } else res.writeHead(200, { "Content-Type": "text/html", "Set-Cookie": "padel_session=secret; Path=/" }).end("the court website");
  });
  court.listen(PORT.court, "127.0.0.1");
  const settings = pc.at("private", "front.json");
  fs.writeFileSync(settings, JSON.stringify({ lan: { host: "127.0.0.1", port: PORT.front }, link: { host: "127.0.0.1", port: PORT.link }, site: PORT.site, court: PORT.court, peer: "127.0.0.3", key: "k" }));
  const front = program([FRONT, settings], { env: CLEAN, stdio: "ignore" });
  try {
    if (!check(await until(async () => (await send({ port: PORT.front, path: "/api/version" })).status === 200, 10_000), "the front, this site and a court website behind one port")) return;
    for (const [name, port, host, proto] of [["the club's network", PORT.front, `192.168.1.50:${PORT.front}`, null], ["our server's link", PORT.link, "court.example", "https"]]) {
      const v = new Visitor({ port, host, proto });
      const steps = await v.walk("/courts/court1?back=20");
      check(steps.length === 4 && steps[3].status === 200 && steps[3].at === "/courts/court1?back=20", `${name}: from a link to the page, signed in on the way, in four steps`, steps.map((s) => `${s.status} ${s.at.split("?")[0]}`).join(" -> "));
      check((await v.walk("/courts/court1")).length === 1, `${name}: the second time at once`);
      const video = await v.get("/api/replay/court1-north/index.m3u8");
      check(video.status === 200 && (await v.get("/api/video/hls/court1-north/index.m3u8")).status === 200, `${name}: the videos too`);
      const url = (await save(v)).json?.clip?.shareToken;
      check((await new Visitor({ port, host, proto }).get(`/share/${url}`)).status === 200, `${name}: a share link opens without a login`);
      // which door it was is the front's word alone: a visitor who says it himself is not heard, at either of them
      const [plain, says] = [await v.get("/courts/court1"), await v.get("/courts/court1", { headers: { "X-Padel-Entrance": port === PORT.link ? "club" : "outside" } })].map(pictures);
      check(port === PORT.link ? [plain, says].every((x) => x.videos === 2 && x.outside) : [plain, says].every((x) => x.videos > 2 && x.outside === null),
        port === PORT.link ? `${name}: outside the club, two cameras at a time, whatever the visitor says of himself` : `${name}: every camera, whatever the visitor says of himself`, `${plain.videos} and ${says.videos}`);
      check((await v.get("/api/health")).status === 404 && (await v.get("/api/court-gate")).status === 404, `${name}: the pages for programs are closed`);
    }
    const v = new Visitor({ port: PORT.front, host: "192.168.1.50" });
    await v.walk("/courts");
    seen.length = 0;
    await v.ask("POST", "/court/api/logout", { headers: { "X-Padel": "1" } });
    const out = await v.ask("POST", "/logout");
    check(seen[0]?.url === "/api/logout" && seen[0].padel === "1" && seen[0].from === "127.0.0.3" && !/authjs/.test(seen[0].cookie) && out.location === "/court/" && !v.signedIn(), "signing out reaches both websites, and neither sees the other's session");
    const after = await v.walk("/courts");
    check(after.at(-1).at.startsWith("/court/?next="), "after it a page of the replay asks for the login", after.map((s) => s.at.split("?")[0]).join(" -> "));
    who = { sub: "device:t1", name: "Tablet", role: "screen", court: "court1" };
    const s = new Visitor({ port: PORT.front, host: "192.168.1.50:8080" });
    const home = await s.walk("/courts/court2");
    check(home.at(-1).status === 200 && home.at(-1).at === "/courts/court1", "the court's tablet asking for another court lands on its own", home.map((x) => x.at.split("?")[0]).join(" -> "));
    check((await save(s)).json?.share?.url.startsWith("http://192.168.1.50:8080/share/"), "its QR code carries the address the tablet knows the court by");
  } finally {
    front.kill();
    running.delete(front);
    court.closeAllConnections();
    court.close();
    await pc.stop();
  }
}

/** The court website writes down whose logins are over (court_web/replay_ticket.py end()): an account deleted, or with
 *  another password or role, a tablet removed. Here within 5 seconds, everywhere. */
async function endedLogins() {
  const pc = await computer("ended").start();
  const file = pc.at("private", "ended.json");
  // as the court website writes it: whole, beside it, then into its place
  const write = (what) => { fs.writeFileSync(`${file}.new`, typeof what === "string" ? what : JSON.stringify(what)); fs.renameSync(`${file}.new`, file); };
  const staff = await signedIn();
  const clip = (await save(staff)).json.clip.id;
  const others = { admin: await signedIn({ sub: "1", name: "Rauf", role: "admin" }), player: await signedIn({ sub: "77", name: "Aysel", role: "player" }) };
  const hers = (await save(others.player)).json.clip.id; // (a player opens her own clips only)
  const list = (await staff.get("/api/replay/court1-north/index.m3u8")).text;
  const piece = list.split("\n").find((l) => l.endsWith(".m4s"));
  const places = (clip) => [
    ["a page", "/courts"], ["the replay", "/courts/court1"], ["the live page", "/courts/court1/live"], ["a clip's page", `/clips/${clip}`], ["what is recorded", "/api/replay/state?court=court1"],
    ["the recording", "/api/replay/court1-north/index.m3u8"], ["a piece of it", `/api/replay/court1-north/${piece}`], ["the live picture", "/api/video/hls/court1-north/index.m3u8"], ["a clip's video", `/api/clips/${clip}/file?camera=court1-north`],
  ];
  // (a copy of the visitor each time: a page that finds the session over takes the cookie away, and a player that only asks for video keeps it)
  const inside = async (v) => { const got = []; for (const [name, p] of places(v === others.player ? hers : clip)) { const x = new Visitor(); x.jar = new Map(v.jar); const r = await x.get(p); got.push([name, r.status === 307 && r.location === "/courts/court1" ? 200 : r.status]); } return got; }; // (a player's live page is the replay)
  const all = (got) => got.every(([, s]) => s === 200);
  const none = (got) => got.every(([, s]) => s === 307 || s === 401);
  const say = (got) => got.map(([, s]) => s).join(" ");
  const tablet = await signedIn({ sub: "device:t1", name: "Tablet", role: "screen", court: "court1" });
  const first = [await inside(staff), await inside(others.admin), await inside(others.player)];
  check(first.every(all) && (await tablet.get("/courts/court1")).status === 200, "no such file yet: everybody who signed in is in, and his videos play", first.map(say)[0]);

  const early = ticket({ iat: nowS(), exp: nowS() + 60 }); // on its way while the account is deleted
  const at = nowS();
  write({ 7: at, "device:t1": at + 0.4 });
  const t0 = Date.now();
  const out = await until(async () => none(await inside(staff)), 8000, 200);
  const took = (Date.now() - t0) / 1000;
  check(out && took < 5, "his account is deleted: within 5 seconds every page, every answer and every video is closed to him", `${took.toFixed(1)} s, ${say(await inside(staff))}`);
  const t = [await tablet.get("/courts/court1"), await tablet.get("/api/replay/court1-north/index.m3u8"), await tablet.get("/api/video/hls/court1-north/index.m3u8"), await save(tablet)];
  check(t[0].status === 307 && t.slice(1).every((r) => r.status === 401), "a tablet that was removed too, and it saves nothing any more", t.map((r) => r.status).join(" "));
  check(all(await inside(others.admin)) && all(await inside(others.player)), "nobody else is signed out: not sub 1, not sub 77");
  const page = await staff.get("/courts/court1?back=5");
  check(page.status === 307 && page.location === "/court/go/replay?to=%2Fcourts%2Fcourt1%3Fback%3D5" && !staff.signedIn(), "his next page leads to the court website, and the browser forgets the session", page.location);
  const late = new Visitor();
  const refused = await late.get(door(early));
  check(!late.signedIn() && refused.location.startsWith("/court-login/again"), "a ticket written before that moment opens nothing", refused.location);
  await sleep(Math.max(0, (at + 1) * 1000 - Date.now()));
  const back = await signedIn({ role: "player" });
  check(all(await inside(back)) && (await back.claims()).role === "player", "a login made after it is a good one", say(await inside(back)));
  await pc.stop();
  await pc.start();
  check(none(await inside(new Visitor({ cookies: await minted({ sub: "court:7", id: "court:7", name: "Leyla", role: "staff", remember: false, court: null, endAt: at - 10 + 12 * 3600 }) }))) && all(await inside(back)), "after a restart too");

  // (a session that began before the moment in the file; made by hand, because the browser of the first one gave it up)
  const old = new Visitor({ cookies: await minted({ sub: "court:7", id: "court:7", name: "Leyla", role: "staff", remember: false, court: null, endAt: at - 10 + 12 * 3600 }) });
  const takes = async (what) => { if (typeof what === "function") what(); else write(what); await sleep(2300); return inside(old); };
  await table("a file that cannot be used ends nobody", [
    ["gone", () => fs.rmSync(file)], ["cut off in the middle", `{ "7": ${at}`], ["empty", ""], ["a list", [7, at]], ["a word", "null"], ["the time as a word", { 7: String(at) }], ["a moment that is still to come", { 7: at + 3600 }],
    ["an older one", { 7: at - 11 }], ["somebody else", { 70: at, "court:7": at, "": at }], ["a folder of that name", () => { fs.rmSync(file, { force: true }); fs.mkdirSync(file); }],
  ], async (name, what) => { const got = await takes(what); return [name, all(got) ? "" : say(got)]; });
  fs.rmdirSync(file);
  check(none(await takes({ 7: at })), "and a good one counts again after all of these");
  fs.rmSync(file);
  await pc.stop();

  // without club mode the file means nothing, whatever it says: not for a session of our own server, and not for one from
  // before the switch was turned off
  const before = computer("ended-off", { COURT_TICKET_SECRET: undefined });
  fs.writeFileSync(before.at("private", "ended.json"), JSON.stringify({ 7: nowS() + 5, "65f000000000000000000001": nowS() + 5 }));
  await before.start();
  const user = new Visitor({ cookies: await minted({ sub: "65f000000000000000000001", id: "65f000000000000000000001", email: "a@b.example", name: "Anna", role: "admin", remember: true }) });
  const still = [];
  for (const who of [user, old]) for (const p of ["/courts/court1", "/api/replay/court1-north/index.m3u8", "/api/video/hls/court1-north/index.m3u8"]) still.push((await who.get(p)).status);
  check(still.every((s) => s === 200), "without club mode the file is nothing", still.join(" "));
  await before.stop();

  // the file is not read at every request (asked of the program itself, with a count on the disk)
  const daily = computer("ended-count");
  fs.writeFileSync(daily.at("private", "ended.json"), JSON.stringify({ 7: at }));
  Object.assign(process.env, { COURT_TICKET_SECRET: SECRET, MONGODB_URI: "", COURT_ENDED_FILE: daily.at("private", "ended.json") });
  const [looks, reads] = [mock.method(fs, "statSync"), mock.method(fs, "readFileSync")];
  syncBuiltinESMExports();
  const { loginEnded } = await lib("ended");
  const mine = (m) => m.mock.calls.filter((c) => String(c.arguments[0]).endsWith("ended.json")).length;
  let right = true;
  for (let i = 0; i < 1000; i++) right = right && loginEnded("7", at) && !loginEnded("7", at + 1) && !loginEnded("8", at);
  const [looked, read] = [mine(looks), mine(reads)];
  await sleep(2100);
  loginEnded("7", at);
  check(right && looked === 1 && read === 1 && mine(looks) === 2 && mine(reads) === 1, "three thousand questions look at the file once and read it once; two seconds later one more look, nothing read", `${mine(looks)} looks, ${mine(reads)} read`);
  mock.restoreAll();
  syncBuiltinESMExports();
}

// ------------------------------------------------------------------------------------------------- 12
/** What the front writes on a request of our server's link (padel_analytics court_web/front.mjs). */
const FROM_OUTSIDE = { "X-Padel-Entrance": "outside" };
/** The pictures a page has as the server sends it: how many players, the names that lead to another camera, the
 *  chooser's count, the cameras whose data it fetches at once, and whether its scripts are told "outside". */
const pictures = (r) => ({
  videos: (r.text.match(/<video/g) ?? []).length,
  names: [...r.text.matchAll(/class="cam-name[^>]*aria-label="([^":]+):/g)].map((m) => m[1]).join(" + "),
  count: /class="cam-open"[^>]*aria-label="[^"]*?(\d+ of \d+)"/.exec(r.text)?.[1] ?? null,
  loads: [...new Set([...r.text.matchAll(/\/api\/replay\/([\w-]+)\/(?:init|seg|index)/g)].map((m) => m[1]))].sort().join(" "),
  outside: told(r, "outside"),
});

async function outsideTheClub() {
  // ---- the rules, asked of the programs themselves
  const { afterTap, camsCookie, chosenCameras } = await lib("chosen-cameras");
  const cam = (path, group = "var") => ({ path, label: path, fps: 25, group });
  const COURT = ["n-north", "n-south", "n-cam3", "n-cam4"].map((c) => cam(c)).concat([cam("n-det-1", "detector"), cam("n-det-2", "detector")]);
  await table("which cameras: the address, then what he chose last, then the two ends", [
    ["nothing asked", COURT, [], "n-north n-south"], ["two asked", COURT, ["n-cam3,n-det-1"], "n-cam3 n-det-1"], ["one", COURT, ["n-cam4"], "n-cam4"], ["three: two", COURT, ["n-cam3,n-cam4,n-south"], "n-cam3 n-cam4"],
    ["twice the same", COURT, ["n-cam3,n-cam3"], "n-cam3"], ["a camera that is not there", COURT, ["n-cam9,n-cam3"], "n-cam3"], ["another court's", COURT, ["m-north"], "n-north n-south"], ["nonsense", COURT, ["../x,,%00"], "n-north n-south"],
    ["said twice in the address", COURT, [["n-cam3", "n-cam4,n-south"]], "n-cam3 n-cam4"], ["chosen last time", COURT, [null, "n-det-2,n-cam3"], "n-det-2 n-cam3"], ["the address before it", COURT, ["n-south", "n-det-2"], "n-south"],
    ["chosen, gone since", COURT, [null, "n-cam9"], "n-north n-south"], ["one of the two is gone", COURT, [null, "n-cam9,n-cam4"], "n-cam4"], ["a link to one camera", COURT, [null, null, "n-cam4"], "n-cam4 n-north"],
    ["a link to one of the two", COURT, [null, "n-cam3,n-cam4", "n-cam4"], "n-cam3 n-cam4"], ["one end only", COURT.slice(1), [], "n-south"], ["no ends: the first security cameras", COURT.slice(2), [], "n-cam3 n-cam4"],
    ["line cameras only", COURT.slice(4), [], "n-det-1 n-det-2"], ["no camera", [], ["n-north"], ""],
  ], async (name, cameras, asked, want) => { const got = chosenCameras(cameras, ...asked).map((c) => c.path).join(" "); return [name, got === want ? "" : got || "(none)"]; });
  await table("what a tap in the list does", [
    ["another one: the first place, nobody chose it here", [["n", "s"], "3", []], "3 s"], ["and then the second", [["3", "s"], "4", ["3"]], "3 4"], ["and then the one chosen longest ago", [["3", "4"], "5", ["3", "4"]], "5 4"],
    ["one that is shown goes", [["3", "4"], "4", ["3", "4"]], "3"], ["the last one stays", [["3"], "3", ["3"]], "3"], ["room for a second", [["3"], "4", ["3"]], "3 4"],
    ["from a name: in its place", [["3", "4"], "5", ["4", "3"], "4"], "3 5"], ["from a name, alone", [["3"], "5", [], "3"], "5"], ["from a name, one that is shown: nothing", [["3", "4"], "3", [], "4"], "3 4"],
  ], async (name, args, want) => { const got = afterTap(...args).join(" "); return [name, got === want ? "" : got || "(none)"]; });
  // (a camera's name has its court in it, so one cookie for all courts would only forget; "padel_..." the front keeps from this site)
  check(camsCookie("court1") === "var_cams_court1" && camsCookie("court2") === "var_cams_court2", "each court's choice has a cookie of its own, by a name that comes through the front");
  const { StandStill } = await lib("stand-still");
  // [waiting, seconds, for a jump?] after one another -> when the line came and went
  const stands = (...story) => { const s = new StandStill(); let t = 0; const said = []; for (const [k, [waiting, sec, jump]] of story.entries()) for (let i = 0; i < sec * 4; i++) { t += 250; if (s.look(waiting, t, jump ? k : null)) said.push(`${s.slow ? "+" : "-"}${Math.round(t / 1000)}`); } return said.join(" "); };
  const again = (n, ...story) => Array.from({ length: n }, () => story).flat();
  await table("when the pictures stand still for want of data", [
    ["5 seconds: nothing is said", [[true, 5.5], [false, 20]], ""], ["6 seconds: it is", [[true, 9]], "+6"], ["and it goes when they move again", [[true, 9], [false, 20]], "+6 -17"],
    ["three seconds of every four", again(8, [true, 3], [false, 1]), "+9"], ["every other second", again(30, [true, 1], [false, 1]), "+13"], ["a second of ten: not", again(9, [true, 1], [false, 9]), ""],
    ["a jump now and then: not", again(10, [true, 2, "a jump"], [false, 6]), ""], ["one that takes for ever", [[true, 9, "a jump"]], "+6"],
  ], async (name, story, want) => { const got = stands(...story); return [name, got === want ? "" : got || "(nothing)"]; });
  const asleep = new StandStill();
  asleep.look(true, 0);
  check(!asleep.look(true, 60_000) && !asleep.slow, "a tab that slept for a minute is not a picture that stood still for one");

  // ---- the pages
  const pc = await computer("outside").start();
  const v = await signedIn();
  await sixthThere(v);
  const ask = (p, headers = FROM_OUTSIDE, who = v) => who.get(p, { headers });
  const [inside, live] = [await v.get("/courts/court1"), await v.get("/courts/court1/live")].map(pictures);
  check(inside.videos >= 4 && live.videos === 5 && !inside.names && !live.names && inside.count === null && inside.outside === null, "in the club: every camera, no choice, and the pages are not told of one", `${inside.videos} and ${live.videos} pictures`);
  const n = inside.videos;
  const [out, outLive] = [await ask("/courts/court1"), await ask("/courts/court1/live")].map(pictures);
  // (one camera of the court has no recording: the replay does not offer it, the live page does)
  check(out.videos === 2 && out.names === "North end + South end" && out.count === `2 of ${n - 1}` && out.outside === true && out.loads === "court1-north court1-south", "outside, the replay has two players: the court's ends; and nothing of another camera is fetched", JSON.stringify(out));
  check(outLive.videos === 2 && outLive.names === "North end + South end" && outLive.count === "2 of 5", "the live page too", JSON.stringify(outLive));
  await table("the address says which, two at most", [
    ["?cams=court1-cam3,court1-det-cam1", "Camera 3 + cam1", 2], ["?cams=court1-cam3", "Camera 3", 1], ["?cams=court1-cam3,court1-south,court1-north", "Camera 3 + South end", 2], ["?cams=court2-north,x", "North end + South end", 2],
    ["?cams=", "North end + South end", 2], ["?cams=court1-cam3&cams=court1-south", "Camera 3 + South end", 2], ["?cams=court1-cam3%2Ccourt1-south", "Camera 3 + South end", 2],
  ], async (q, names, videos) => { const got = [pictures(await ask(`/courts/court1${q}`)), pictures(await ask(`/courts/court1/live${q}`))]; return [q, got.every((g) => g.names === names && g.videos === videos) ? "" : got.map((g) => `${g.names} (${g.videos})`).join(" | ")]; });
  check(pictures(await ask("/courts/court1?camera=court1-cam3")).names === "Camera 3 + North end", "a link to one camera's replay has it, and one beside it");
  const keeps = new Visitor({ cookies: { ...Object.fromEntries([...v.jar].map(([k, c]) => [k, c.value])), var_cams_court1: "court1-cam3%2Ccourt1-south", var_cams_court2: "court1-cam3" } });
  check(pictures(await ask("/courts/court1", FROM_OUTSIDE, keeps)).names === "Camera 3 + South end" && pictures(await ask("/courts/court1/live", FROM_OUTSIDE, keeps)).names === "Camera 3 + South end" && pictures(await ask("/courts/court2", FROM_OUTSIDE, keeps)).loads === "court2-north",
    "what he chose last is what he gets, on both pages, for that court only");
  check(pictures(await keeps.get("/courts/court1")).videos === n, "and in the club it means nothing");
  const lone = [await ask("/courts/court2"), await ask("/courts/court2/live")].map(pictures);
  check(lone.every((x) => x.videos === 1 && x.outside && !x.names && x.count === null), "a court with one camera: that one, and nothing to choose", JSON.stringify(lone));
  const poll = async (q, headers) => (await v.get(`/api/live/cameras?court=court1${q}`, { headers })).json;
  const [p1, p2, p3] = [await poll("", FROM_OUTSIDE), await poll("&cams=court1-cam6,court1-det-cam1", FROM_OUTSIDE), await poll("&cams=court1-cam6", {})];
  check(p1.cameras.join() === "court1-north,court1-south" && p1.all.length === 5 && p1.all.every((c) => c.path && c.label) && p2.cameras.join() === "court1-cam6,court1-det-cam1" && p3.cameras.length === 5 && !("all" in p3),
    "what the live page asks every six seconds: his two, and all there are to choose from; in the club as before");

  // ---- a saved clip: whole, whoever saved it; two of its angles at a time outside
  fs.mkdirSync(pc.at("recordings", "court1-cam6"));
  fs.writeFileSync(pc.at("recordings", "court1-cam6", `${nameAt(pc.began)}.mp4`), recording(pc.began, 60));
  const made = (await save(v, {}, { headers: FROM_OUTSIDE })).json.clip;
  check(made.cameras.length === 5, "a clip saved outside holds every camera", made.cameras.map((c) => c.path).join(" "));
  const mine = [`/clips/${made.id}`, `/share/${made.shareToken}`];
  const [clipIn, shareIn, clipOut, shareOut] = [await v.get(mine[0]), await new Visitor().get(mine[1]), await ask(mine[0]), await new Visitor().get(mine[1], { headers: FROM_OUTSIDE })];
  const files = (r) => [...new Set([...r.text.matchAll(/<video[^>]*src="[^"]*camera=([\w-]+)/g)].map((m) => m[1]))].join(" ");
  check([clipIn, shareIn].every((r) => pictures(r).videos === 5 && !r.text.includes("clip-angles") && told(r, "outside") === null), "in the club its page and its link have all five");
  check([clipOut, shareOut].every((r) => files(r) === "court1-north court1-south" && pictures(r).videos === 2 && visible(r.text).includes(words("out.why")) && (r.text.match(/class="seg" aria-pressed="(?:true|false)"/g) ?? []).length === 5),
    "outside two of them are on the page, and the five to choose from", files(clipOut));
  check((clipOut.text.match(/download=""/g) ?? []).length === 5, "each angle can be downloaded");
  const ofCameras = (n) => `/clips/${oldClip(pc, 1000, { cameras: made.cameras.slice(0, n).map((c) => ({ ...c, file: `${c.path}.mp4` })) }).id}`;
  const [two, one] = [ofCameras(2), ofCameras(1)];
  const [pairIn, pairOut, aloneOut] = [await v.get(two), await ask(two), await ask(one)];
  check(pictures(pairIn).videos === 2 && !pairIn.text.includes("clip-angles") && pictures(pairOut).videos === 2 && pairOut.text.includes("clip-angles") && pictures(aloneOut).videos === 1 && !aloneOut.text.includes("clip-angles"),
    "a clip of two cameras: outside one of them can be left out; of one: nothing to choose", [pairIn, pairOut, aloneOut].map((r) => `${r.status} ${pictures(r).videos}`).join(", "));
  for (const lang of ["ru", "az"]) {
    const x = new Visitor({ cookies: { ...Object.fromEntries([...v.jar].map(([k, c]) => [k, c.value])), padel_lang: lang } });
    const [a, b] = [await ask("/courts/court1", FROM_OUTSIDE, x), await ask(mine[0], FROM_OUTSIDE, x)];
    check(a.text.includes(words("out.why", lang)) && visible(b.text).includes(words("out.why", lang)), `why, said in ${lang}`, words("out.why", lang));
  }

  // ---- the list's pictures (THUMBS=0 here: there are none, and nothing else changes)
  await table("a camera's picture at a moment", [
    ["none made on this computer", v, "court1-north/thumb/at/now.jpg", 404], ["at a moment", v, `court1-north/thumb/at/${pc.began + 5000}.jpg`, 404], ["nobody signed in", new Visitor(), "court1-north/thumb/at/now.jpg", 401],
    ["the tablet of another court", await screenOf("court2"), "court1-north/thumb/at/now.jpg", 403], ["no moment", v, "court1-north/thumb/at/x.jpg", 404], ["no camera", v, "court9-north/thumb/at/now.jpg", 404],
  ], async (name, who, p, want) => { const r = await who.get(`/api/replay/${p}`); return [name, r.status === want ? "" : r.status]; });
  await pc.stop();

  // ---- without club mode the header is a visitor's own and means nothing
  await media.stop();
  await media.start();
  const before = await computer("outside-off", { COURT_TICKET_SECRET: undefined }).start();
  const user = new Visitor({ cookies: await minted({ sub: "65f000000000000000000001", id: "65f000000000000000000001", email: "a@b.example", name: "Anna", role: "admin", remember: true }) });
  await table("without club mode nobody is outside", [["/courts/court1?cams=court1-cam3"], ["/courts/court1/live?cams=court1-cam3"], ["/api/live/cameras?court=court1&cams=court1-cam3"], ["/api/replay/court1-north/thumb/at/now.jpg"]], async (p) => {
    const [a, b] = [await user.get(p), await user.get(p, { headers: FROM_OUTSIDE })];
    // (what a page is drawn from, without its seams: how Next cuts it, and whether the title comes with the head or after it, is another thing every time)
    const data = (r) => [...r.text.matchAll(/self\.__next_f\.push\(\[1,"((?:[^"\\]|\\.)*)"\]\)/g)].map((m) => m[1]).join("") || r.text;
    const same = (r) => JSON.stringify([r.status, pictures(r), r.json ? r.json : null, data(r).length]);
    const asBefore = /thumb/.test(p) ? b.status === 404 : b.json ? b.json.cameras.length === 5 && !("all" in b.json) : pictures(b).videos >= 4 && pictures(b).outside === null && !/cam-open|cam-name/.test(b.text);
    return [p, same(a) === same(b) && asBefore ? "" : `${same(a)} ${same(b)}`];
  });
  await before.stop();
}

/** Windows puts the computer's clock right by itself, at any moment: what was read "later than now" must not count as
 *  fresh until the clock is there again. An hour back was an hour without new replay. */
async function clockPutBack() {
  const pc = computer("clock");
  Object.assign(process.env, pc.env);
  const [{ replayIndex }, { getCourts }] = [await lib("recordings"), await lib("courts")];
  const look = async () => {
    const [index, courts] = [await replayIndex("court1-north"), await getCourts()];
    return { segments: index.state().segments, name: courts[0].name, cameras: courts[0].cameras.map((c) => c.path.slice(7)).join(" ") };
  };
  const first = await look();
  check(first.segments > 0 && first.name === "Court 1" && first.cameras === "north south cam3 cam6 det-cam1", "a court is looked at", JSON.stringify(first));
  const real = Date.now;
  mock.method(Date, "now", () => real() - HOUR);
  fs.writeFileSync(pc.at("recordings", "court1-north", `${nameAt(pc.began + 60_000)}.mp4`), recording(pc.began + 60_000, 30));
  const file = JSON.parse(fs.readFileSync(pc.at("courts.json"), "utf8"));
  file.courts[0].name = "Centre court";
  fs.writeFileSync(pc.at("courts.json"), JSON.stringify(file));
  media.publishing.push("court1-cam4");
  // (every answer is kept for a second or two, and one is given again while the next is fetched)
  let second = first;
  for (let i = 0; i < 16 && !(second.segments > first.segments && second.cameras.includes("cam4") && second.name !== first.name); i++) { await sleep(500); second = await look(); }
  mock.restoreAll();
  check(second.segments > first.segments, "the clock goes back an hour: the next recording is in the replay within seconds", `${first.segments} -> ${second.segments} pieces`);
  check(second.cameras === "north south cam3 cam4 cam6 det-cam1", "a camera that starts then is there", second.cameras);
  check(second.name === "Centre court", "and a changed courts file is read", second.name);
}

/** The Chrome of this computer, by itself and without a window; null (and SKIP) without playwright-core. */
async function aChrome(...args) {
  const chrome = await plainChrome(...args);
  if (!chrome) return null;
  const context = chrome.newContext.bind(chrome);
  // A phone begins with the players' keys (part 25): these checks are about everything else, so somebody has asked for "More tools" there. (An
  // observer, no timer: some of them stop the clock. The court's own screen has those keys and no other page behind them)
  chrome.newContext = async (options) => {
    const made = await context(options);
    await made.addInitScript(() => {
      const more = () => document.querySelector('[data-deck="easy"] .ez-more')?.click();
      new MutationObserver(more).observe(document, { childList: true, subtree: true, attributes: true, characterData: true });
    });
    return made;
  };
  return chrome;
}

async function plainChrome(...args) {
  let chromium;
  try {
    ({ chromium } = createRequire(pathToFileURL(`${process.cwd()}/`).href)("playwright-core"));
  } catch {
    console.log("SKIP no playwright-core in this folder (README)");
    return null;
  }
  return chromium.launch({ channel: "chrome", headless: true, args: ["--mute-audio", ...args] });
}

/** What the replay page says by itself, once it runs in a browser (the recordings here have no picture in them). */
async function inAChrome() {
  const chrome = await aChrome();
  if (!chrome) return;
  const pc = await computer("chrome").start();
  // the line camera has drawings, the security cameras have none
  await send({ method: "PUT", path: "/api/overlay/agent/court1-det-cam1/static", headers: { Authorization: `Bearer ${AGENT}`, "Content-Type": "application/json" },
    body: JSON.stringify({ camera: "court1-det-cam1", kind: "detector", size: [640, 360], lines: [[[20, 300], [620, 320]]], polygons: [] }) });
  const open = async (to, { headers = {}, who = {}, score } = {}) => {
    const page = await (await chrome.newContext({ locale: "en-GB", extraHTTPHeaders: headers })).newPage();
    // (the court website's score, which is behind the front)
    if (score) await page.route("**/court/api/**", (r) => (r.request().url().endsWith("/score") ? r.fulfill({ json: score }) : r.abort()));
    await page.goto(`http://127.0.0.1:${PORT.site}${door(ticket(who), to)}`);
    return page;
  };
  const seen = (what, ms = 10_000) => what.first().waitFor({ timeout: ms }).then(() => true, () => false);
  try {
    const away = await open("/courts/court1", { headers: FROM_OUTSIDE });
    await away.getByRole("button", { name: words("rc.drawings"), exact: true }).click();
    const show = away.getByRole("button", { name: words("rc.note.showDet") });
    const said = await seen(show);
    check(said && (await seen(away.getByText(words("rc.note.focusDet")))), "outside, Drawings on and neither of his two cameras has any: the page says which have");
    if (said) await show.click();
    check(said && (await seen(away.locator(".cam-name", { hasText: "cam1" }))) && (await away.locator(".cam-name").count()) === 2, "and its button brings one of them", (await away.locator(".cam-name").allInnerTexts()).join(" + "));
    // the same with one picture in full screen: whichever of the two it is, the button shows the camera it brings
    const shown = [];
    for (const which of [0, 1]) {
      const full = await open("/courts/court1", { headers: FROM_OUTSIDE });
      await full.locator(".tile .tile-full:visible").nth(which).click();
      const one = await seen(full.locator(".tile:visible"), 5000) && (await full.locator(".tile:visible").count());
      await full.getByRole("button", { name: words("rc.drawings"), exact: true }).first().click();
      const there = full.getByRole("button", { name: words("rc.note.showDet") });
      if (await seen(there)) await there.click();
      await seen(full.locator(".cam-name:visible", { hasText: "cam1" }), 4000);
      shown.push(`${one} -> ${(await full.locator(".cam-name:visible").allInnerTexts()).filter((n) => n.includes("cam1")).length} of ${await full.locator(".tile:visible").count()}`);
      await full.context().close();
    }
    check(shown.every((s) => s === "1 -> 1 of 2"), "with one picture in full screen too, whichever of the two it is", shown.join(" | "));
    // the court's screen has two ways back to the game: its bar, and the running game's score
    const OWN = "http://192.168.66.20:8080";
    const score = { phase: "recording", var_court: "court1", score: { games: [2, 1], points: ["15", "0"], sets: [], points_played: 9 } };
    const ways = async (home) => {
      const screen = await open("/courts/court1", { who: { sub: "device:x", name: "Court tablet", role: "screen", court: "court1", ...home }, score });
      if (!(await seen(screen.locator(".cs-chip")))) return "no score";
      await screen.locator(".cs-chip").click();
      return `${await screen.locator(".cs-game").getAttribute("href")} ${await screen.locator(".screen-back").getAttribute("href")}`;
    };
    const [came, front] = [await ways({ home: OWN }), await ways({})];
    check(came === `${OWN}/#/live ${OWN}/#/live` && front === "/court/#/live /court/#/live", "the court's screen: the score's way to the game leads where its bar does", `${came} | ${front}`);
    const nothing = (at) => words("rc.nothingAt").replace("{clock}", new Date(at).toTimeString().slice(0, 8));
    const before = pc.began - 40 * 60_000;
    const none = await open(`/courts/court1?at=${before}`);
    check(await seen(none.getByText(nothing(before))), "a moment nobody recorded: the page says so", nothing(before));
    const there = await open(`/courts/court1?at=${pc.began + 20_000}`);
    check((await seen(there.getByRole("button", { name: words("rc.drawings"), exact: true }))) && !(await seen(there.getByText(nothing(pc.began + 20_000)), 2000)), "and of one that was recorded it does not");
  } finally {
    await chrome.close();
    await pc.stop();
  }
}

/** The saved clips on the screen. What a tap changed must be SEEN, every time: without patches/next@16.2.10.patch the
 *  page's own refresh (router.refresh()) often never came to an end, so a deleted clip stayed and another language did
 *  not show until somebody loaded the page again (HANDOVER "The page that never came"). */
async function clipsInAChrome() {
  const chrome = await aChrome();
  if (!chrome) return;
  const pc = await computer("chrome-clips").start();
  for (let i = 0; i < 40; i++) oldClip(pc, i * 60_000 + 5000, { label: `Clip ${i}` });
  const page = await (await chrome.newContext({ locale: "en-GB", viewport: { width: 1194, height: 834 } })).newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message.slice(0, 200)));
  // (a tap before the page's code is there does nothing: a person taps again, this check waits)
  const ready = () => page.waitForFunction(() => Object.keys(document.querySelector(".lang-btn") ?? {}).some((k) => k.startsWith("__reactProps")));
  const go = (to) => page.goto(`http://127.0.0.1:${PORT.site}${to}`).then(ready);
  const becomes = (ask, arg, ms = 4000) => page.waitForFunction(ask, arg, { timeout: ms }).then(() => true, () => false);
  /** Every language twice, one after the other, each on the page the one before left: how many did not show. */
  const languages = async (heading) => {
    const stuck = [];
    for (const lang of ["ru", "az", "en", "ru", "az", "en"]) {
      await page.locator(".lang-btn:visible", { hasText: lang.toUpperCase() }).click();
      const shown = await becomes(([want, title]) => document.documentElement.lang === want && (!title || document.querySelector("h1")?.textContent === title), [lang, heading && words(heading, lang)]);
      if (shown) continue;
      stuck.push(lang);
      await page.reload().then(ready);
    }
    return stuck;
  };
  try {
    await go(door(ticket(), "/clips"));
    let stuck = await languages("clips.title");
    check(stuck.length === 0, "the saved clips: another language shows at once, six times one after the other", stuck.length ? `not: ${stuck.join(" ")}` : "");
    const first = () => page.locator("main ul > li a").first().getAttribute("href");
    const cards = () => page.locator("main ul > li").count();
    let stayed = 0;
    for (let i = 0; i < 5; i++) {
      const [gone, before] = [await first(), await cards()];
      await page.locator(".clip-bin").first().click();
      await page.locator("dialog[open] .btn-danger").click();
      const went = await becomes(([href, n]) => !document.querySelector(`main a[href="${href}"]`) && document.querySelectorAll("main ul > li").length === n - 1 && !document.querySelector("dialog[open]"), [gone, before]);
      if (!went) stayed++;
      if (!went) await go("/clips");
    }
    check(stayed === 0, "and a deleted one goes from the screen, five times one after the other", stayed ? `${stayed} of 5 stayed` : "");
    const its = await first();
    await go(its);
    stuck = await languages();
    check(stuck.length === 0, "a clip's own page: another language shows there too", stuck.length ? `not: ${stuck.join(" ")}` : "");
    await go(its);
    await page.locator(".btn-danger:visible").first().click();
    await page.locator("dialog[open] .btn-danger").click();
    const back = await becomes((href) => location.pathname === "/clips" && document.querySelectorAll("main ul > li").length === 34 && !document.querySelector(`main a[href="${href}"]`), its);
    check(back, "deleted there, the list comes without it", back ? "" : `${new URL(page.url()).pathname}, ${await cards()} clips`);
    check(errors.length === 0, "and nothing broke on these pages", errors.join(" | "));
  } finally {
    await chrome.close();
    await pc.stop();
  }
}

// ---- pictures that Chrome really plays (part 16): H.264, 25 a second, a keyframe every two seconds; 128x72 and one grey, or
//      64x64 and each with its own number on it (NUMBERED, part 20)
const hex2 = (s) => Buffer.from(s, "hex");
const FILM = (() => {
  const u16 = (n) => Buffer.from([n >> 8, n & 255]);
  const u32 = (...n) => { const b = Buffer.alloc(4 * n.length); n.forEach((v, i) => b.writeUInt32BE(v >>> 0, i * 4)); return b; };
  const u64 = (n) => { const b = Buffer.alloc(8); b.writeBigUInt64BE(BigInt(n)); return b; };
  const box = (type, ...of) => { const body = Buffer.concat(of); return Buffer.concat([u32(8 + body.length), Buffer.from(type, "latin1"), body]); };
  const hex = (s) => Buffer.from(s, "hex");
  const SCALE = 90_000, GOP = 50;
  const KEY = hex("65888404bc98a000202f272727272727275d75d75d75d75d75d75d75d75d75d75d75d75d75d75d75d780");
  const GREY = { w: 128, h: 72, sps: hex("6742c00ada082fe5c044000003000400000300c83c489a80"), pps: hex("68ce0f2c80"),
    picture: (_, k) => (k ? Buffer.from([0x41, 0x9a | ((k >> 3) & 1), (k & 7) << 5, 0x16, 0xf0, 0x53]) : KEY) };
  const matrix = u32(0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000);
  /** What stands in front of the pictures; `began`: as a recording has it, when it began (ms). */
  const head = (began, { w, h, sps, pps } = GREY) => Buffer.concat([
    box("ftyp", Buffer.from("isom"), u32(512), Buffer.from("isomiso5avc1")),
    box("moov",
      box("mvhd", u32(0, 0, 0, 1000, 0, 0x10000, 0x01000000, 0, 0), matrix, Buffer.alloc(24), u32(2)),
      box("trak",
        box("tkhd", u32(3, 0, 0, 1, 0, 0, 0, 0, 0, 0), matrix, u32(w << 16, h << 16)),
        box("mdia",
          box("mdhd", u32(0, 0, 0, SCALE, 0, 0x55c40000)),
          box("hdlr", u32(0, 0), Buffer.from("vide"), Buffer.alloc(13)),
          box("minf",
            box("vmhd", u32(1, 0, 0)),
            box("dinf", box("dref", u32(0, 1), box("url ", u32(1)))),
            box("stbl",
              box("stsd", u32(0, 1), box("avc1", u32(0, 1), Buffer.alloc(16), u16(w), u16(h), u32(0x480000, 0x480000, 0), u16(1), Buffer.alloc(32), u16(24), u16(0xffff),
                box("avcC", Buffer.from([1, sps[1], sps[2], sps[3], 0xff, 0xe1]), u16(sps.length), sps, Buffer.from([1]), u16(pps.length), pps))),
              box("stts", u32(0, 0)), box("stsc", u32(0, 0)), box("stsz", u32(0, 0, 0)), box("stco", u32(0, 0)))))),
      box("mvex", box("trex", u32(0, 1, 1, 0, 0, 0))),
      ...(began ? [box("udta", box("mtxi", u32(0), createHash("md5").update("film").digest(), u64(0), u64(0), u64(BigInt(Math.round(began)) * 1_000_000n)))] : [])),
  ]);
  /** The n-th two seconds, from `from` (s) on. `stands`: how much longer (s) the picture in the middle stands. */
  const gop = (n, from, stands = 0, kind = GREY) => {
    const pictures = Array.from({ length: GOP }, (_, k) => {
      const nal = kind.picture(n * GOP + k, k);
      return Buffer.concat([u32(nal.length), nal]);
    });
    const ticks = (k) => SCALE / 25 + (k === GOP / 2 ? Math.round(stands * SCALE) : 0) + (kind.uneven?.[k] ?? 0);
    const moof = (dataAt) => box("moof", box("mfhd", u32(0, n + 1)), box("traf", box("tfhd", u32(0x020000, 1)), box("tfdt", u32(0x01000000), u64(Math.round(from * SCALE))),
      box("trun", u32(0x701, GOP, dataAt), ...pictures.map((p, k) => u32(ticks(k), p.length, k ? 0x01010000 : 0x02000000)))));
    return Buffer.concat([moof(moof(0).length + 8), box("mdat", ...pictures)]);
  };
  /** A recording of `n` times two seconds. `long`: in which of them a picture stands for a second more. */
  const recording = (began, n, long = -1, kind = GREY) => Buffer.concat([head(began, kind), ...Array.from({ length: n }, (_, k) => gop(k, 2 * k + (long >= 0 && k > long ? 1 : 0), k === long ? 1 : 0, kind))]);
  return { head, gop, recording };
})();
/** Pictures that say which one they are: sixteen squares, black or white, their number in them. Every square is written as it
 *  is, so no decoder has to guess. One in fifty stands 12 ms longer and the next one shorter, as the club's cameras send them. */
const NUMBERED = (() => {
  const bits = () => {
    let all = "";
    const me = {
      u: (n, v) => { if (n) all += v.toString(2).padStart(n, "0"); return me; },
      ue: (v) => { const s = (v + 1).toString(2); all += "0".repeat(s.length - 1) + s; return me; },
      end: (last) => { all += last; while (all.length % 8) all += "0"; return Buffer.from(all.match(/.{8}/g)?.map((b) => parseInt(b, 2)) ?? []); },
    };
    return me;
  };
  // (its last part says that no picture comes out of order: else Chrome's decoder holds the last sixteen of a segment back)
  const sps = Buffer.concat([hex2("6742c01e"), bits().ue(0).ue(4).ue(2).ue(1).u(1, 0).ue(3).ue(3).u(4, 0b1101).u(8, 0).u(2, 0b11).ue(0).ue(0).ue(10).ue(10).ue(0).ue(1).end("1")]);
  const pps = Buffer.concat([hex2("68"), bits().ue(0).ue(0).u(2, 0).ue(0).ue(0).ue(0).u(3, 0).ue(0).ue(0).ue(0).u(3, 0b100).end("1")]);
  const SQUARE = [16, 235].map((y) => Buffer.concat([Buffer.alloc(256, y), Buffer.alloc(128, 128)]));
  const picture = (n, k) => {
    const out = [hex2(k ? "41" : "65")];
    for (let i = 0; i < 16; i++) {
      const b = bits();
      if (!i) { b.ue(0).ue(k ? 5 : 7).ue(0).u(8, k); if (k) b.u(3, 0); else b.ue(0).u(2, 0); b.ue(0).ue(1); }
      out.push((k ? b.ue(0).ue(30) : b.ue(25)).end(""), SQUARE[(n >> i) & 1]);
    }
    return Buffer.concat([...out, hex2("80")]);
  };
  return { w: 64, h: 64, sps, pps, picture, uneven: { 12: 1080, 13: -1080 } };
})();
/** The numbers on the pictures in sight, in the page's order. */
const numbersOn = (page) => page.evaluate(() => [...document.querySelectorAll("video")].filter((v) => v.offsetParent && v.videoWidth).map((v) => {
  const c = Object.assign(document.createElement("canvas"), { width: 64, height: 64 }), g = c.getContext("2d", { willReadFrequently: true });
  g.drawImage(v, 0, 0, 64, 64);
  const d = g.getImageData(0, 0, 64, 64).data;
  return Array.from({ length: 16 }, (_, i) => (d[4 * (64 * (16 * (i >> 2) + 8) + 16 * (i % 4) + 8)] > 128 ? 1 << i : 0)).reduce((a, b) => a + b);
}));

/** MediaMTX's live stream of one camera, as it was on 2026-12-24 when a camera came back: seven segments in every
 *  playlist, the ones from before the return are gaps. */
class LiveCamera {
  since = null; // when it began to send (ms), null while it is away
  silent = 0; // so many answers that stop in the middle and say nothing more
  asked = [];
  async start() {
    this.server = http.createServer(async (req, res) => {
      const name = new URL(req.url, "http://live").pathname.split("/").at(-1);
      // the newest whole one; there is no stream before the first one is whole
      const n = this.since === null ? -1 : Math.floor((Date.now() - this.since) / 2000) - 1;
      if (n < 0) return void res.writeHead(404).end();
      const text = (s) => res.writeHead(200, { "Content-Type": "application/vnd.apple.mpegurl" }).end(s);
      if (name === "index.m3u8") return void text('#EXTM3U\n#EXT-X-VERSION:9\n#EXT-X-INDEPENDENT-SEGMENTS\n\n#EXT-X-STREAM-INF:BANDWIDTH=20000,CODECS="avc1.42c00a",RESOLUTION=128x72,FRAME-RATE=25.000\nvideo1_stream.m3u8\n');
      if (name === "video1_stream.m3u8") {
        const seven = Array.from({ length: 7 }, (_, i) => n - 6 + i);
        return void text(`#EXTM3U\n#EXT-X-VERSION:9\n#EXT-X-TARGETDURATION:2\n#EXT-X-MEDIA-SEQUENCE:${n + 1}\n#EXT-X-MAP:URI="${this.since}_video1_init.mp4"\n`
          + seven.map((k) => (k < 0 ? "#EXT-X-GAP\n#EXTINF:2.00000,\ngap.mp4\n" : `#EXTINF:2.00000,\n${this.since}_video1_seg${k}.mp4\n`)).join(""));
      }
      this.asked.push(name);
      const seg = /_seg(\d+)\.mp4$/.exec(name);
      if (!seg && !name.endsWith("_init.mp4")) return void res.writeHead(404).end();
      const body = seg ? FILM.gop(Number(seg[1]), 2 * Number(seg[1])) : FILM.head();
      if (!seg) await sleep(150); // (the header is still on its way when the gap in front is given up)
      res.writeHead(200, { "Content-Type": "video/mp4", "Content-Length": body.length });
      if (seg && this.silent > 0) return void (this.silent--, res.write(body.subarray(0, 100)));
      res.end(body);
    });
    await new Promise((up, down) => this.server.once("listening", up).once("error", down).listen(PORT.link, "127.0.0.1"));
    return this;
  }
  stop() { this.server.closeAllConnections(); this.server.close(); }
}

/** The pictures themselves, in a browser: an open live page gets its picture back, the replay shows the picture of the
 *  moment that was asked for, and a browser that cannot show the cameras' format is told so -- and no other one is. */
async function picturesInAChrome() {
  const chrome = await aChrome();
  if (!chrome) return;
  const live = await new LiveCamera().start();
  const pc = computer("chrome-pictures", { MEDIAMTX_HLS_URL: `http://127.0.0.1:${PORT.link}` });
  const file = fs.readdirSync(pc.at("recordings", "court10-north"))[0];
  // 25 to 26 s after the beginning one picture stands for a second, as in every club's recordings now and then
  fs.writeFileSync(pc.at("recordings", "court10-north", file), FILM.recording(pc.began, 30, 12));
  await pc.start();
  /** A new visitor's page. `blind`: his browser has no decoder for the cameras' format. */
  const open = async (to, blind = false) => {
    const page = await (await chrome.newContext({ locale: "en-GB", viewport: { width: 1194, height: 834 } })).newPage();
    if (blind) await page.addInitScript(() => { MediaSource.prototype.addSourceBuffer = () => { throw new DOMException("The type provided is unsupported.", "NotSupportedError"); }; });
    await page.goto(`http://127.0.0.1:${PORT.site}${door(ticket(), to)}`);
    return page;
  };
  /** Seconds until its first video moves, or null. */
  const plays = async (page, ms) => {
    const t0 = Date.now();
    const at = () => page.evaluate(() => { const v = document.querySelector("video"); return v && v.readyState >= 3 && !v.paused ? v.currentTime : null; });
    const moved = await until(async () => { const a = await at(); await sleep(200); const b = await at(); return a !== null && b !== null && b > a; }, ms, 100);
    return moved ? ((Date.now() - t0) / 1000).toFixed(1) : null;
  };
  const told = (page, ms = 300) => page.getByText(words("lg.cannotShow")).first().waitFor({ timeout: ms }).then(() => true, () => false);
  try {
    let page = await open("/courts/court10/live");
    await sleep(1500);
    live.since = Date.now() - 2100; // the first whole segment is there, six gaps in front of it
    let s = await plays(page, 20_000);
    check(s !== null && Number(s) < 7, "live, opened while the camera was away: the picture comes with the camera", s === null ? "never (20 s)" : `after ${s} s`);
    // the line falls silent in the middle of a segment: nothing breaks off, nothing comes any more
    live.silent = 1;
    if (!(await until(() => live.silent === 0, 10_000))) check(false, "a segment was asked for");
    await sleep(4000);
    s = await plays(page, 25_000);
    check(s !== null && Number(s) < 14, "live, the line fell silent: the camera is started again by itself", s === null ? "never (29 s)" : `after ${(4 + Number(s)).toFixed(1)} s`);
    check(!(await told(page)), "and this browser is not blamed for it");
    await page.context().close();

    page = await open(`/courts/court10?at=${pc.began + 32_000}&paused=1&debug`);
    const look = () => page.evaluate(() => { const p = Object.values(window.__replay ?? {})[0]; const v = p?.video; return v && !v.seeking && v.readyState >= 2 && p.frameTime !== null ? { at: v.currentTime, picture: p.frameTime } : null; });
    await until(look);
    const wrong = [];
    let from = null, steps = 0;
    for (let i = 0; i < 14; i++) {
      await page.keyboard.press("Shift+ArrowLeft");
      await sleep(450);
      const at = await look();
      if (at && at.at !== from) steps++;
      from = at?.at;
      // (a picture belongs to the moments from its own time on: a later one is never the right one)
      if (!at || at.picture > at.at + 0.01) wrong.push(at ? `${(at.picture - at.at).toFixed(2)} s late` : "no picture");
    }
    check(steps === 14 && wrong.length === 0, "replay, past a picture that stood for a second: every second back shows the picture of its moment", wrong.length ? `${wrong.length} of 14 wrong: ${wrong.join(", ")}` : `${steps} of 14`);
    check(!(await told(page)), "and nobody is told that his browser cannot");
    await page.context().close();

    page = await open("/courts/court10/live", true);
    check((await told(page, 10_000)) && (await page.getByText(words("lg.noSignal"), { exact: true }).count()) === 0, "a browser without the cameras' format is told so on the live page, not that they have no signal");
    await page.context().close();
    page = await open(`/courts/court10?at=${pc.began + 32_000}&paused=1`, true);
    check(await told(page, 10_000), "and on the replay page");
    await page.context().close();

    // a saved clip: one that it can show, one of which only the sound plays, one that is no video it knows, one that is gone
    const sound = Buffer.concat([Buffer.from("RIFF"), Buffer.from([0x24, 0x7d, 0, 0]), Buffer.from("WAVEfmt "), Buffer.from([16, 0, 0, 0, 1, 0, 1, 0, 0x40, 0x1f, 0, 0, 0x80, 0x3e, 0, 0, 2, 0, 16, 0]), Buffer.from("data"), Buffer.from([0, 0x7d, 0, 0]), Buffer.alloc(32_000)]);
    const said = [];
    for (const what of [FILM.recording(null, 3), sound, videoOf("court1-north"), null]) {
      const { id } = oldClip(pc, 60_000);
      const f = pc.at("clips", id, "court1-north.mp4");
      if (what) fs.writeFileSync(f, what); else fs.rmSync(f);
      page = await open(`/clips/${id}`);
      await page.waitForFunction(() => { const v = document.querySelector("video"); return v && (v.error || v.readyState >= 2); }, null, { timeout: 8000 }).catch(() => {});
      said.push(await told(page, 1500));
      await page.context().close();
    }
    check(said.join() === "false,true,true,false", "a saved clip says it when only its sound plays or its format is refused, not when it plays or its file is gone", said.join(" "));
  } finally {
    await chrome.close();
    await pc.stop();
    live.stop();
  }
}

/** A clip around a cut of the network. One film ended at the hole, and none began in one: of 30 s around a short cut 0.35 s
 *  were saved, or nothing, with the moment on the screen, and nobody was told (lib/clip-film.ts, lib/clip-clock.ts). */
async function aroundACut() {
  const away = { "court1-north": [[0, 40], [52, 100]], "court1-south": [[0, 48], [70, 100]] };
  media.publishing = Object.keys(away);
  const pc = await computer("cut", {}, away).start();
  const staff = await signedIn();
  const film = (clip, camera) => filmOf(fs.readFileSync(pc.at("clips", clip.id, `${camera}.mp4`)));
  /** A clip in a line: where it begins, how long it is, each film's length and where in the clip its pictures are, what is said. */
  const inWords = (c) => [`${(Date.parse(c.start) - recorded) / 1000} +${c.durationSec}`,
    ...c.cameras.map((cam) => `${cam.path.slice(7)} ${film(c, cam.path).sec}${cam.has ? ` at ${cam.has.map((h) => h.join("-")).join(" ")}` : ""}`),
    c.missing ? `of ${c.missing.of}${c.missing.short ? " short" : ""}${c.missing.moment ? " moment" : ""}${(c.missing.cameras ?? []).map((m) => ` ${m.label} ${m.sec}`).join("")}` : "nothing lacks"].join(" | ");
  let first = null;
  await table("around a cut a clip has what was recorded, as long as it plays, and names what it lacks", [
    ["the moment is after it", 37, 30, 57, "37 +26 | north 18 at 0-3 11-26 | south 11 at 0-11 | of 30 short North end 18 South end 11"],
    ["the clip begins in it", 48, 30, 60, "52 +26 | north 26 | south 8 at 18-26 | of 30 short South end 8"],
    ["the moment is in it", 42, 16, 50, "42 +12 | north 6 at 6-12 | south 6 at 0-6 | of 16 short moment North end 6 South end 6"],
    ["one camera is away all the time", 53, 16, 61, "53 +16 | north 16 | of 16 South end 0"],
    ["there is none", 5, 30, 25, "5 +30 | north 30 | south 30 | nothing lacks"],
  ], async (name, from, sec, at, want) => {
    const x = (await save(staff, { start: second(from), durationSec: sec, at: second(at), label: name })).json;
    first ??= x.clip;
    const got = x.clip ? inWords(x.clip) : x.error;
    return [name, got === want ? "" : got];
  });
  check(film(first, "court1-north").seconds === "37 38 39 0 1 2 3 4 5 6 7 8 9 10 11 12 13 14", "the pictures before it and after it, none left out, none twice", film(first, "court1-north").seconds);

  // what people read of it: on its own page, behind its link, in the list
  const fill = (key, lang, values) => Object.entries(values).reduce((text, [k, v]) => text.replace(`{${k}}`, v), words(key, lang));
  const said = (lang, key, n, m, cameras) => [fill(key, lang, { n, m }), ...cameras.map(([label, sec]) => fill("clip.camShort", lang, { camera: camLabel(lang, label), n: sec, m }))].join(" ");
  const [clip, whole] = ["the moment is in it", "there is none"].map((label) => pc.clips().map((id) => JSON.parse(fs.readFileSync(pc.at("clips", id, "clip.json"), "utf8"))).find((c) => c.label === label));
  const gone = oldClip(pc, 1000, { courtSlug: "court7", label: "Another court's" });
  for (const lang of ["en", "ru", "az"]) {
    staff.jar.set("padel_lang", { value: lang });
    const pages = [await staff.get(`/clips/${clip.id}`), await new Visitor({ cookies: { padel_lang: lang } }).get(`/share/${clip.shareToken}`), await staff.get("/clips"), await staff.get(`/clips/${whole.id}`), await staff.get(`/clips/${gone.id}`)];
    const [own, link, list, plain, old] = pages.map((r) => visible(r.text));
    const want = said(lang, "clip.noMoment", 12, 16, [["North end", 6], ["South end", 6]]);
    check([own, link].every((t) => t.includes(want)) && pages.map((r) => /lucide-triangle-alert/.test(r.text)).join() === "true,true,false,false,false", `its page and its link say it (${lang}), and a whole one's says nothing`, want);
    check([own, link, list, plain].every((t) => t.includes("Court 1") && !t.includes("court1")) && old.includes("court7"), `they call the court by its name (${lang}); of one that is gone only the short name is left`);
  }
  await pc.stop();

  const chrome = await aChrome();
  if (!chrome) return;
  const real = await computer("cut-seen", {}, away, true).start();
  const open = async (who, lang) => {
    const page = await (await chrome.newContext({ locale: "en-GB", viewport: { width: 1194, height: 834 } })).newPage();
    await page.context().addCookies([{ name: "padel_lang", value: lang, url: `http://127.0.0.1:${PORT.site}` }]);
    await page.goto(`http://127.0.0.1:${PORT.site}${door(ticket(who), `/courts/court1?at=${recorded + 47_000}&paused=1`)}`);
    if (who.role === "screen") { // (its key is there while the picture plays, and saves the seconds round it at once)
      await page.locator(".ez-play").click({ timeout: 15_000 });
      await page.locator(".ez-save").click();
      return page;
    }
    // 8 s before the moment on the screen and 8 s after it: north has 1 + 3 s of them, south 9
    const button = page.locator("button.btn-brand", { hasText: words("c.save", lang) }).last();
    await page.waitForFunction((b) => !b.disabled, await button.elementHandle(), { timeout: 15_000 });
    await button.click();
    await page.locator("[role=dialog] button[type=submit]").click();
    return page;
  };
  // (the one who saves reads one sentence, the clip's page has the cameras too)
  const [brief, all] = [[], [["North end", 4], ["South end", 9]]].map((cameras) => (lang) => said(lang, "clip.short", 12, 16, cameras));
  const line = (page, where) => page.locator(`${where} p:has(.lucide-triangle-alert)`).innerText({ timeout: 10_000 }).catch(() => "nothing");
  try {
    const screen = await open({ sub: "device:x", name: "Court tablet", role: "screen", court: "court1" }, "ru");
    const sheet = await line(screen, ".qr-sheet");
    const plain = (text) => text.replace(/\d+/g, "#");
    check(plain(sheet) === plain(brief("ru")), "the court's screen says it beside the QR code, in one sentence", sheet);
    const page = await open({}, "en");
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message.slice(0, 200)));
    const note = await line(page, ".toast");
    check(note === brief("en"), "and so does the note staff see", note);
    await page.locator(".toast a").click();
    await page.waitForURL(/\/clips\//);
    const own = await line(page, "main");
    check(own === all("en"), "the clip's page names the cameras too", own);
    await page.waitForFunction(() => document.querySelectorAll("video").length === 2 && [...document.querySelectorAll("video")].every((v) => v.readyState >= 3), null, { timeout: 15_000 });
    await page.getByRole("button", { name: words("clip.playBoth") }).click();
    const looks = await page.evaluate(async (gap) => {
      const videos = [...document.querySelectorAll("video")], out = [], t0 = performance.now();
      while (performance.now() - t0 < 20_000 && !videos.every((v) => v.ended)) {
        await new Promise((done) => setTimeout(done, 100));
        out.push(videos.map((v) => ({ t: v.currentTime, runs: !v.paused && !v.ended, gap: v.closest(".aspect-video").textContent.includes(gap) })));
      }
      return { out, sec: (performance.now() - t0) / 1000, ended: videos.every((v) => v.ended) };
    }, words("rc.tile.gap"));
    // (north has the clip's first second and its last three, south its first nine; the words come 0.6 s into a hole)
    const has = [[[0, 1], [9, 12]], [[0, 9]]];
    const at = looks.out.map(([n, s]) => ({ north: momentOf(has[0], n.t), south: momentOf(has[1], s.t), n, s }));
    // (north is stopped at the page's next look, a tenth of a second after its first second; from then on see the next check)
    const both = at.filter((x) => x.n.runs && x.s.runs && !(x.n.t >= 1 && x.n.t < 1.3)), alone = at.filter((x) => x.south > 1.8 && x.south < 8.2), after = at.filter((x) => x.north > 9.9 && x.north < 11.8);
    check(both.length > 3 && both.every((x) => Math.abs(x.north - x.south) < 0.5), "played together, both cameras are at the same moment", `${both.length} looks, ${Math.max(0, ...both.map((x) => Math.abs(x.north - x.south))).toFixed(2)} s apart at most`);
    check(alone.length > 40 && alone.every((x) => !x.n.runs && x.n.gap && x.s.runs && !x.s.gap), "one that has nothing now waits, and says so, until the other is there", `${alone.filter((x) => !x.n.runs && x.n.gap).length} of ${alone.length} looks`);
    check(after.length > 10 && after.every((x) => x.n.runs && !x.n.gap && x.s.gap) && looks.ended && looks.sec > 11 && looks.sec < 15, "then it goes on, and the clip plays as long as it says it is", `${looks.sec.toFixed(1)} s`);
    check(errors.length === 0, "nothing broke on these pages", errors.join(" | "));
  } finally {
    await chrome.close();
    await real.stop();
  }
}

/** The court's screen goes back to the game after three minutes, or by its button. While the network or the court computer
 *  was away it went to the browser's own error page, which has neither a button nor a clock that leads back. */
async function nobodyAtTheGame() {
  const chrome = await aChrome();
  if (!chrome) return;
  const pc = await computer("game-away").start();
  const HERE = `http://127.0.0.1:${PORT.site}`, OWN = "http://192.168.66.20:8080";
  const away = (r) => r.abort("connectionrefused");
  const seen = (what, ms = 5000) => what.first().waitFor({ timeout: ms }).then(() => true, () => false);
  /** The court's screen on its replay, the clock in the test's hand; `game`: who answers at the game's page, and how often it was asked. */
  const screen = async (lang = "en", home) => {
    const page = await (await chrome.newContext({ locale: "en-GB", viewport: { width: 1194, height: 834 } })).newPage();
    await page.context().addCookies([{ name: "padel_lang", value: lang, url: HERE }]);
    const game = { asked: 0, answer: away };
    await page.route((u) => u.href.startsWith(home ?? `${HERE}/court/`), (r) => {
      if (r.request().url().includes("/api/")) return r.request().url().endsWith("/score") ? r.fulfill({ json: { phase: "recording", var_court: "court1", score: { games: [2, 1], points: ["15", "0"], sets: [], points_played: 9 } } }) : r.abort();
      if (r.request().url().includes("/static/")) return r.abort(); // (the 3D's program, fetched ahead: not the game's page)
      game.asked++;
      return game.answer(r);
    });
    await page.clock.install();
    await page.goto(HERE + door(ticket({ sub: "device:x", name: "Court tablet", role: "screen", court: "court1", home }), "/courts/court1"));
    await page.waitForFunction(() => Object.keys(document.querySelector(".cs-chip, .screen-back") ?? {}).some((k) => k.startsWith("__reactProps")));
    const says = page.locator(".screen-bar [role=status]", { hasText: words("scr.noAnswer", lang) });
    return { page, game, says, stays: async () => page.url().startsWith(`${HERE}/courts/court1`) && (await seen(says)), asked: (n) => until(() => game.asked >= n, 4000) };
  };
  try {
    for (const lang of ["en", "ru", "az"]) {
      const s = await screen(lang);
      await s.page.locator(".screen-back").click();
      check(await s.stays(), `its button, and nobody answers: it stays and says so (${lang})`, words("scr.noAnswer", lang));
      if (lang !== "en") await s.page.context().close();
      else {
        await s.page.locator(".cs-chip").click();
        check(await until(async () => !(await s.says.count()), 3000), "a touch, and it is somebody's again: the words go");
        const asked = s.game.asked;
        await s.page.locator(".cs-game").click();
        check((await s.asked(asked + 1)) && (await s.stays()), "the way to the game on the score sheet: the same");
        await s.page.context().close();
      }
    }
    const { page, game, says, stays, asked } = await screen();
    await page.clock.fastForward(170_000);
    const counted = await seen(page.locator(".screen-back", { hasText: /\d+ s/ }));
    check(counted && game.asked === 0, "left alone, it counts the last seconds", await page.locator(".screen-back").innerText());
    const t0 = Date.now(); // (the page's clock goes with the real one beside what is put to it here: a busy computer's own seconds count)
    await page.clock.fastForward(11_000);
    check((await asked(1)) && (await stays()), "three minutes, and nobody answers: it stays and says so");
    await page.clock.runFor(4000);
    const early = game.asked, atMost = 1 + Math.floor((4000 + Date.now() - t0) / 5000);
    await page.clock.runFor(5500);
    check(early <= atMost && (await asked(early + 1)), "it asks again after five seconds", `${early} times, then ${game.asked}`);
    game.answer = (r) => r.fulfill({ status: 503, body: "the court website is not up" });
    const before = game.asked;
    await page.clock.runFor(5500);
    check((await asked(before + 1)) && (await stays()), "the front door alone, without the court website behind it, is no answer");
    await page.mouse.click(600, 420);
    await until(async () => !(await says.count()), 3000);
    const until_ = game.asked;
    await page.clock.runFor(30_000);
    check(game.asked === until_, "a touch: it is somebody's again, and asks no more", `${game.asked - until_} times`);
    game.answer = (r) => r.fulfill({ contentType: "text/html", body: "<h1>The game</h1>" });
    await page.clock.fastForward(181_000);
    check(await until(async () => page.url() === `${HERE}/court/#/live` && (await page.locator("h1").innerText()) === "The game", 8000), "three minutes later somebody answers, and it goes back to the game", page.url());
    await page.context().close();
    const own = await screen("en", OWN);
    await own.page.locator(".screen-back").click();
    check(await own.stays(), "a screen that came from the court website's own address: nobody there either");
    own.game.answer = (r) => r.fulfill({ contentType: "text/html", body: "<h1>The game</h1>" });
    await own.page.clock.runFor(5500);
    check(await until(() => own.page.url() === `${OWN}/#/live`, 8000), "and there it goes when somebody answers", own.page.url());
  } finally {
    await chrome.close();
    await pc.stop();
  }
}

/** People stand at the court's touch screen, and nobody leaves this website there (components/screen-bar.tsx, app/(dashboard)/layout.tsx). */
async function nobodyLeaves() {
  const chrome = await aChrome();
  if (!chrome) return;
  const pc = await computer("stays-here").start();
  const HERE = `http://127.0.0.1:${PORT.site}`;
  const open = async (who) => {
    // (its window is a little lower than its screen: a browser's bar is there)
    const page = await (await chrome.newContext({ locale: "en-GB", viewport: { width: 1080, height: 1800 }, screen: { width: 1080, height: 1920 }, hasTouch: true, reducedMotion: "reduce" })).newPage();
    if (who.role === "screen") await page.route(`${HERE}/court/**`, (r) => r.abort()); // (a page with a route has no manifest for Chrome)
    await page.goto(HERE + door(ticket(who), "/courts/court1"));
    await page.locator(".tile .tile-full:visible").first().waitFor();
    await page.waitForFunction(() => Object.keys(document.querySelector(".tile-full") ?? {}).some((k) => k.startsWith("__reactProps")));
    return page;
  };
  /** A link put on the page and touched: where that led. */
  const touched = async (page, href, more = {}) => {
    const at = () => page.url().split("?")[0]; // (the page writes its moment into its address)
    const [was, windows] = [at(), page.context().pages().length];
    await page.evaluate(([href, more]) => {
      const a = Object.assign(document.createElement("a"), { href, id: "astray", textContent: "away" });
      for (const k in more) a.setAttribute(k, more[k]);
      a.style.cssText = "position:fixed;left:500px;top:1500px;width:90px;height:90px;z-index:2147483647;background:#fff";
      document.body.append(a);
    }, [href, more]);
    let file = "";
    page.once("download", (d) => (file = d.suggestedFilename()));
    await page.touchscreen.tap(545, 1545);
    await sleep(600);
    const led = at() !== was ? at() : page.context().pages().length > windows ? "a window" : file && `the file ${file}`;
    await page.evaluate(() => document.getElementById("astray")?.remove());
    return led || "nowhere";
  };
  const menu = (page) => page.evaluate(() => !document.querySelector("h1, header, main").dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true })));
  const whole = (page) => page.evaluate(() => document.fullscreenElement === document.documentElement);
  const manifest = (page) => page.locator('link[rel="manifest"]').first().getAttribute("href");
  try {
    const screen = await open({ sub: "device:x", name: "Court tablet", role: "screen", court: "court1" }), other = await open({ role: "staff" });
    const [hers, his] = [await manifest(screen), await manifest(other)];
    check(hers === "/court/static/manifest.json?screen=1" && his === "/manifest.webmanifest", "installed as an app, the court's screen is the game's website, anybody else's is this one", `${hers} | ${his}`);
    const cdp = await other.context().newCDPSession(other);
    let [app, why] = [null, []];
    // (every window of a test is "in-incognito"; the manifest is read a moment after the page)
    await until(async () => {
      app = await cdp.send("Page.getAppManifest");
      why = (await cdp.send("Page.getInstallabilityErrors")).installabilityErrors.map((e) => e.errorId).filter((e) => e !== "in-incognito");
      return app.data && !why.length;
    }, 8000);
    check(!app.errors.length && !why.length && JSON.parse(app.data).display === "standalone", "Chrome would install this site as an app", [...why, ...app.errors.map((e) => e.message)].join(" ") || app.data);
    await table("no link leads away from the court's screen", [["https://example.com/"], ["/clips", { target: "_blank" }], ["/icon-512.png", { download: "" }]], async (href, more) => {
      const led = await touched(screen, href, more);
      return [`${href} ${JSON.stringify(more ?? {})}`, led === "nowhere" ? "" : led];
    });
    check((await menu(screen)) && !(await menu(other)), "no menu of the browser at a long press; anybody else has it");
    // (the first touch above asked for the whole glass)
    check((await whole(screen)) && !(await whole(other)), "a touch, and the page has the whole glass; anybody else's stays as it is");
    const large = async (n) => { await screen.locator(".tile .tile-full:visible").first().tap(); return (await until(async () => (await screen.locator(".tile:visible").count()) === n, 4000)) && (await whole(screen)); };
    const tiles = await screen.locator(".tile:visible").count();
    check((await large(1)) && (await large(tiles)), "one camera made large, and small again: the page keeps the whole glass", `${tiles} cameras`);
    await screen.evaluate(() => document.exitFullscreen());
    check((await large(1)) && (await large(tiles)), "and gets it back with the next touch, whatever is touched");
    const there = await touched(screen, "/courts/court1/live");
    check(there === `${HERE}/courts/court1/live`, "the links of its own two pages work there", there);
    // the court's website at port 80: a browser leaves that number out of a link, the ticket has it
    const port80 = await open({ sub: "device:y", name: "Court tablet", role: "screen", court: "court1", home: "http://127.0.0.1:80" });
    await port80.route("http://127.0.0.1/**", (r) => r.fulfill({ contentType: "text/html", body: "<h1>the game</h1>" }));
    await port80.getByRole("link", { name: "Back to the game" }).first().tap();
    check(await until(async () => port80.url().startsWith("http://127.0.0.1/"), 8000), "the way back to a court website at port 80", port80.url());
    const others = [];
    for (const away of ["http://127.0.0.10/x", "http://127.0.0.1.evil.example/x"]) others.push(await touched(await open({ sub: "device:z", name: "Court tablet", role: "screen", court: "court1", home: "http://127.0.0.1:80" }), away));
    check(others.every((x) => x === "nowhere"), "and nowhere to an address that only begins like it", others.join(" "));
  } finally {
    await chrome.close();
    await pc.stop();
  }
}

/** A camera's recording that Chrome really plays (a plain 64 x 36 field, 25 pictures a second, a keyframe every two seconds),
 *  from `at` on: `sec` seconds, and with `grow` more, as the recorder writes on. `of`: the recording it goes on with. */
const FIELD = Buffer.from("0000001d65888404bc4628000a28c700011c48e00022f72727275d75d75d75d780", "hex");
const FIELD_TRAK = Buffer.from(
  "AAAB6nRyYWsAAABcdGtoZAAAAAMAAAAAAAAAAAAAAAEAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAQAAAAAAAAAAAAAAAAAAAAEAAAAAAAAAAAAAAAAAAEAAAAAAQAAAACQAAAAAAYZtZGlhAAAAIG1kaGQAAAAAAAAAAAAAAAAAAV+QAAAAAFXEAAAAAAAt" +
  "aGRscgAAAAAAAAAAdmlkZQAAAAAAAAAAAAAAAFZpZGVvSGFuZGxlcgAAAAExbWluZgAAABR2bWhkAAAAAQAAAAAAAAAAAAAAJGRpbmYAAAAcZHJlZgAAAAAAAAABAAAADHVybCAAAAABAAAA8XN0YmwAAAClc3RzZAAAAAAAAAABAAAAlWF2YzEAAAAAAAAA" +
  "AQAAAAAAAAAAAAAAAAAAAAAAQAAkAEgAAABIAAAAAAAAAAEVTGF2YzYyLjI4LjEwMCBsaWJ4MjY0AAAAAAAAAAAAAAAY//8AAAAvYXZjQwFCwAr/4QAXZ0LACtxH+fARAAADAAEAAAMAMg8SJ4ABAAVozg8sgAAAABBwYXNwAAAAAQAAAAEAAAAQc3R0cwAAAAAA" +
  "AAAAAAAAEHN0c2MAAAAAAAAAAAAAABRzdHN6AAAAAAAAAAAAAAAAAAAAEHN0Y28AAAAAAAAAAA==", "base64");
function film(dir, at, sec, of = null) {
  const u32 = (...n) => { const b = Buffer.alloc(4 * n.length); n.forEach((v, i) => b.writeUInt32BE(v >>> 0, i * 4)); return b; };
  const u64 = (n) => { const b = Buffer.alloc(8); b.writeBigUInt64BE(BigInt(Math.round(n))); return b; };
  const box = (type, ...its) => { const body = Buffer.concat(its); return Buffer.concat([u32(8 + body.length), Buffer.from(type, "latin1"), body]); };
  const [name, began] = [of?.stream ?? randomBytes(16), of?.began ?? at];
  const file = path.join(dir, `${nameAt(at)}.mp4`);
  fs.writeFileSync(file, Buffer.concat([
    box("ftyp", Buffer.from("isom"), u32(512), Buffer.from("isomiso5")),
    box("moov", box("mvhd", u32(0, 0, 0, 1000, 0, 0x10000), Buffer.alloc(76)), FIELD_TRAK, box("mvex", box("trex", u32(0, 1, 1, 0, 0, 0))),
      box("udta", box("mtxi", u32(0), name, u64(0), u64((at - began) * 1e6), u64(at * 1e6)))),
  ]));
  const me = { file, stream: name, began, sec: 0, grow(more) {
    for (const last = me.sec + more; me.sec < last; me.sec++) {
      const pictures = Buffer.concat(Array.from({ length: 25 }, (_, i) => u32(3600, FIELD.length, i || me.sec % 2 ? 0x01010000 : 0x02000000)));
      const moof = (dataAt) => box("moof", box("mfhd", u32(0, me.sec + 1)), box("traf", box("tfhd", u32(0x020000, 1)), box("tfdt", u32(0x01000000), u64(me.sec * 90_000)), box("trun", u32(0x701, 25, dataAt), pictures)));
      fs.appendFileSync(file, Buffer.concat([moof(moof(0).length + 8), box("mdat", ...Array(25).fill(FIELD))]));
    }
    return me;
  } };
  return me.grow(sec);
}

/** The replay page where the recording has an end or a hole: a moment that is deleted while it is on the screen, one nobody
 *  recorded, a time of the day typed in, the score of now over a moment of then, "Live", and nobody who answers. */
async function atTheEdges() {
  const chrome = await aChrome();
  if (!chrome) return;
  const pc = computer("edges");
  const [ALONE, NORTH, SOUTH] = ["court2-north", "court3-north", "court3-south"];
  fs.writeFileSync(pc.at("courts.json"), JSON.stringify({ courts: [[ALONE], [NORTH, SOUTH]].map((cams, i) => (
    { slug: `court${i + 2}`, name: `Court ${i + 2}`, club: "Test", retentionHours: 4, calls: false, cameras: cams.map((c, k) => ({ path: c, label: ["North end", "South end"][k], fps: 25, group: "var" })) })) }));
  const dirOf = (cam) => pc.at("recordings", cam);
  for (const cam of [ALONE, NORTH, SOUTH]) { fs.rmSync(dirOf(cam), { recursive: true, force: true }); fs.mkdirSync(dirOf(cam)); }
  /** `n` files of 20 s, one after the other: what the recorder made of one stretch. */
  const stretch = (cam, at, n) => { const all = []; for (let i = 0; i < n; i++) all.push(film(dirOf(cam), at + i * 20_000, 20, all[0])); return all.map((f) => f.file); };
  const now = Math.floor(Date.now() / 1000) * 1000; // (whole seconds, as a time typed in)
  // nearly four hours ago a minute; 40 minutes ago 80 s, a hole of 44 s, 20 s, one of 2 s, 20 s; and the camera now
  const [old, then] = [now - 4 * HOUR + 60_000, now - 40 * 60_000];
  const oldest = stretch(ALONE, old, 3);
  const before = stretch(ALONE, then, 4);
  for (const at of [124_000, 146_000]) stretch(ALONE, then + at, 1);
  const live = film(dirOf(ALONE), now - 60_000, 60);
  // (it grows by four seconds every four seconds, as a slow recorder's does)
  const growing = setInterval(() => live.grow(4), 4000);
  // the same hole in one of two cameras: the other one recorded all the time
  stretch(NORTH, then, 4);
  stretch(NORTH, then + 124_000, 1);
  stretch(SOUTH, then, 8);
  await pc.start();

  const hms = (ms) => new Date(ms).toTimeString().slice(0, 8);
  const fill = (key, vars, lang = "en") => Object.entries(vars).reduce((s, [k, v]) => s.replace(`{${k}}`, v), words(key, lang));
  const open = async (to, { lang = "en", score } = {}) => {
    const context = await chrome.newContext({ locale: "en-GB", viewport: { width: 1194, height: 834 } });
    await context.addCookies([{ name: "padel_lang", value: lang, url: `http://127.0.0.1:${PORT.site}` }]);
    const page = await context.newPage();
    if (score) await page.route("**/court/api/**", (r) => (r.request().url().endsWith("/score") ? r.fulfill({ json: score }) : r.abort()));
    await page.goto(`http://127.0.0.1:${PORT.site}${door(ticket(), to)}`);
    if (!(await until(() => picture(page)))) throw new Error(`no picture on ${to}`);
    return page;
  };
  /** A picture is there (one that is waited for has none). */
  const picture = (page) => page.evaluate(() => [...document.querySelectorAll("video")].some((v) => v.offsetParent && v.readyState >= 2 && !v.seeking));
  /** What the page says: its clock (ms of today's or yesterday's), the word beside it, the line above the pictures, the words over them. */
  const says = async (page) => {
    const s = await page.evaluate(() => {
      const of = (q) => document.querySelector(q)?.innerText.replace(/\s+/g, " ").trim() ?? null;
      const clock = document.querySelector("[data-clock]");
      return { clock: clock.textContent.trim(), beside: clock.nextElementSibling.textContent.trim(), line: of(".rd-note p"), hole: of(".rd-hole"), chip: of(".cs-now"), alert: of(".alert"), red: !!document.querySelector(".btn-live") };
    });
    const [h, m, sec] = s.clock.split(":").map(Number);
    const at = new Date().setHours(h, m, 0, 0) + sec * 1000;
    return { ...s, at: at > Date.now() + HOUR ? at - DAY : at };
  };
  const about = (s, at, by = 1200) => Math.abs(s.at - at) <= by;
  const becomes = async (page, ok, ms = 10_000) => { let s; const got = await until(async () => ok((s = await says(page))) && s, ms, 100); return got ?? { ...s, failed: true }; };
  const told = (s) => `${s.clock} ${s.beside} | ${s.line ?? s.hole ?? "-"}`;
  /** Go to time, as somebody types it. */
  const goTo = async (page, at) => {
    await page.locator(".rd-goto").click();
    const d = new Date(at);
    for (const [name, n] of [["hours", d.getHours()], ["minutes", d.getMinutes()], ["seconds", d.getSeconds()]]) await page.locator(`.rd-dialog input[name=${name}]`).fill(String(n), { timeout: 2000 });
    await page.keyboard.press("Enter");
  };
  const press = (page, key, vars = {}, lang = "en") => page.locator(`button[title="${fill(key, vars, lang)}"]:visible`).first().click();
  const play = (page) => page.getByRole("button", { name: words("c.play"), exact: true }).first().click();
  /** A tap on the bar. */
  const tap = async (page, at) => {
    const bar = page.getByRole("slider", { name: words("sb.position") });
    const [from, to] = await bar.evaluate((e) => ["aria-valuemin", "aria-valuemax"].map((a) => Number(e.getAttribute(a))));
    const box = await bar.boundingBox();
    await page.mouse.click(box.x + ((at - from) / (to - from)) * box.width, box.y + box.height / 2);
  };
  const itIs = (s) => fill("rc.thisIs", { clock: s.clock.slice(0, 8) });
  const tooOld = (at, s) => `${fill("rc.tooOld", { clock: hms(at), h: 4 })} ${itIs(s)}`;
  const nothing = (at) => fill("rc.nothingAt", { clock: hms(at) });
  try {
    // ---- the moment on the screen is deleted
    let page = await open(`/courts/court2?at=${old + 8000}&paused=1`);
    fs.rmSync(oldest[0]);
    let s = await becomes(page, (x) => x.at > old + 9000);
    check(about(s, old + 20_300) && s.line === tooOld(old + 8000, s), "paused on a moment that is deleted: the oldest one there is, and a line says so", told(s));
    await page.keyboard.press("Home");
    s = await becomes(page, (x) => x.line === null);
    check(!s.failed && about(s, old + 20_300) && !!(await until(() => picture(page), 5000)), "that one is at the very beginning, and has a picture", told(s));
    await play(page);
    const left = await becomes(page, (x) => x.at > old + 21_000);
    fs.rmSync(oldest[1]);
    s = await becomes(page, (x) => x.at > old + 39_000);
    const on = await becomes(page, (x) => x.at > s.at + 1500);
    check(about(s, old + 40_600) && !on.failed && about(on, s.at + 1600) && on.line?.startsWith(words("rc.tooOld").slice(0, 12)) && !left.failed, "the same while it plays: it plays on from the oldest one, and is not at the present", `${told(s)}, then ${told(on)}`);
    await page.context().close();
    // (the disk was full: the recorder deletes long before the hours are over)
    page = await open(`/courts/court2?at=${then + 5000}&paused=1`);
    for (const f of [oldest[2], before[0]]) fs.rmSync(f);
    s = await becomes(page, (x) => x.at > then + 6000);
    check(about(s, then + 20_300) && s.line === `${fill("rc.gone", { clock: hms(then + 5000) })} ${itIs(s)}`, "one that goes earlier than after four hours is not called older than that", told(s));

    // ---- a hole
    await page.goto(`${page.url().split("?")[0]}?at=${then + 100_000}&paused=1`);
    s = await becomes(page, (x) => about(x, then + 124_000) && x.line?.endsWith(itIs(x)));
    check(s.line === `${nothing(then + 100_000)} ${itIs(s)}`, "a link into a hole: said", told(s));
    // (the whole recording on the bar: a tap is some seconds wide)
    await page.getByRole("button", { name: words("sb.all"), exact: true }).click();
    await tap(page, then + 50_000);
    s = await becomes(page, (x) => x.line === null);
    check(!s.failed && about(s, then + 50_000, 4000), "a tap on the bar elsewhere: the line is gone", told(s));
    await tap(page, then + 100_000);
    s = await becomes(page, (x) => x.line !== null);
    const asked = Array.from({ length: 9 }, (_, i) => nothing(then + 96_000 + i * 1000));
    check(about(s, then + 124_000) && asked.some((a) => s.line === `${a} ${itIs(s)}`), "a tap on the bar into the hole: said too", told(s));
    for (const turn of ["", ", and again"]) {
      await page.keyboard.press("j");
      s = await becomes(page, (x) => x.at < then + 80_000);
      check(about(s, then + 70_000) && s.line === `${nothing(then + 114_000)} ${itIs(s)}`, `ten seconds back from its end${turn}: over it, and said`, told(s));
      await page.keyboard.press("l");
      s = await becomes(page, (x) => x.at > then + 79_000);
      await sleep(300);
      s = await says(page);
      // (the last picture before the hole or the first one after it, as the browser rounds)
      check(about(s, then + 79_960, 100) ? s.hole === null && s.line === null : about(s, then + 124_000, 100) && s.hole === fill("rc.hole", { len: "44 s" }), "and ten seconds on: when that leads over it, that is said", told(s));
      await goTo(page, then + 124_000);
      await becomes(page, (x) => about(x, then + 124_000) && x.line === null);
    }

    // ---- a time of the day
    await page.locator(".rd-goto").click();
    const sheet = await page.evaluate(() => {
      const d = document.querySelector(".rd-dialog[open]");
      return { line: d.querySelector("p").textContent, fields: [...d.querySelectorAll("input")].map((i) => i.value).join(":"), selected: document.activeElement.name, ends: [...document.querySelectorAll(".rd-time")].map((e) => e.textContent) };
    });
    check(sheet.line.startsWith(`${words("rd.recording")} · ${hms(then + 20_000)} – ${hms(Date.now()).slice(0, 2)}`) && sheet.fields === hms(then + 124_000) && sheet.selected === "hours", "Go to time: from when to when, and the time on the screen", JSON.stringify(sheet));
    check(sheet.ends.join() === sheet.line.split(" · ")[1].split(" – ").map((x) => x.slice(0, 5)).join(), "and so says the bar beside it, at its two ends", sheet.ends.join(" "));
    await page.keyboard.press("Escape");
    await goTo(page, then + 50_000);
    s = await becomes(page, (x) => about(x, then + 50_000));
    check(!s.failed && s.line === null, "a time typed in is where the page goes", told(s));
    await goTo(page, then - HOUR);
    s = await becomes(page, (x) => x.line !== null);
    check(about(s, then + 20_300) && s.line === `${nothing(then - HOUR)} ${itIs(s)}`, "one from before the recording: its beginning, and a line says so", told(s));

    // ---- played over a hole
    await goTo(page, then + 77_000);
    await becomes(page, (x) => about(x, then + 77_000));
    await play(page);
    s = await becomes(page, (x) => x.hole !== null);
    check(s.hole === fill("rc.hole", { len: "44 s" }) && about(s, then + 124_500, 1500), "played over a hole: how long it was", told(s));
    s = await becomes(page, (x) => x.hole === null);
    check(!s.failed && about(s, then + 130_500, 2000) && s.line === null, "for some seconds", told(s));
    await goTo(page, then + 142_000);
    await becomes(page, (x) => about(x, then + 142_000));
    await play(page);
    let word = null;
    s = await becomes(page, (x) => { word ??= x.hole ?? x.line; return x.at > then + 147_500; });
    check(!s.failed && word === null, "one of two seconds is not worth a word", word ?? told(s));
    await page.context().close();
    // another camera on the screen recorded all the time
    page = await open(`/courts/court3?at=${then + 77_000}`);
    let [most, last] = [0, null];
    s = await becomes(page, (x) => { word ??= x.hole ?? x.line; if (last !== null) most = Math.max(most, x.at - last); last = x.at; return x.at > then + 83_000; });
    check(!s.failed && word === null && most < 1500, "a hole in one of two cameras: the page plays on with the other one", `${told(s)}, ${most.toFixed(0)} ms at once`);
    await page.goto(`${page.url().split("?")[0]}?at=${then + 100_000}&paused=1&camera=${NORTH}`);
    s = await becomes(page, (x) => about(x, then + 124_000) && x.line?.endsWith(itIs(x)));
    check(s.line === `${nothing(then + 100_000)} ${itIs(s)}`, "a link to that one camera, into its hole: said", told(s));
    await page.context().close();

    // ---- the score of now over a moment of then
    const game = (began) => ({ phase: "recording", var_court: "court2", id: `multi_${nameAt(began).slice(0, 19).replace(/-(\d\d)-(\d\d)_(\d\d)-(\d\d)-(\d\d)/, "$1$2-$3$4$5")}`, score: { games: [2, 1], points: ["15", "0"], sets: [], points_played: 9 } });
    page = await open(`/courts/court2?at=${then + 50_000}&paused=1`, { lang: "ru", score: game(now - 5 * 60_000) });
    await page.locator(".cs-chip").waitFor({ timeout: 10_000 });
    s = await says(page);
    check(s.chip === words("score.now", "ru"), "the score over a moment of long ago says that it is the one of now", s.chip);
    const chips = [];
    for (const [key, vars] of [["rc.replayLast", { n: 60 }], ["rc.replayLast", { n: 10 }], ["rc.goLiveTip", {}]]) {
      await press(page, key, vars, "ru");
      s = await becomes(page, (x) => x.at > now - 70_000);
      await sleep(400);
      chips.push((await says(page)).chip);
    }
    check(chips.every((c) => c === null), "not over the last minute, and not live", chips.join());

    // ---- "Live": the newest moment comes in steps, the word does not
    /** Everything said beside the clock and on the red button for nine seconds. */
    const watch = async () => { const seen = new Set(); for (const end = Date.now() + 9000; Date.now() < end; await sleep(100)) { const x = await says(page); seen.add(`${x.beside} ${x.red ? "red" : "not"}`); } return [...seen].join(", "); };
    await press(page, "rc.replayLast", { n: 10 }, "ru");
    await sleep(700);
    let seen = await watch();
    check(/^−0:(09|1[0-4]) not$/.test(seen), "ten seconds back it says how far, all the time the same", seen);
    await press(page, "rc.goLiveTip", {}, "ru");
    await sleep(700);
    seen = await watch();
    check(seen === `${words("c.live", "ru")} red`, "and live it says live, all the time", seen);
    await page.context().close();
    page = await open("/courts/court2?ago=40&paused=1", { score: game(Date.now() - 5000) });
    await page.locator(".cs-chip").waitFor({ timeout: 10_000 });
    s = await becomes(page, (x) => x.chip !== null, 3000);
    check(s.chip === words("score.now"), "over a moment before the game it says it too", `${told(s)} ${s.chip}`);

    // ---- a link to a moment from before the four hours: live, and that is said only while it is true
    await page.goto(`${page.url().split("?")[0]}?at=${now - 5 * HOUR}`);
    const over = fill("rc.tooOld", { clock: hms(now - 5 * HOUR), h: 4 });
    s = await becomes(page, (x) => x.line !== null);
    check(s.line === `${over} ${words("rc.showsLive")}`, "a link to a moment that is gone: the page is live, and says both", told(s));
    await until(() => picture(page));
    await page.getByRole("button", { name: words("c.pause"), exact: true }).first().click();
    s = await becomes(page, (x) => x.line?.endsWith(itIs(x)));
    check(s.line === `${over} ${itIs(s)}`, "paused there it is not called live any more", told(s));
    await press(page, "rc.replayLast", { n: 60 });
    s = await becomes(page, (x) => x.line === null);
    check(!s.failed, "and the next jump takes the line away", told(s));

    // ---- a match on the bar keeps its minutes of play
    const put = await send({ method: "PUT", path: "/api/overlay/agent/marks/court2/multi_x", headers: { Authorization: `Bearer ${AGENT}`, "Content-Type": "application/json" },
      body: JSON.stringify({ run: "multi_x", sides: {}, marks: [], start: { t: then + 30_000, cam: ALONE } }) });
    await page.goto(`${page.url().split("?")[0]}?at=${then + 60_000}&paused=1`);
    await until(async () => (await page.locator(".rd-label").textContent()) === words("rd.fullMatch"));
    await page.locator(".rd-goto").click();
    const names = await page.locator(".rd-dialog[open] input").evaluateAll((all) => all.map((i) => `${i.name} ${i.value}`).join(", "));
    const played = (await page.locator(".rd-time").allTextContents()).join();
    await page.locator(".rd-dialog input[name=seconds]").fill("45");
    await page.keyboard.press("Enter");
    s = await becomes(page, (x) => about(x, then + 75_000));
    check(put.status === 200 && names === "minutes 0, seconds 30" && /^0:30 \/ \d+:\d\d$/.test(played) && !s.failed, "with a match on the bar the time is the minute of play, as before", `${put.status}, ${names}, ${played}, ${told(s)}`);
    // (the window is opened some seconds before the match, and the picture plays into it behind the window)
    await page.goto(`${page.url().split("?")[0]}?at=${then + 25_000}&paused=1`);
    await becomes(page, (x) => about(x, then + 25_000));
    await play(page);
    await page.locator(".rd-goto").click();
    const above = () => page.locator(".rd-dialog[open] p").first().textContent();
    const opened = await above(), into = await until(async () => (await page.locator(".rd-label").textContent()) === words("rd.fullMatch"), 15_000, 100), after = await above();
    for (const [name, n] of [["hours", "getHours"], ["minutes", "getMinutes"], ["seconds", "getSeconds"]]) await page.locator(`.rd-dialog input[name=${name}]`).fill(String(new Date(then + 75_000)[n]()));
    await page.keyboard.press("Enter");
    s = await becomes(page, (x) => about(x, then + 75_000, 2500));
    check(into && opened === after && opened.startsWith(words("rd.recording")) && !s.failed, "a window opened before the match keeps asking for the time of the day, and that is where it goes", `${opened} | ${after} | ${told(s)}`);

    // ---- nobody answers
    await page.route("**/api/replay/state*", (r) => r.fulfill({ status: 503, body: "Service Unavailable" }));
    s = await becomes(page, (x) => x.alert !== null, 15_000);
    check(s.alert === words("rc.recorderDown"), "an answer that is an error: one sentence, no code", s.alert);
    // (what is saved meanwhile, a correction and a clip, has a word for it, too)
    const why = async (key) => { const line = page.getByText(fill(key, { msg: "" })).first(); return line.waitFor({ timeout: 5000 }).then(() => line.textContent(), () => null); };
    // (one camera has nothing to align it with: on the court that has two)
    const alone = page;
    page = await open(`/courts/court3?at=${then + 50_000}&paused=1`);
    await page.route("**/api/replay/offset", (r) => r.abort());
    await page.getByRole("button", { name: words("rc.align"), exact: true }).click();
    await page.getByRole("button", { name: `+0.1 ${words("u.s")}`, exact: true }).click();
    await page.getByRole("button", { name: words("rc.saveAll"), exact: true }).click();
    let lost = await why("rc.alignNotSaved");
    check(lost === fill("rc.alignNotSaved", { msg: words("err.recorder") }), "and a correction that was not saved says why in plain words", lost);
    page = alone;
    await page.route("**/api/clips", (r) => r.fulfill({ status: 502, body: "<html>Bad Gateway</html>" }));
    await page.getByRole("button", { name: words("c.save"), exact: true }).click();
    await page.locator("form button[type=submit]").click();
    lost = await why("rc.couldNotSave");
    check(lost === fill("rc.couldNotSave", { msg: words("err.recorder") }), "and a clip that was not saved", lost);
    const [ru, az] = [await open(`/courts/court2?at=${then + 50_000}&paused=1`, { lang: "ru" }), await open(`/courts/court2?at=${then + 50_000}&paused=1`, { lang: "az" })];
    await pc.stop();
    for (const [lang, its] of [["ru", ru], ["az", az]]) {
      s = await becomes(its, (x) => x.alert !== null, 15_000);
      check(s.alert === words("rc.recorderDown", lang), `nobody answers: the sentence in ${lang}, without the browser's words`, s.alert);
    }
  } finally {
    clearInterval(growing);
    await chrome.close();
    await pc.stop();
  }
}

/** The court website's score of a game on court 1: it counts every tap, each number once (a browser asks again by itself when
 *  an answer is lost). `silent`: the feeds that are open say nothing any more, and stay open; `answers` false: a tap is
 *  counted and its answer is lost. */
class CourtComputer {
  silent = false;
  answers = true;
  beats = 0;
  won = { A: 1, B: 0 };
  last = "A";
  names = { A: "Aces", B: "Lobs" };
  rev = 1;
  taps = new Set();
  constructor(began) { this.game = { phase: "recording", var_court: "court1", id: `multi_${nameAt(began).slice(0, 19).replace(/-(\d\d)-(\d\d)_(\d\d)-(\d\d)-(\d\d)/, "$1$2-$3$4$5")}` }; }
  score() {
    const played = this.won.A + this.won.B;
    return { games: [2, 1], points: ["A", "B"].map((team) => ["0", "15", "30", "40"][this.won[team]]), sets: [], names: this.names, points_played: played, rev: this.rev,
      last_point: { id: `p${played}`, team: this.last, why: "tap" } };
  }
  async start() {
    this.server = http.createServer(async (req, res) => {
      const json = (o) => res.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify(o));
      if (req.url.startsWith("/events")) {
        this.silent = false; // (a new one is answered at once)
        res.writeHead(200, { "Content-Type": "text/event-stream" });
        const say = (o) => { if (!this.silent) res.write(`data: ${JSON.stringify({ now: Date.now() / 1000, ...o })}\n\n`); };
        say({ type: "snapshot", ...this.game, score: this.score() });
        const beat = setInterval(() => { say({ type: "beat" }); this.beats++; }, 500);
        return void res.on("close", () => clearInterval(beat));
      }
      if (req.method !== "POST") return void json({ ...this.game, score: this.score() });
      const tap = JSON.parse(Buffer.concat(await Array.fromAsync(req)).toString());
      if (!this.taps.has(tap.tap)) {
        this.rev++;
        if (tap.action === "undo") this.won[this.last]--;
        else this.won[(this.last = tap.team)]++;
      }
      this.taps.add(tap.tap);
      if (this.answers) json({ ok: true, id: this.game.id, ...(tap.action === "point" && { point: this.score().last_point.id }), score: this.score() });
      else req.socket.destroy();
    });
    await new Promise((up, down) => this.server.once("listening", up).once("error", down).listen(PORT.court, "127.0.0.1"));
    return this;
  }
  stop() { this.server.closeAllConnections(); this.server.close(); }
}

/** The replay's player with pictures that say which one they are, and what lies around it: the bar, the keys, the line it comes
 *  over, the screen's lock and the score sheet. */
async function thePlayer() {
  const chrome = await aChrome();
  if (!chrome) return;
  const live = await new LiveCamera().start();
  live.since = Date.now() - 60_000;
  const pc = computer("player", { MEDIAMTX_HLS_URL: `http://127.0.0.1:${PORT.link}` }, { "court1-north": [], "court1-south": [] });
  // nearly two minutes, up to now; the picture at 21 s stands for a second more
  for (const cam of ["court1-north", "court1-south"]) fs.writeFileSync(pc.at("recordings", cam, `${nameAt(pc.began)}.mp4`), FILM.recording(pc.began, 58, 10, NUMBERED));
  await pc.start();
  const court = await new CourtComputer(pc.began).start();
  const HERE = `http://127.0.0.1:${PORT.site}`;
  const open = async (browser, to, { headers, lang = "en", w = 1194, h = 834, before } = {}) => {
    const context = await browser.newContext({ locale: "en-GB", viewport: { width: w, height: h }, extraHTTPHeaders: headers });
    await context.addCookies([{ name: "padel_lang", value: lang, url: HERE }]);
    const page = await context.newPage();
    await before?.(page);
    await page.goto(HERE + door(ticket(), to));
    return page;
  };
  /** Every picture is there and none is on its way. */
  const rest = (page) => until(() => page.evaluate(() => { const all = Object.values(window.__replay ?? {}); return all.length === 2 && all.every((p) => !p.video.seeking && p.video.readyState >= 2 && p.frameTime !== null); }));
  const at = (page) => page.evaluate(() => Object.values(window.__replay)[0].video.currentTime);
  const press = async (page, key) => { await page.keyboard.press(key); await sleep(120); await rest(page); await sleep(80); return (await numbersOn(page))[0]; };
  const without = (page) => page.evaluate(() => [...document.querySelectorAll("video")].filter((v) => !v.hasAttribute("disablepictureinpicture")).length);

  let firefox = null;
  try { firefox = await createRequire(pathToFileURL(`${process.cwd()}/`).href)("playwright-core").firefox.launch({ headless: true }); }
  catch { console.log("SKIP Firefox: Playwright has none here"); }
  try {
    for (const [name, browser] of [["Chrome", chrome], ["Firefox", firefox]].filter(([, b]) => b)) {
      let page = await open(browser, `/courts/court1?at=${pc.began + 14_000}&paused=1&debug`);
      await rest(page);
      await sleep(500);
      const walk = async (key) => { let n = (await numbersOn(page))[0]; const by = []; for (let i = 0; i < 16; i++) { const m = await press(page, key); by.push(m - n); n = m; } return by.join(" "); };
      const [on, back] = [await walk("ArrowRight"), await walk("ArrowLeft")];
      check(on === Array(16).fill(1).join(" ") && back === Array(16).fill(-1).join(" "), `${name}: one picture on is one picture, sixteen times, and sixteen times back`, `${on} | ${back}`);
      const stops = [];
      for (let i = 0; i < 4; i++) {
        await page.keyboard.press("k");
        await sleep(500 + 37 * i);
        await page.keyboard.press("k");
        await sleep(450);
        const [a, b, c] = [(await numbersOn(page))[0], await press(page, "ArrowRight"), await press(page, "ArrowLeft")];
        stops.push(`${b - a} ${c - a}`);
      }
      check(stops.every((s) => s === "1 0"), "stopped out of the play, too", stops.join(" | "));
      // a line drawn on the picture: gone from the next one, there again on its own
      await page.getByRole("button", { name: words("rc.annotate") }).first().click();
      const ink = await page.locator(".rd-ink svg").first().boundingBox();
      const lines = () => page.locator(".rd-ink polyline").count();
      await page.mouse.move(ink.x + ink.width / 2, ink.y + ink.height / 2);
      await page.mouse.down();
      await page.mouse.move(ink.x + ink.width / 2 + 40, ink.y + ink.height / 2 + 20, { steps: 4 });
      await page.mouse.up();
      const drawn = [await lines()];
      for (const key of ["ArrowRight", "ArrowRight", "ArrowLeft", "ArrowLeft"]) { await press(page, key); drawn.push(await lines()); }
      check(drawn.join() === "1,0,0,0,1", "a line drawn on a picture goes with it and comes back with it", drawn.join());
      check((await without(page)) === 0, "the browser has no button of its own on the pictures (picture in picture)");

      // ---- the time bar
      const bar = page.locator(".rd-rail input[type=range]"), box = await bar.boundingBox(), y = box.y + box.height / 2;
      const span = 117; // (s: the recording's length)
      await page.mouse.click(box.x + box.width * 0.6, y - 11); // (as a finger does: not quite on the line)
      await rest(page);
      const there = await at(page);
      await page.keyboard.press("Space");
      const plays = await until(async () => (await at(page)) > there + 0.3, 4000);
      await page.keyboard.press("Space");
      check(Math.abs(there - 0.6 * span) < 3 && plays, "the time bar: a press beside its line goes there, and the space bar plays", `${there.toFixed(1)} s, ${plays ? "plays" : "stands"}`);
      const shareOf = () => bar.evaluate((e) => (e.value - e.min) / (e.max - e.min));
      await page.mouse.move(box.x + box.width * (await shareOf()), y);
      await page.mouse.down();
      for (let i = 1; i <= 8; i++) { await page.mouse.move(box.x + box.width * (0.6 - 0.04 * i), y + 15 * i); await sleep(30); }
      await page.mouse.up();
      await rest(page);
      const dragged = await at(page);
      const j = await press(page, "j").then(() => at(page));
      check(Math.abs(dragged - 0.28 * span) < 3 && Math.abs(dragged - 10 - j) < 0.3, "dragged, and let go far below it: the replay is there, and the keys are the page's", `${dragged.toFixed(1)} s, J: ${j.toFixed(1)} s`);
      // (the white of the line where it has played, and of the button's middle, by their rows; where it has not played yet it is not white)
      const share = await shareOf();
      const shot = await page.screenshot({ clip: { x: box.x, y: y - 20, width: box.width, height: 40 } });
      const rows = await page.evaluate(async ([png, share]) => {
        const bmp = await createImageBitmap(new Blob([Uint8Array.from(atob(png), (c) => c.charCodeAt(0))], { type: "image/png" }));
        const c = Object.assign(document.createElement("canvas"), { width: bmp.width, height: bmp.height }), g = c.getContext("2d");
        g.drawImage(bmp, 0, 0);
        const white = (from, to) => { const d = g.getImageData(from, 0, to - from, bmp.height), y = []; for (let i = 0; i < d.data.length; i += 4) if (d.data[i] > 200 && d.data[i + 1] > 200 && d.data[i + 2] > 200) y.push(Math.floor(i / 4 / d.width)); return y.length ? [Math.min(...y), Math.max(...y)] : null; };
        const x = Math.round(7.5 + share * (bmp.width - 15));
        return { line: white(4, x - 14), button: white(x - 3, x + 3), ahead: white(x + 14, bmp.width - 4) };
      }, [shot.toString("base64"), share]);
      const middle = (r) => (r[0] + r[1]) / 2, high = (r) => r[1] - r[0] + 1;
      check(rows.line && rows.button && !rows.ahead && Math.abs(middle(rows.line) - middle(rows.button)) <= 1 && high(rows.line) <= 6 && high(rows.button) <= 15, "the line shows how much has played, and its button sits on it", JSON.stringify(rows));

      // ---- the picture that stands for a second
      await page.goto(`${HERE}/courts/court1?at=${pc.began + 21_500}&paused=1&debug`);
      await rest(page);
      await sleep(500);
      const [a, b, c] = [(await numbersOn(page))[0], await press(page, "ArrowRight"), await press(page, "ArrowLeft")];
      check(`${a} ${b} ${c}` === "525 526 525", "a picture that stood for a second is one picture, too", `${a} ${b} ${c}`);
      await page.context().close();
    }

    // ---- the internet line: a hole of four seconds
    let page = await open(chrome, `/courts/court1?at=${pc.began + 30_000}&debug`);
    /** Up to where each picture is downloaded (s), and whether all of them play with as much in hand as their player wants. */
    const got = () => page.evaluate(() => Object.values(window.__replay ?? {}).map((p) => { const b = p.video.buffered; return b.length ? b.end(b.length - 1) : 0; }));
    const enough = () => page.evaluate(() => { const all = Object.values(window.__replay ?? {}); return all.length === 2 && all.every(({ video: v, hls }) => !v.paused && !v.seeking && v.buffered.length && v.buffered.end(v.buffered.length - 1) - v.currentTime > hls.config.maxBufferLength); });
    await until(enough, 20_000);
    await page.evaluate(() => {
      window.first = Object.values(window.__replay);
      [window.reds, window.gone] = [new Set(), false];
      setInterval(() => {
        const red = document.querySelector(".alert"), now = Object.values(window.__replay);
        if (red) window.reds.add(red.innerText);
        if (window.first.some((p) => !now.includes(p))) window.gone = true;
      }, 50);
    });
    const leader = () => page.evaluate(() => window.first[0].video.currentTime);
    await page.route("**/api/**", (r) => r.abort("connectionrefused"));
    const from = await leader();
    await sleep(4000);
    const [went, had] = [(await leader()) - from, await got()];
    await page.unroute("**/api/**");
    const more = await until(async () => { const now = await got(); return now.length === 2 && now.every((s, i) => s > (had[i] ?? 0) + 3) && now; }, 8000);
    const gone = await page.evaluate(() => window.gone);
    check(went > 3.5 && !gone, "a hole of four seconds in the internet line: the pictures play on from what is there", `${went.toFixed(1)} s played${gone ? ", then the player was thrown away" : ""}`);
    check(more, "then it downloads on", `${had} -> ${more || (await got())}`);
    const reds = await page.evaluate(() => [...window.reds]);
    check(reds.length === 0, "and nobody is told of it", reds.join());
    await page.context().close();

    // ---- a line that is too slow for the pictures, from outside the club
    /** The line of this page gets so narrow (kbit/s; 0: as wide as it was). */
    const lineOf = new Map();
    const narrow = async (page, kbit) => {
      if (!lineOf.has(page)) lineOf.set(page, await page.context().newCDPSession(page));
      await lineOf.get(page).send("Network.enable");
      await lineOf.get(page).send("Network.emulateNetworkConditions", { offline: false, latency: 20, downloadThroughput: kbit ? kbit * 125 : -1, uploadThroughput: -1 });
    };
    const line = (page) => page.locator(".slow-line");
    page = await open(chrome, `/courts/court1?at=${pc.began + 10_000}&debug`, { headers: FROM_OUTSIDE, w: 390, h: 844 });
    await rest(page);
    await narrow(page, 800);
    let said = await line(page).innerText({ timeout: 30_000 }).catch(() => "nothing");
    const lies = await page.evaluate(() => {
      const box = (e) => e.getBoundingClientRect(), it = document.querySelector(".slow-line");
      if (!it) return "nowhere";
      const [s, all] = [box(it), box(document.querySelector(".tiles"))];
      const names = [...document.querySelectorAll(".tiles select, .tiles .tile-label")].map(box).filter((n) => n.width && n.top < s.bottom && s.top < n.bottom && n.left < s.right && s.left < n.right);
      return s.bottom <= all.bottom && s.top > all.top + all.height / 2 && !names.length ? "at the foot" : "over a name, or not at the foot";
    });
    check(said.replace(/\s+/g, " ").startsWith(`${words("out.slow")} ${words("out.half")}`) && lies === "at the foot", "a line too slow for two pictures: said, at the foot of them", `${said.replace(/\s+/g, " ")} | ${lies}`);
    await narrow(page, 0);
    check(await line(page).waitFor({ state: "detached", timeout: 25_000 }).then(() => true, () => false), "and it goes when they move again");
    await page.context().close();
    const { id } = oldClip(pc, 60_000);
    fs.writeFileSync(pc.at("clips", id, "court1-north.mp4"), FILM.recording(null, 30, -1, NUMBERED));
    page = await open(chrome, `/clips/${id}`, { headers: FROM_OUTSIDE, w: 390, h: 844, before: (p) => narrow(p, 500) });
    await page.getByRole("button", { name: words("c.play"), exact: true }).first().click();
    said = await line(page).innerText({ timeout: 35_000 }).catch(() => "nothing");
    check(said.replace(/\s+/g, " ").trim() === words("out.slow"), "a saved clip of one camera says it, too", said.replace(/\s+/g, " "));
    await page.context().close();

    // ---- the screen stays on while a picture plays (the five minutes after it: transport-check.ts)
    const lock = (p) => p.addInitScript(() => {
      window.locks = [];
      Object.defineProperty(navigator, "wakeLock", { configurable: true, value: { request: async (kind) => { const l = { kind, released: false, release: async () => { l.released = true; } }; window.locks.push(l); return l; } } });
    });
    const held = (page) => page.evaluate(() => window.locks.filter((l) => l.kind === "screen" && !l.released).length);
    const stands = await open(chrome, `/courts/court1?at=${pc.began + 14_000}&paused=1&debug`, { before: lock });
    for (const [what, to] of [["the replay", `/courts/court1?at=${pc.began + 14_000}&debug`], ["the live page", "/courts/court1/live"]]) {
      page = await open(chrome, to, { before: lock });
      const on = await until(() => held(page), 15_000);
      check(on === 1 && (await without(page)) === 0, `${what}: the screen stays on while a picture plays`, on ? "" : "not asked for");
      await page.context().close();
    }
    const [idle, touched] = [await held(stands), (await stands.mouse.click(600, 400), await sleep(300), await held(stands))];
    check(idle === 0 && touched === 1, "a picture that stands does not keep it on by itself, a touch does", `${idle}, ${touched}`);
    await stands.context().close();

    // ---- the score sheet, with a court computer that counts: its feed falls silent without a word, as over Wi-Fi with holes
    const toCourt = (p) => p.route("**/court/api/**", (r) => r.continue({ url: `http://127.0.0.1:${PORT.court}/${r.request().url().split("/court/api/")[1]}` }));
    page = await open(chrome, `/courts/court1?at=${pc.began + 14_000}&paused=1&debug`, { before: toCourt });
    await page.locator(".cs-chip").click({ timeout: 10_000 });
    const sheet = () => page.evaluate(() => `${[...document.querySelectorAll(".cs-pts")].map((e) => e.innerText.trim()).join(":")} ${document.querySelector(".cs-note.is-bad") ? "red" : "-"}`);
    await until(() => court.beats > 1);
    court.silent = true;
    await page.locator(".cs-plus.cs-A").click();
    check(await until(async () => (await sheet()) === "30:0 -", 1000), "the score sheet: the answer to a tap brings the score, though the feed says nothing", await sheet());
    await sleep(600);
    court.answers = false;
    await page.locator(".cs-plus.cs-B").click();
    const red = await until(async () => (await sheet()) === "30:0 red", 10_000);
    const after = await until(async () => (await sheet()) === "30:15 -", 18_000);
    said = await page.locator(".cs-note").innerText({ timeout: 1000 }).catch(() => "nothing");
    check(red && after && said === words("score.counted").replace("{team}", "Lobs"), "a tap whose answer is lost: \"Tap again\", until the page has asked for a new feed and sees that it did count", `${red ? "red" : "not red"}, then ${await sheet()} ${said}`);
    await page.context().close();
    // on a phone it stands at the bottom edge: its message pushed the rows up under the finger, and the next tap on A's +1 gave B the point; then its "Undo"
    // came to lie where the X had been; on its side the message stood above the screen's edge, and on a tablet a long name pushed "Game page" to another line.
    // Nothing moves, the message can be read, and its Undo hears nothing before anybody can have read it
    court.answers = true;
    const phones = [[390, 664], [844, 390], [844, 340], [802, 293], [820, 1180]];
    await table("the score sheet on phones and a tablet: nothing in it moves when the message comes, all of the message is on the screen, and its Undo is not pressed by accident", ["en", "ru", "az"].flatMap((lang) => phones.map(([w, h]) => [lang, w, h])), async (lang, w, h) => {
      Object.assign(court, { won: { A: 0, B: 1 }, last: "B", names: { A: "Aysel / Elvin Məmmədzadə", B: "Kamran / Orxan" } });
      const p = await open(chrome, h < 300 ? "/courts/court1/live" : `/courts/court1?at=${pc.began + 14_000}&paused=1`, { lang, w, h, before: toCourt });
      await p.locator(".cs-chip").click({ timeout: 10_000 });
      await sleep(500);
      const lies = () => p.evaluate(() => [...document.querySelectorAll(".cs-plus, .cs-close, .cs-game")].map((e) => Math.round(e.getBoundingClientRect().top)).join("/"));
      const undo = async () => {
        const at = await p.locator(".cs-note button").boundingBox({ timeout: 1000 });
        await p.mouse.click(at.x + at.width / 2, at.y + at.height / 2);
        await sleep(300);
      };
      const stood = [await lies()];
      for (const team of ["A", "B"]) {
        await p.locator(`.cs-plus.cs-${team}`).click();
        await p.locator(".cs-note").waitFor({ timeout: 3000 }).catch(() => stood.push("no message"));
        const note = await p.evaluate(() => { const r = document.querySelector(".cs-note")?.getBoundingClientRect(); return r && [Math.round(r.top), Math.round(r.bottom)]; });
        if (note && (note[0] < 0 || note[1] > h)) stood.push(`the message is off the screen (${note.join(" to ")})`);
        await undo();
        if (court.won[team] !== { A: 1, B: 2 }[team]) stood.push(`its Undo, pressed at once, took ${team}'s point back`);
        await sleep(600);
        stood.push(await lies());
      }
      await undo();
      if (court.won.B !== 1) stood.push("its Undo, pressed once it was read, did nothing");
      await p.context().close();
      return [`${lang} ${w} x ${h}`, stood[0] && new Set(stood).size === 1 ? "" : stood.join(" -> ")];
    });
  } finally {
    await firefox?.close();
    await chrome.close();
    await pc.stop();
    live.stop();
    court.stop();
  }
}

/** Saving a moment, and the saved clips: what the sheet offers in a rally's replay, one sheet one clip, whose clips a player
 *  sees, what a clip and its file are called, how large it is, and its link on a phone's clipboard. */
async function savedMoments() {
  const { fmtDay } = await lib("i18n/day");
  const LANGS = ["en", "ru", "az"];
  const HERE = `http://127.0.0.1:${PORT.site}`;
  const doc = (pc, id) => JSON.parse(fs.readFileSync(pc.at("clips", id, "clip.json"), "utf8"));
  const pc = await computer("moments").start();
  const [staff, admin, player, other, screen] = [await signedIn(), await signedIn({ sub: "1", role: "admin" }), await signedIn({ sub: "9", role: "player" }), await signedIn({ sub: "11", role: "player" }), await screenOf("court1")];

  // ---- one save, one clip
  await table("a clip is a minute at most, two minutes for the club's staff", [
    ["staff, two minutes", staff, 120, 201], ["an admin", admin, 120, 201], ["staff, more", staff, 121, 400], ["a player, a minute", player, 60, 201], ["a player, more", player, 61, 400], ["the court's screen, more", screen, 61, 400],
  ], async (name, v, durationSec, want) => { const r = await save(v, { start: second(0), durationSec }); return [name, r.status === want ? "" : `${r.status} ${r.json?.error}`]; });
  const number = "0123456789abcdef01234567";
  const had = pc.clips().length;
  const tries = [...await Promise.all([save(player, { save: number }), save(player, { save: number })]), await save(player, { save: number })];
  const one = tries[0].json?.clip?.id;
  check(one && tries.every((r) => r.status === 201 && r.json.clip.id === one) && pc.clips().length === had + 1, "the same save asked for twice at once, and once more later: one clip, and each time it is the answer", `${pc.clips().length - had} on the disk`);
  const more = [await save(player, { save: `${number}00` }), await save(other, { save: number }), await save(player), await save(player), await save(player, { save: "../x" })].map((r) => r.json?.clip?.id);
  check(new Set([one, ...more]).size === 6 && more.every(Boolean), "another number, another person, or none: a clip each");
  const early = { start: second(75), save: "f".repeat(24) }; // (nobody has recorded it yet)
  const no = await save(player, early);
  fs.writeFileSync(pc.at("recordings", "court1-north", `${nameAt(pc.began + 70_000)}.mp4`), recording(pc.began + 70_000, 20));
  check(no.status === 503 && (await until(async () => (await save(player, early)).status === 201, 8000, 300)), "a save that failed is forgotten: the next one with its number is a new try", no.status);

  // ---- whose clips
  const his = (await save(other, { label: "Another one's" })).json.clip, mine = (await save(player, { label: "My own" })).json.clip;
  const of = (sub) => pc.clips().filter((id) => !sub || doc(pc, id).createdBy === `court:${sub}`).sort().join();
  const listed = async (v, p = "/clips") => [...(await v.get(p)).text.matchAll(/href="\/clips\/([0-9a-f]{24})"/g)].map((m) => m[1]).sort().join();
  const asked = async (v) => (await v.get("/api/clips")).json?.clips?.map((c) => c.id).sort().join();
  check((await listed(player)) === of("9") && (await asked(player)) === of("9") && (await listed(other)) === of("11") && (await asked(other)) === of("11"), "a player finds his own clips again, and nobody else's", `${of("9").split(",").length} and ${of("11").split(",").length} of ${pc.clips().length}`);
  check((await listed(staff)) === of() && (await asked(staff)) === of() && (await listed(admin)) === of(), "staff and admins see all of them, as before");
  await table("another one's clip, by its address", [
    ["its page", player, `/clips/${his.id}`, 404], ["its video", player, `/api/clips/${his.id}/file?camera=court1-north`, 404], ["his own page", player, `/clips/${mine.id}`, 200], ["his own video", player, `/api/clips/${mine.id}/file?camera=court1-north`, 200],
    ["to staff, the page", staff, `/clips/${his.id}`, 200], ["and the video", staff, `/api/clips/${his.id}/file?camera=court1-north`, 200], ["the link he was given", new Visitor(), `/share/${his.shareToken}`, 200], ["and its video", player, `/api/clips/shared/${his.shareToken}/file?camera=court1-north`, 200],
  ], async (name, v, p, want) => {
    const r = await v.get(p);
    // (a page that has nothing of a clip in it: Next answers 200 when it finds that out while it already writes)
    const got = p.startsWith("/api/") || r.text.includes("/file?camera=") ? r.status : 404;
    return [name, got === want && (want === 200 || !r.text.includes(his.shareToken)) ? "" : got];
  });
  check((await Promise.all([player, staff].map(async (v) => (await v.get("/courts/court1")).text.includes('href="/clips"')))).every(Boolean), "the menu has them, a player's too");

  // ---- the live cameras are the staff's (COURT_WEB.md "Who gets in, and as what")
  const LIVE = ["/courts/court1/live", "/courts/court1/live/", "/courts/court1/live?cams=court1-cam3", "/courts/court1/%6Cive", "/courts//court1/live", "/cameras", "/cameras/", "/cameras?x=1", "/c%61meras"];
  const landed = async (v, p) => { const last = (await v.walk(p)).at(-1); return `${last.status} ${decodeURIComponent(last.at).replace(/\/{2,}/g, "/").split("?")[0].replace(/(.)\/$/, "$1")}`; };
  // (with an escaped letter in it there is no such page for anybody)
  await table("a player's typed address of the live cameras leads to the replay", LIVE.map((p) => [p]), async (p) => { const got = await landed(player, p); return [p, got === (/meras/.test(p) ? "200 /replay" : "200 /courts/court1") || (p.includes("%") && got.startsWith("404")) ? "" : got]; });
  await table("staff get them", [[staff, LIVE[0]], [admin, LIVE[0]], [staff, LIVE[5]]], async (v, p) => { const got = await landed(v, p); return [p, got === `200 ${p}` ? "" : got]; });

  const card = async (v) => { const { text } = await v.get("/courts"); return ["", "/live"].map((p) => text.includes(`href="/courts/court1${p}"`)).join(); };
  check((await card(player)) === "true,false" && (await card(staff)) === "true,true", "and the court's card has their button for the staff only");

  // ---- what a file is called, and what the pages say
  const called = async (v, url) => /^inline; filename="([\w.-]+)"; filename\*=UTF-8''([\w.!#$&+^`|~%-]+)$/.exec((await v.get(url)).headers["content-disposition"] ?? "")?.slice(1).map(decodeURIComponent) ?? ["", "nothing"];
  const clock = (at) => new Date(at).toTimeString().slice(0, 8);
  const by = { createdBy: "court:9" };
  const lone = oldClip(pc, 5000, { ...by, label: `Şüşəyə dəydi / "2:1" (it's in)` }), pair = oldClip(pc, 4000, { ...by, label: "Мяч в сетке", cameras: ["north", "south"].map((c) => ({ path: `court1-${c}`, label: `${c === "north" ? "North" : "South"} end`, file: "court1-north.mp4", bytes: 4000 })) });
  for (const lang of LANGS) {
    const v = new Visitor({ cookies: { ...Object.fromEntries([...player.jar].map(([k, c]) => [k, c.value])), padel_lang: lang } }), guest = new Visitor({ cookies: { padel_lang: lang } });
    const [a, b] = [lone, pair].map((c) => new Date(doc(pc, c.id).start));
    const at = (d) => `${nameAt(d.getTime()).slice(0, 10)} ${clock(d).slice(0, 5).replace(":", "-")}`;
    const want = [`Şüşəyə dəydi 2 1 (it's in), Court 1, ${at(a)}.mp4`, `Мяч в сетке, Court 1, ${at(b)}, ${camLabel(lang, "South end")}.mp4`];
    const urls = [[lone, "north"], [pair, "south"]].map(([c, cam]) => [`/api/clips/${c.id}/file?camera=court1-${cam}`, `/api/clips/shared/${c.token}/file?camera=court1-${cam}`]);
    const got = [await called(v, urls[0][0]), await called(guest, urls[0][1]), await called(v, urls[1][0]), await called(guest, urls[1][1])];
    check(got.map(([, n]) => n).join("|") === [want[0], want[0], want[1], want[1]].join("|") && got.every(([plain]) => /\.mp4$/.test(plain)), `a video is called what the clip is, the court and when, in the club's letters (${lang})`, got[2][1]);
    const [list, page, link, two] = [await v.get("/clips"), await v.get(`/clips/${lone.id}`), await guest.get(`/share/${lone.token}`), await v.get(`/clips/${pair.id}`)].map((r) => visible(r.text));
    const when = `${fmtDay(a.getTime(), lang)}, ${clock(a)}`, goes = words("clip.goes", lang).replace("{date}", fmtDay(Number.parseInt(lone.id.slice(0, 8), 16) * 1000 + 30 * DAY, lang));
    check(list.includes(when.slice(0, -3)) && [page, link].every((t) => t.includes(when)) && page.includes(goes) && ![list, page, link].some((t) => /\d{4}-\d\d-\d\d/.test(t)), `the day in words, on the list, the clip's page and the link's (${lang})`, `${when}; ${goes}`);
    // (one camera: "Download", and "Share" where the browser can; several: which of them)
    const saves = words("clip.saveVideo", lang), load = words("gm.download", lang), count = (t, w) => t.split(new RegExp(`${w}(?!\\p{L})`, "u")).length - 1;     // (the word: "Yüklə" is no "Yüklənir")
    check([page, link].every((t) => count(t, load) === 1 && !t.includes(saves)) && count(two, saves) === 1 && two.includes(`${saves} ${camLabel(lang, "North end")} ${camLabel(lang, "South end")}`), `what brings the video says so (${lang})`, saves);
  }
  const video = /<video[^>]*src="([^"]*)"/.exec((await player.get(`/clips/${lone.id}`)).text)?.[1] ?? "";
  check(/\/file\?camera=court1-north#t=0\.001$/.test(video), "an iPhone shows the clip's first picture before Play: its address says from where", video.slice(-30));
  await pc.stop();

  // ---- our own server: a player's clips are his there too, and the live cameras everybody's who signed in
  await media.stop();
  await media.start();
  const off = await computer("moments-off", { COURT_TICKET_SECRET: undefined }).start();
  const user = new Visitor({ cookies: await minted({ sub: "65f000000000000000000001", id: "65f000000000000000000001", email: "a@b.example", name: "Anna", role: "player", remember: true }) });
  await table("without club mode a player's live pages are as they were", [["/courts/court1/live"], ["/cameras"]], async (p) => { const r = await user.get(p); return [p, r.status === 200 && (await card(user)) === "true,true" ? "" : `${r.status} ${r.location}`]; });
  await off.stop();

  const chrome = await aChrome("--host-resolver-rules=MAP court.club 127.0.0.1");
  if (!chrome) return;
  const real = await computer("moments-seen", {}, { "court1-north": [[0, 60]], "court1-south": [[0, 60]] }, true).start();
  const CLUB = `http://court.club:${PORT.site}`; // (plain http, as in the club: 127.0.0.1 counts as safe to a browser)
  const errors = [];
  const PLAYER = { sub: "9", name: "Aysel", role: "player" };
  const open = async (who, to, { lang = "en", size = [1194, 834], from = HERE, time = false } = {}) => {
    const page = await (await chrome.newContext({ locale: "en-GB", viewport: { width: size[0], height: size[1] } })).newPage();
    page.on("pageerror", (e) => errors.push(e.message.slice(0, 200)));
    page.boxes = 0;
    page.on("dialog", (d) => { page.boxes++; void d.dismiss(); });
    await page.context().addCookies([{ name: "padel_lang", value: lang, url: from }]);
    if (time) await page.clock.install();
    await page.goto(from + door(ticket(who), to));
    return page;
  };
  /** Press Save on the replay page: what the sheet has, and which length is chosen. */
  const pressSave = async (page, lang = "en") => {
    const button = page.locator("button.btn-brand", { hasText: words("c.save", lang) }).last();
    await page.waitForFunction((b) => !b.disabled, await button.elementHandle(), { timeout: 15_000 });
    await button.click();
    const dialog = page.locator("[role=dialog]");
    const text = (what) => dialog.locator(what).evaluateAll((all) => all.map((e) => (e.querySelectorAll("span").length ? [...e.querySelectorAll("span")] : [e]).map((x) => x.textContent.trim()).join(" ")));
    return { dialog, all: (await text(".seg")).filter((s) => /\d/.test(s)), chosen: (await text(".seg[aria-pressed=true]")).join(), head: (await text("h2 + p")).join() };
  };
  const submit = (page) => page.locator("[role=dialog] button[type=submit]").click();
  /** What was saved last: `began` seconds after the recording did, so long, by whom. */
  const newest = () => { const d = doc(real, real.clips().sort((a, b) => fs.statSync(real.at("clips", a)).birthtimeMs - fs.statSync(real.at("clips", b)).birthtimeMs).at(-1)); return { ...d, began: (Date.parse(d.start) - recorded) / 1000 }; };
  const note = (page, ms = 15_000) => page.locator(".toast", { hasText: words("rc.saved") }).waitFor({ timeout: ms }).then(() => true, () => false);
  const RALLY = `/courts/court1?at=${recorded + 10_000}&to=${recorded + 37_000}&paused=1`;
  try {
    // ---- the rally this replay was opened for
    let page = await open(PLAYER, RALLY, { time: true });
    let s = await pressSave(page);
    check(s.chosen === `${words("save.rally")} 27 ${words("u.s")}` && s.head === `${clock(recorded + 10_000)} – ${clock(recorded + 37_000)}`, "a save in a point's replay offers this rally first, and has it chosen", `${s.chosen}; ${s.head}`);
    check(s.all.slice(1).join() === "10 s,16 s,30 s,1 min", "then ten seconds to a minute, for a player no longer one", s.all.join(", "));
    await submit(page);
    const there = await note(page);
    let got = there && newest();
    check(there && got.began === 10 && got.durationSec === 27 && got.createdBy === "court:9", "and that is what is saved: from its beginning to its end", there ? `${got.began} s, ${got.durationSec} s long` : "nothing");
    const linked = await page.locator(".toast button", { hasText: words("rc.link") }).count();
    await page.clock.fastForward(9000);
    check(linked === 1 && await until(async () => !(await page.locator(".toast").count()), 3000), "the note with the link goes by itself, off the picture", `${linked} link`);
    for (let i = 0; i < 4; i++) { await page.keyboard.press("l"); await sleep(150); }
    s = await pressSave(page);
    check(s.chosen === "16 s" && !s.all.join().includes(words("save.rally")) && s.head.startsWith(words("save.around").split("{")[0]), "after a jump behind it the seconds around the moment are meant, as before", `${s.chosen}; ${s.head}`);
    await page.context().close();
    for (const lang of ["ru", "az"]) {
      page = await open(PLAYER, RALLY, { lang });
      s = await pressSave(page, lang);
      check(s.chosen === `${words("save.rally", lang)} 27 ${words("u.s", lang)}`, `in its language (${lang})`, s.chosen);
      await page.context().close();
    }
    page = await open({}, "/courts/court1?back=15&paused=1");
    s = await pressSave(page);
    check(s.chosen === words("save.last").replace("{n}", "15") && s.all.at(-1) === "2 min", "the last 15 seconds: those, and staff may keep two minutes", s.all.join(", "));
    await submit(page);
    got = (await note(page)) && newest();
    check(got && Math.abs(got.began - 45) < 0.6 && Math.abs(got.durationSec - 15) < 0.6, "saved are the ones that were asked for, up to the newest picture", got ? `${got.began.toFixed(2)} s, ${got.durationSec} s long` : "nothing");
    await page.context().close();
    page = await open({ sub: "device:x", name: "Court tablet", role: "screen", court: "court1" }, RALLY);
    await page.locator(".ez-play").click({ timeout: 15_000 });
    await page.locator(".ez-save").click();
    got = (await page.locator(".qr-over").waitFor({ timeout: 25_000 }).then(() => true, () => false)) && newest();
    check(got && Math.abs(got.began - 10) < 0.6 && got.durationSec >= 27 && got.durationSec <= 60, "the court's screen: the rally too, at one touch", got ? `${got.began} s, ${got.durationSec} s long` : "nothing");
    await page.context().close();

    // ---- the answer is lost on the way
    page = await open(PLAYER, RALLY);
    let sent = 0;
    await page.route("**/api/clips", async (r) => { if (sent++) return r.continue(); await r.fetch(); await r.abort("connectionreset"); });
    s = await pressSave(page);
    const before = real.clips().length;
    await s.dialog.locator("input").fill("Our best point");
    await submit(page);
    const said = await s.dialog.locator("[role=alert]").innerText({ timeout: 8000 }).catch(() => "nothing");
    const kept = await s.dialog.locator("input").inputValue({ timeout: 1000 }).catch(() => "nothing");
    check(said === words("rc.couldNotSave").replace("{msg}", words("err.recorder")) && kept === "Our best point", "the answer is lost: the sheet stays, says so, and has what was typed", `${said}; ${kept}`);
    if (await s.dialog.count()) await submit(page);
    const made = (await note(page)) ? real.clips().length - before : "no note";
    check(made === 1 && sent === 2 && newest().label === "Our best point", "Save again: that clip, not a second one", `${made} on the disk, asked ${sent} times`);
    await page.context().close();

    // the line is there and says nothing: he need not wait for ever (the page's half a minute is a moment here)
    page = await open(PLAYER, "/clips");
    await page.addInitScript(() => { const wait = AbortSignal.timeout.bind(AbortSignal); AbortSignal.timeout = (ms) => wait(ms === 30_000 ? 300 : ms); });
    await page.goto(HERE + RALLY);
    await page.route("**/api/clips", (r) => (sent++ < 3 ? undefined : r.continue()));
    s = await pressSave(page);
    await submit(page);
    const silent = await s.dialog.locator("[role=alert]").innerText({ timeout: 8000 }).catch(() => "nothing");
    if (await s.dialog.count()) await submit(page);
    check(silent === said && (await note(page)), "no answer at all, for half a minute: the same words, and Save again", silent);
    await page.context().close();

    // ---- the link, on plain http; the clip's own page
    page = await open(PLAYER, RALLY, { from: CLUB });
    const watch = () => page.evaluate(() => document.addEventListener("copy", () => { const f = document.activeElement; window.took = f.value?.slice(f.selectionStart, f.selectionEnd); }));
    await watch();
    const plain = await page.evaluate(() => !window.isSecureContext && !navigator.clipboard);
    await pressSave(page);
    await submit(page);
    await note(page);
    const link = `${CLUB}/share/${newest().shareToken}`;
    await page.locator(".toast button", { hasText: words("rc.link") }).click();
    check(plain && (await until(async () => (await page.locator(".toast").innerText()).includes(words("rc.copied")), 3000)) && (await page.evaluate(() => window.took)) === link && page.boxes === 0, "the note's link is copied on the club's plain http too, without the browser's box", `${await page.evaluate(() => window.took)}, ${page.boxes} boxes`);
    await page.locator(".toast a").click();
    await page.waitForURL(/\/clips\//);
    await page.waitForFunction(() => Object.keys(document.querySelector(".clip-one ~ div button, .btn-brand") ?? {}).some((k) => k.startsWith("__reactProps")));
    await watch();
    await page.getByRole("button", { name: words("clip.copy") }).click();
    check((await until(async () => (await page.getByRole("button", { name: words("clip.copied") }).count()) === 1, 3000)) && (await page.evaluate(() => window.took)) === link && page.boxes === 0, "and on the clip's own page", await page.evaluate(() => window.took));

    // ---- one camera: as large as the window allows, and all of it in sight
    const alone = newest();
    fs.writeFileSync(real.at("clips", alone.id, "clip.json"), JSON.stringify({ ...alone, began: undefined, cameras: alone.cameras.slice(0, 1) }));
    const guest = await (await chrome.newContext({ locale: "en-GB" })).newPage();
    await page.goto(`${CLUB}/clips/${alone.id}`);
    await guest.goto(`${HERE}/share/${alone.shareToken}`);
    await table("a clip of one camera is large, and never higher than what the window has for it", [
      ["a phone on its side", 844, 340, 570, 570], ["a small one", 667, 331, 550, 550], ["a laptop", 1366, 650, 880, 980], ["a tablet", 1194, 834, 1160, 1160], ["a large screen", 1920, 1080, 1240, 1240], ["a phone", 390, 844, 370, 370],
    ], async (name, width, height, own, shared) => {
      const got = [];
      for (const [p, least] of [[page, own], [guest, shared]]) {
        await p.setViewportSize({ width, height });
        await p.locator("video").waitFor();
        const { w, h, top } = await p.evaluate(() => { const b = document.querySelector("video").getBoundingClientRect(), bar = document.querySelector("header"); return { w: b.width, h: b.height, top: getComputedStyle(bar).position === "sticky" ? bar.getBoundingClientRect().height : 0 }; });
        if (w < least || h > height - top) got.push(`${p === guest ? "link" : "page"} ${Math.round(w)}x${Math.round(h)} under ${top}`);
      }
      return [name, got.join("; ")];
    });
    await guest.waitForFunction(() => document.querySelector("video").readyState >= 2, null, { timeout: 8000 }).catch(() => {});
    check(await guest.evaluate(() => { const v = document.querySelector("video"); return v.readyState >= 2 && v.paused && v.currentTime < 0.01; }), "it stands on its first picture, and waits for Play");
    await page.context().close();

    // ---- a player's way back: the live cameras are not his
    page = await open(PLAYER, "/courts/court1?back=15&paused=1");
    await page.route("**/court/**", (r) => (r.request().url().includes("/api/") ? r.abort() : r.fulfill({ contentType: "text/html", body: "<h1>The game</h1>" })));
    await page.locator(`a[aria-label="${words("scr.back")}"]`).click({ timeout: 8000 }).catch(() => {});
    check(await until(() => page.url() === `${HERE}/court/#/live`, 5000), "from the last 15 seconds a player goes back to the game, not to the live cameras", page.url());
    check(errors.length === 0, "and nothing broke on these pages", errors.join(" | "));
  } finally {
    await chrome.close();
    await real.stop();
  }
}

/** The replay on a phone (low, upright, on its side, turned while it is open), a court with one camera, and the ways through the
 *  pages: the phone's Back, the moment in the address, a session that is over, the court website's own address, and the court's
 *  touch screen, where what somebody marked or switched belongs to one game. */
async function phonesAndWays() {
  const chrome = await aChrome();
  if (!chrome) return;
  const pc = computer("ways", {}, {});
  const [NORTH, SOUTH, ALONE] = ["court1-north", "court1-south", "court2-north"];
  fs.writeFileSync(pc.at("courts.json"), JSON.stringify({ courts: [
    { slug: "court1", name: "Court 1", club: "Test", retentionHours: 4, cameras: [{ path: NORTH, label: "North end", fps: 25, group: "var" }, { path: SOUTH, label: "South end", fps: 25, group: "var" }] },
    { slug: "court2", name: "Court 2", club: "Test", retentionHours: 4, calls: false, cameras: [{ path: ALONE, label: "North end", fps: 25, group: "var" }] },
  ] }));
  // ten minutes ago two minutes, and the camera of the second court until now
  const then = Math.floor(Date.now() / 1000) * 1000 - 600_000;
  const dirOf = (cam) => pc.at("recordings", cam);
  for (const cam of [NORTH, SOUTH, ALONE]) {
    fs.rmSync(dirOf(cam), { recursive: true, force: true });
    fs.mkdirSync(dirOf(cam));
    for (let i = 0, first = null; i < 6; i++) { const next = film(dirOf(cam), then + i * 20_000, 20, first); first ??= next; }
  }
  const live = film(dirOf(ALONE), Date.now() - 40_000, 40);
  const growing = setInterval(() => live.grow(4), 4000);
  await pc.start();

  const HERE = `http://127.0.0.1:${PORT.site}`, OWN = "http://192.168.66.20:8080", AGAIN = "multi_20261224-101500", ON = "multi_20261224-120000";
  const seen = (what, ms = 5000) => what.first().waitFor({ timeout: ms }).then(() => true, () => false);
  const button = (page, key) => page.getByRole("button", { name: words(key), exact: true });
  /** A page of the site, once it runs, on a touch screen. At the court website's addresses a stand-in answers, and a game is on. */
  const open = async (to, { lang = "en", size = [1194, 834], who = {}, clock = false, headers = {} } = {}) => {
    const context = await chrome.newContext({ locale: "en-GB", viewport: { width: size[0], height: size[1] }, hasTouch: true, reducedMotion: "reduce", extraHTTPHeaders: headers });
    await context.addCookies([{ name: "padel_lang", value: lang, url: HERE }]);
    const page = await context.newPage();
    page.asked = [];
    page.on("request", (r) => { if (r.isNavigationRequest() || r.headers().rsc || r.method() === "POST") page.asked.push(`${r.method()} ${r.url().replace(HERE, "")}`); });
    await page.route((u) => u.href.startsWith(OWN) || u.href.startsWith(`${HERE}/court/`), (r) => (
      r.request().url().endsWith("/api/score") ? r.fulfill({ json: { phase: "recording", var_court: "court1", id: ON, score: { games: [2, 1], points: ["15", "0"], sets: [], points_played: 9 } } })
        : r.request().url().includes("/api/") ? r.fulfill({ json: {} }) : r.fulfill({ contentType: "text/html", body: "<h1>The court website</h1>" })));
    if (clock) await page.clock.install();
    await page.goto(HERE + door(ticket(who), to));
    await page.waitForFunction(() => Object.keys(document.querySelector(".control-deck button, .ez button, .hm-row, .app-header button") ?? {}).some((k) => k.startsWith("__reactProps")), null, { timeout: 15_000 });
    return page;
  };
  const ready = (page) => until(() => page.evaluate(() => [...document.querySelectorAll("video")].some((v) => v.offsetParent && v.readyState >= 2 && !v.seeking)));
  const clockOf = (page) => page.locator("[data-clock]").innerText().then((s) => s.trim());
  const address = (page) => page.evaluate(() => { const q = new URLSearchParams(location.search); return { at: Number(q.get("at")), paused: q.get("paused"), all: location.search }; });
  /** What of the page a finger can reach: the buttons of the row and of the top line, how much of the screen the pictures have, whether the timeline is there. */
  const look = (page) => page.evaluate(() => {
    const box = (e) => { const r = e.getBoundingClientRect(); return r.width > 1 && r.height > 1 && getComputedStyle(e).visibility !== "hidden" ? r : null; };
    const all = (q) => [...document.querySelectorAll(q)].filter(box);
    const lost = (e) => { const r = box(e), at = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return r.x < 0 || r.y < 0 || r.right > innerWidth || r.bottom > innerHeight || !at || !e.contains(at); };
    const name = (e) => (e.getAttribute("aria-label") || e.innerText).replace(/\s+/g, " ");
    const save = document.querySelector(".control-deck .btn-brand"), nav = document.querySelector("header nav");
    // a word of the menu that runs under what stands beside it; a button narrower than a thumb can find
    const hidden = nav && box(nav) ? all("header nav a").filter((e) => box(e).right > nav.getBoundingClientRect().right + 1) : [];
    const thin = all(".control-deck button").filter((e) => box(e).width < 31.5);
    return { odd: [...hidden, ...thin].map(name), row: all(".control-deck button").length, lost: all(".control-deck button, .rd-top .rd-actions button, .rd-goto").filter(lost).map(name), save: save?.innerText.trim() ?? "", top: all(".rd-top").length, bar: all(".rd-console [role=slider], .rd-rail, .rd-controls .rd-actions").length,
      picture: document.querySelector(".tiles").getBoundingClientRect().height / innerHeight, rows: new Set(all(".control-deck button").map((e) => Math.round((box(e).y + box(e).height / 2) / 12))).size };
  });
  const turn = async (page, w, h) => { await page.setViewportSize({ width: w, height: h }); await page.waitForTimeout(250); return look(page); };
  /** On how many lines a button's words stand. */
  const lines = (what) => what.first().evaluate((e) => { const r = document.createRange(); r.selectNodeContents(e); return new Set([...r.getClientRects()].filter((x) => x.width > 1).map((x) => Math.round((x.y + x.height / 2) / 8))).size; });
  try {
    // ---- a phone: every button on the screen, on its side the picture, and turned back everything as it was
    const paused = `/courts/court1?at=${then + 50_000}&paused=1`;
    for (const lang of ["en", "ru", "az"]) {
      // (in Azerbaijani, whose words are the longest, with one more row: the line that says there is nothing of the moment asked for)
      const page = await open(lang === "az" ? `/courts/court1?at=${then - 300_000}&paused=1` : paused, { lang, size: [390, 844] });
      await ready(page);
      if (lang === "az" && !(await seen(page.locator(".rd-note")))) throw new Error("no line above the pictures");
      if (lang === "ru") {
        const sides = [];
        for (const [w, h] of [[667, 331], [750, 340], [844, 390]]) sides.push(await turn(page, w, h));
        check(sides.every((s) => s.picture > 0.66 && !s.bar && s.top === 1 && s.rows === 1), "on its side: a line, the picture, one row of buttons, no timeline", sides.map((s) => `${Math.round(s.picture * 100)} %, ${s.rows} rows, ${s.bar}`).join(" | "));
        await turn(page, 667, 331);
        await page.locator(".tile-full:visible").first().click();
        const full = [];
        for (const [w, h] of [[667, 331], [844, 390]]) full.push(await turn(page, w, h));
        check(full.every((s) => s.picture > 0.82 && !s.bar && !s.top && s.rows === 1 && !s.lost.length), "and in full screen the picture and that row alone", full.map((s) => `${Math.round(s.picture * 100)} %`).join(", "));
        await page.locator(".tile-full:visible").first().click();
        const upright = await turn(page, 390, 844);
        check(upright.bar > 1 && (await page.evaluate(() => localStorage.getItem("var.timeline"))) === null, "turned upright again the timeline is there, and nothing of it was kept as his wish");
      }
      // (with a moment marked: one more row)
      await page.locator(".control-deck button[aria-label]").filter({ has: page.locator(".lucide-flag") }).click();
      const row = async (s) => (s.lost.length || s.odd.length || s.row < 10 || !s.save ? `${s.row} buttons, "${s.save}", not to be touched: ${s.lost.join(", ")}, too narrow or covered: ${s.odd.join(", ")}` : "");
      await table(`a phone (${lang}): every button of the row can be touched, and Save has a word`, [[375, 553], [360, 640], [390, 664], [412, 732], [430, 739], [440, 760], [480, 760], [540, 800], [390, 844], [480, 920], [673, 720], [701, 760], [841, 590], [829, 610], [841, 640], [640, 360], [667, 331], [750, 340], [844, 390]], async (w, h) => [`${w} x ${h}`, await row(await turn(page, w, h))]);
      // (Russian "Отметить" stood up to 13 px over the edges of its button on an iPad held upright)
      const over = () => page.evaluate(() => [...document.querySelectorAll(".control-deck button")].filter((e) => e.getBoundingClientRect().width > 1).map((e) => {
        const r = document.createRange(); r.selectNodeContents(e);
        const q = [...r.getClientRects()].filter((x) => x.width > 1), b = e.getBoundingClientRect();
        return q.length && (Math.min(...q.map((x) => x.left)) < b.left - 0.5 || Math.max(...q.map((x) => x.right)) > b.right + 0.5) ? (e.getAttribute("aria-label") || e.innerText).replace(/\s+/g, " ") : "";
      }).filter(Boolean).join(", "));
      await table(`a tablet (${lang}): every word stays inside its button`, [[673, 841], [744, 1026], [768, 954], [820, 1106], [841, 640], [1024, 690]], async (w, h) => { await turn(page, w, h); return [`${w} x ${h}`, await over()]; });
      await turn(page, 390, 664);
      const rail = await lines(page.locator(".rd-goto"));
      await page.locator(".rd-goto").click();
      const inside = await lines(page.locator(".rd-dialog form button", { hasText: words("rd.go", lang) }));
      check(rail === 1 && inside === 1, `"${words("rd.goTime", lang)}" and the button in its window stand on one line`, `${rail}, ${inside}`);
      await page.keyboard.press("Escape");
      await page.context().close();
    }

    // ---- turned, or the keyboard open, while something lies there or a finger holds the timeline
    const his = await open(paused, { size: [390, 844] });
    await ready(his);
    await his.evaluate(() => { window.mine = true; });
    const backTo = async (what) => { await his.goBack({ waitUntil: "commit" }).catch(() => {}); await what.waitFor({ state: "detached", timeout: 3000 }).catch(() => {}); return what.count(); };
    for (const [name, opens, what, sizes] of [["the score", ".cs-chip", ".cs-sheet", [[844, 390], [390, 844]]], [`"${words("rd.goTime")}"`, ".rd-goto", ".rd-dialog[open]", [[390, 380], [1180, 420], [390, 844]]]]) {
      const over = his.locator(what), n = [];
      await his.locator(opens).first().click({ timeout: 8000 }).catch(() => {});
      n.push(await over.count());
      for (const [w, h] of sizes) { await turn(his, w, h); n.push(await over.count()); }
      n.push(await backTo(over));
      check(n.slice(0, -1).every((x) => x === 1) && n.at(-1) === 0 && (await his.evaluate(() => window.mine === true).catch(() => false)), `${name} stays open when the page changes its shape, and Back closes it`, n.join(" "));
    }
    for (const [name, what] of [["the bar", ".rd-rail input[type=range]"], ["the strip", ".rd-controls [role=slider]"]]) {
      await his.setViewportSize({ width: 390, height: 844 });
      await his.goto(`${HERE}/courts/court1?at=${then + 30_000}`);
      await ready(his);
      const b = await his.locator(what).first().boundingBox();
      await his.mouse.move(b.x + b.width * 0.7, b.y + b.height / 2);
      await his.mouse.down();
      await his.mouse.move(b.x + b.width * 0.4, b.y + b.height / 2, { steps: 5 });
      await turn(his, 844, 390);
      await his.mouse.up();
      await ready(his);
      const runs = async () => { const c = await clockOf(his); return until(async () => (await clockOf(his)) !== c, 2500); };
      const ran = (await runs()) || (await his.locator(".play-btn").click().then(runs));
      check(!!ran, `the phone is turned while a finger holds ${name}: Play works afterwards`);
    }
    // a browser that cannot read the scripts (Safari before 16.4): said, not "Loading…" for ever
    const old = [await his.locator("#too-old").isVisible()];
    await his.route((u) => u.pathname.startsWith("/courts/"), async (r) => { const a = await r.fetch(); await r.fulfill({ response: a, body: (await a.text()).replace("class A{static{}}window", "class A{static{}window") }); });
    await his.goto(`${HERE}${paused}`);
    old.push(await his.locator("#too-old").isVisible());
    check(old.join() === "false,true", "a browser too old for the page's scripts: the page says so, and only there", old.join());
    await his.context().close();

    // ---- one camera
    const tabs = (page) => page.locator(".rd-tabs button").allInnerTexts().then((a) => a.map((x) => x.trim()).join(" | "));
    let page = await open(`/courts/court2?at=${then + 50_000}&paused=1`);
    await ready(page);
    const one = `${await tabs(page)}, ${await page.locator(".rd-extras").count()} lists`;
    const zoomed = () => page.evaluate(() => document.querySelector("video").getBoundingClientRect().width / document.querySelector(".tile").getBoundingClientRect().width), near = [await zoomed()];
    await page.locator(".zoom-btn:visible").last().click(); await page.waitForTimeout(400); near.push(await zoomed());
    check(one === ", 0 lists" && near[1] > near[0] * 1.4, "one camera: no views, no list, no Align; + on the picture brings it closer", `${one}, ${near.map((x) => x.toFixed(2)).join()}`);
    await page.goto(`${HERE}${paused}`);
    await ready(page);
    {
      const two = await tabs(page), angles = page.locator(".rd-extras select"), offered = await angles.locator("option:enabled").allInnerTexts(), shown = async () => page.locator("video:visible").count(), seenNow = [await shown()];
      // (a camera without a recording stands in the list too, and cannot be chosen)
      await angles.selectOption({ label: offered.at(-1) }); await page.waitForTimeout(400); seenNow.push(await shown());
      await angles.selectOption({ index: 0 }); await page.waitForTimeout(400); seenNow.push(await shown());
      check(/^All \d \| 3D \| /.test(two) && two.split(" | ").length === 3 && (await seen(button(page, "rc.align"))) && offered[0] === words(seenNow[0] > 2 ? "rc.allCams" : "rc.bothCams") && seenNow[1] === 1 && seenNow[2] === seenNow[0], "several: All, the 3D and the statistics; one camera, and all of them again, from the list", `${two}; ${offered.join(" / ")}; ${seenNow.join()} pictures`);
    }

    // ---- the phone's Back
    await page.goto(`${HERE}/courts`);
    await page.goto(`${HERE}${paused}`);
    await ready(page);
    await page.evaluate(() => { document.querySelector("video").mine = true; });
    const same = () => page.evaluate(() => location.pathname === "/courts/court1" && document.querySelector("video")?.mine === true);
    const sheet = page.locator(".sheet-backdrop"), large = page.locator(".rd-console.fixed");
    const back = async (what) => { await what.page().goBack({ waitUntil: "commit" }).catch(() => {}); await what.first().waitFor({ state: "detached", timeout: 3000 }).catch(() => {}); return what.count(); };
    page.asked.length = 0;
    const loads = () => page.asked.filter((x) => !x.endsWith("/api/calls/3d")); // (the 3D of a picture that stands, made ahead: a quiet wish)
    await page.locator(".tile-full:visible").first().click();
    const wide = await seen(large);
    await button(page, "c.save").click();
    const both = wide && (await seen(sheet));
    const [first, stays, second] = [await back(sheet), await large.count(), await back(large)];
    check(both && first === 0 && stays === 1 && second === 0 && (await same()) && !loads().length, "Back takes away the save sheet, then the full screen; the page and its pictures stay, nothing is loaded again", loads().join(" "));
    const calls = page.locator(".rd-sheet"), solid = page.locator(".rd-analysis");
    await page.getByRole("button", { name: words("rc.calls"), exact: true }).first().click();
    const listed = await seen(calls), unlisted = await back(calls);
    await page.getByRole("button", { name: "3D", exact: true }).first().click();
    const modelled = await seen(solid), flat = await back(solid);
    check(listed && unlisted === 0 && modelled && flat === 0 && (await same()), "the list of calls too, and 3D", [listed, unlisted, modelled, flat].join(" "));
    await button(page, "c.save").click();
    await seen(sheet);
    await button(page, "c.cancel").first().click();
    await sheet.waitFor({ state: "detached", timeout: 3000 }).catch(() => {});
    await page.waitForTimeout(300);
    await page.goBack({ waitUntil: "commit" });
    check(await until(async () => new URL(page.url()).pathname === "/courts", 5000), "closed by its own button, the next Back leaves the page", new URL(page.url()).pathname);
    // (a link of the menu to the page he is on: a new entry in the history that is not one of the page's own)
    await page.goto(`${HERE}${paused}`);
    await ready(page);
    for (const again of [false, true]) {
      if (again) { await page.locator("header a", { hasText: words("nav.replay") }).first().click(); await page.waitForTimeout(1000); }
      await button(page, "c.save").click();
      await seen(sheet);
      if (!again) await button(page, "c.cancel").first().click();
      await page.waitForTimeout(300);
    }
    check((await back(sheet)) === 0 && (await page.evaluate(() => location.pathname)) === "/courts/court1", "and after the menu's own Replay, tapped on this page, the first Back closes the sheet", await page.evaluate(() => location.pathname));
    await page.goto(`${HERE}/courts`);
    await page.goto(`${HERE}${paused}`);
    await ready(page);
    await page.locator(".tile-full:visible").first().click();
    await seen(large);
    await page.reload();
    await ready(page);
    await page.goBack({ waitUntil: "commit" });
    check(await until(async () => new URL(page.url()).pathname === "/courts", 5000), "and so it does when the page was loaded again with a picture in full screen", new URL(page.url()).pathname);

    // (outside the club the two cameras somebody chooses stand in the address, and Back must not bring the older one back:
    // a full screen that was closed by its button has left an entry with it behind)
    const away = await open(`/courts/court1?at=${then + 30_000}&paused=1`, { headers: FROM_OUTSIDE });
    await ready(away);
    await away.evaluate(() => { window.mine = true; });
    const names = async () => (await away.locator(".cam-name:visible").allInnerTexts()).join(" + ");
    const list = away.locator(".cam-sheet"), whole = away.locator(".rd-console.fixed"), had = await names();
    const gone = (what) => what.waitFor({ state: "detached", timeout: 3000 }).catch(() => {}).then(() => away.waitForTimeout(500));
    await away.locator(".tile-full:visible").first().click();
    await seen(whole);
    await away.locator(".tile-full:visible").first().click();
    await gone(whole);
    await away.locator(".cam-open:visible").first().click();
    const opened = await seen(list);
    await list.locator(".cam-still").first().click(); // (only cameras with a recording are offered: here both are shown, and a tap takes one away)
    await until(async () => (await names()) !== had, 5000);
    const chose = await names();
    await away.goBack({ waitUntil: "commit" }).catch(() => {});
    await gone(list);
    const noList = [await list.count(), await names()];
    await away.locator(".tile-full:visible").first().click({ timeout: 3000 }).catch(() => {});
    await seen(whole);
    await away.goBack({ waitUntil: "commit" }).catch(() => {});
    await gone(whole);
    const noWhole = [await whole.count(), await names()], stayedThere = await away.evaluate(() => window.mine === true).catch(() => false);
    check(opened && chose !== had && [noList, noWhole].every(([n, now]) => n === 0 && now === chose) && stayedThere, "outside the club Back closes the list of cameras, and full screen: the cameras chosen there stay",
      `${had} | chosen: ${chose} | the list closed: ${noList[1]} | full screen closed: ${noWhole[1]} | ${stayedThere ? "the same page" : "another page"}`);
    await away.context().close();

    // ---- the moment is in the address
    await page.goto(`${HERE}/courts/court2`);
    await ready(page);
    await page.locator(".play-btn").click();
    if (!(await until(() => address(page).then((a) => a.paused === "1"), 4000))) await page.locator(".play-btn").click(); // (it was not playing yet)
    let a = await until(() => address(page).then((x) => x.paused === "1" && x), 4000);
    const [stood, shown] = [a?.at ?? 0, await clockOf(page)];
    const hms = (ms) => new Date(ms).toTimeString().slice(0, 8);
    check(a && shown.startsWith(hms(stood)), "paused: the address has the moment on screen", `${shown} ${a?.all}`);
    await page.reload();
    await ready(page);
    check(!!(await until(async () => (await clockOf(page)) === shown, 5000)), "loaded again: the same picture", await clockOf(page));
    await page.locator('.deck-nudge[title="' + words("rc.back10") + '"]').click();
    a = await until(() => address(page).then((x) => Math.abs(x.at - stood + 10_000) < 1500 && x), 4000);
    check(!!a && a.paused === "1", "a jump: the address follows", a ? `${stood - a.at} ms back` : (await address(page)).all);
    await page.locator(".cg-speeds button", { hasText: "2×" }).first().click();
    await page.locator(".play-btn").click();
    // (the timeline's 30 s stand still while the playhead walks along them: its strip of pictures can come to be loaded)
    const line = () => page.evaluate(() => { const s = document.querySelector(".rd-controls [role=slider]"); return { from: s.closest(".space-y-1").querySelector("span.tabular-nums").textContent, now: Number(s.getAttribute("aria-valuenow")) }; });
    const bar = page.locator(".rd-controls [role=slider]"), off = !(await bar.count()), seenAt = [];
    if (off) await page.locator(".timeline-btn").click();
    await seen(bar);
    for (let i = 0; i < 12; i++) { seenAt.push(await line()); await page.waitForTimeout(250); }
    const [views, walked] = [new Set(seenAt.map((x) => x.from)).size, seenAt.at(-1).now - seenAt[0].now];
    check(views <= 2 && walked > 2500, "while it plays, the timeline stands and the playhead walks along it", `${views} view(s) in ${walked} ms: ${[...new Set(seenAt.map((x) => x.from))].join(", ")}`);
    if (off) await page.locator(".timeline-btn").click();
    a = await until(() => address(page).then((x) => stood && x.at > stood - 2000 && x), 12_000);
    check(!!a && a.paused === null, "and while it plays, every ten seconds of it", (await address(page)).all);
    await button(page, "c.live").click();
    a = await until(() => address(page).then((x) => !x.at && x), 8000);
    check(!!a, "live: nothing to keep", (await address(page)).all);

    // ---- signed out: at once to the way in, with the moment, and without a word about it on the page
    await page.goto(`${HERE}${paused}`);
    await ready(page);
    await until(() => address(page).then((x) => x.at === then + 50_000), 4000);
    const red = page.evaluate(() => new Promise((said) => { new MutationObserver(() => { const e = document.querySelector(".alert"); if (e) said(e.innerText); }).observe(document.body, { childList: true, subtree: true }); setTimeout(() => said(""), 15_000); })).catch(() => "");
    await page.context().clearCookies({ name: PLAIN });
    const out = await until(() => (new URL(page.url()).pathname === "/court/go/replay" ? page.url() : null), 15_000);
    check(!!out && new URL(new URL(out).searchParams.get("to"), HERE).searchParams.get("at") === String(then + 50_000) && (await red) === "", "the session is over: the way in, and from there back to this moment", out ?? `${page.url()} "${await red}"`);
    await page.context().close();

    // ---- somebody who came from the court website's own address
    const nav = (p) => p.locator("header a[href*='#/']").evaluateAll((all) => [...new Set(all.map((e) => e.getAttribute("href").split("/#/")[0]))].join(" "));
    for (const [home, want] of [[OWN, OWN], [undefined, "/court"]]) {
      const his = await open("/courts/court1", { who: { home } });
      const links = await nav(his);
      await his.getByRole("button", { name: words("menu.you").replace("{name}", "Leyla") }).first().click();
      await his.locator(".hm-row", { hasText: words("hdr.signOut") }).click();
      his.asked.length = 0;
      await his.locator("form button[type=submit]", { hasText: words("hdr.signOut") }).click();
      const end = await until(() => ((home ? his.url() === `${OWN}/#/logout` : /^\/court\/?$/.test(new URL(his.url()).pathname)) ? his.url() : null), 5000);
      check(links === want && !!end && his.asked.some((x) => x.startsWith("POST /logout")), `the menu and "Sign out" lead to the court website ${home ? "where he has it open" : "at this address"}`, `${links} | ${his.asked.join(" ")}`);
      await his.context().close();
    }

    // ---- the court's touch screen
    const screen = (query, more = {}) => open(`/courts/court1${query}`, { who: { sub: "device:x", name: "Court tablet", role: "screen", court: "court1", home: OWN }, ...more });
    const way = (p) => p.locator(".screen-back").getAttribute("href");
    await table("the court's screen: its way back", [[`?game=${AGAIN}&at=${then + 50_000}&paused=1`, `game/${AGAIN}`], [`?at=${then + 50_000}&paused=1`, "live"], ["?game=multi_x&paused=1", "live"], ["?game=../../x&paused=1", "live"]], async (query, to) => {
      const p = await screen(query);
      const href = await way(p);
      await p.context().close();
      return [query, href === `${OWN}/#/${to}` ? "" : href];
    });
    const tablet = await screen(`?game=${AGAIN}&at=${then + 50_000}&paused=1`);
    await ready(tablet);
    const forGood = (p) => p.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("var.")).join());
    const on = (p) => p.locator('.ez-key[aria-pressed="true"]').count();
    const before = await on(tablet);
    await tablet.locator(".ez-drawings").click();
    await tablet.locator(".ez-pen").click();
    await tablet.waitForTimeout(400);
    const [changed, kept] = [await on(tablet), await forGood(tablet)];
    await tablet.reload();
    await ready(tablet);
    await tablet.waitForTimeout(400);
    const again = await on(tablet), others = await tablet.locator(".ez-more, .ez-less, .timeline-btn").count();
    check(kept === "" && before === 0 && changed === 2 && again === 0 && others === 0, "what somebody switched on there is not for the next one, and there is no other page behind this one",
      `on: ${before} | pressed ${changed} | loaded again ${again} | for good: ${kept || "nothing"} | ways to another page: ${others}`);
    // (the code of a clip that is saved there lies over the page like the sheet did)
    const code = tablet.locator(".qr-over");
    await tablet.locator(".ez-play").click();
    await tablet.locator(".ez-save").click();
    const lay = await code.waitFor({ timeout: 25_000 }).then(() => true, () => false);
    await tablet.evaluate(() => { window.mine = true; }); // (the page before this one has the same path)
    await tablet.goBack({ waitUntil: "commit" }).catch(() => {});
    await code.waitFor({ state: "detached", timeout: 3000 }).catch(() => {});
    await tablet.waitForTimeout(500);
    const stayed = await tablet.evaluate(() => window.mine === true).catch(() => false);
    check(lay && !(await code.count()) && stayed, "Back takes away the code of a clip saved there, and the page stays",
      `${lay ? "it lay there" : "no code came"}, ${await code.count()} left, ${stayed ? "the same page" : "another page"}`);
    await tablet.context().close();
    // (on the court whose camera goes on)
    const goesOn = await open(`/courts/court2?at=${then + 50_000}&paused=1`, { who: { sub: "device:y", name: "Court tablet", role: "screen", court: "court2", home: OWN } });
    await ready(goesOn);
    const live = () => goesOn.locator(".ez-live").getAttribute("aria-pressed"), was = await live();
    await goesOn.locator(".ez-live").click();
    const now = await until(async () => (await live()) === "true" && !(await address(goesOn)).at, 15_000);
    await goesOn.locator(".ez-jump").first().click();
    const then10 = await until(async () => (await live()) === "false", 5000);
    check(was === "false" && !!now && !!then10, '"Live" under the picture leads to the newest one and says so, and ten seconds back it does not', `${was}, ${now}, ${then10}`);
    await goesOn.context().close();
    const film15 = await screen(`?game=${AGAIN}&at=${then + 1000}`, { clock: true });
    await ready(film15);
    const plays = await until(() => film15.locator("[data-plays]").count(), 8000);
    const asked = () => film15.asked.filter((x) => x.includes(OWN) || x.includes("192.168")).length;
    await film15.clock.fastForward(600_000);
    await film15.clock.runFor(1000);
    const ten = [asked(), await film15.locator(".screen-left").count()];
    await film15.clock.fastForward(285_000);
    await film15.clock.runFor(1000);
    const fifteen = await film15.locator(".screen-left").count();
    await film15.locator(".ez-play").click(); // (a touch, and it stands still)
    await film15.clock.runFor(1000);
    await film15.clock.fastForward(165_000);
    await film15.clock.runFor(1000);
    const counts = await film15.locator(".screen-left").count();
    await film15.clock.fastForward(20_000);
    const went = await until(() => film15.url() === `${OWN}/#/game/${AGAIN}`, 6000);
    check(!!plays && ten.join() === "0,0" && fifteen === 1 && counts === 1 && !!went, "it stays a quarter of an hour while a recording plays, and three minutes once it stands still", `playing ${plays}, after ten minutes ${ten}, before fifteen ${fifteen}, counts ${counts}, ${film15.url()}`);
    await film15.context().close();

    // ---- on our own server, with its own sign-in page, a session that is over does the same
    await pc.stop();
    await pc.start({ COURT_TICKET_SECRET: undefined });
    const ours = await (await chrome.newContext({ locale: "en-GB" })).newPage();
    for (const [name, value] of Object.entries(await minted({ id: "1", sub: "1", name: "Ref", role: "staff" }))) await ours.context().addCookies([{ name, value, url: HERE, httpOnly: true }]);
    await ours.goto(`${HERE}${paused}`);
    await ready(ours);
    await ours.context().clearCookies({ name: PLAIN });
    const asks = await until(() => (new URL(ours.url()).pathname === "/login" ? new URL(ours.url()).searchParams.get("callbackUrl") : null), 15_000);
    check(asks === paused, "on our own server too: its sign-in page, and from there back to this moment", asks ?? ours.url());
  } finally {
    clearInterval(growing);
    await chrome.close();
    await pc.stop();
  }
}

/** The standing touch screen at the court (21.5", Full HD, upright: 720 x 1280 to the page; components/upright-replay.css): with one,
 *  two, four and six cameras, with a game's calls and points and without, in the three languages. SHOTS=<folder> keeps the pictures. */
async function standingScreen() {
  const chrome = await aChrome();
  if (!chrome) return;
  const HERE = `http://127.0.0.1:${PORT.site}`, OWN = "http://192.168.66.20:8080", SIZES = [[720, 1280], [720, 1152], [1080, 1920]];
  const cams = (n, court) => ["north", "south", "cam3", "cam4", "cam5", "cam6"].slice(0, n).map((c) => ({ path: `${court}-${c}`, label: { north: "North end", south: "South end" }[c] ?? `Camera ${c.slice(3)}`, fps: 25, group: "var" }));
  const courts = [1, 2, 4, 6].map((n, i) => ({ slug: `court1${i + 1}`, name: `Kort ${i + 1}`, club: "Test", retentionHours: 4, cameras: cams(n, `court1${i + 1}`) }));
  const pc = computer("standing", {}, {});
  fs.writeFileSync(pc.at("courts.json"), JSON.stringify({ courts }));
  const then = Math.floor(Date.now() / 1000) * 1000 - 600_000;
  for (const cam of courts.flatMap((c) => c.cameras)) {
    fs.mkdirSync(pc.at("recordings", cam.path), { recursive: true });
    for (let i = 0, first = null; i < 6; i++) { const next = film(pc.at("recordings", cam.path), then + i * 20_000, 20, first); first ??= next; }
  }
  await pc.start();
  // a game of eight points on the court with two cameras
  const cam = "court12-north", marks = [];
  for (let i = 0; i < 8; i++) {
    const t = then + 8_000 + i * 13_000, side = (i % 2) + 1, kind = i % 3 === 2 ? "double" : "wall";
    marks.push({ type: "call", t: t - 4_000, cam, key: `${side}:in${i}`, side, call: "IN", kind: "in", how: "single", by: null, corrected: false },
      { type: "call", t, cam, key: `${side}:${i}`, side, call: "OUT", kind, how: "agree", by: cam, corrected: false },
      { type: "point", t, cam, n: i + 1, team: i % 2 ? "B" : "A", team_name: i % 2 ? "Blues" : "Reds", why: kind === "double" ? "double bounce" : "out", kind, side, key: `${side}:${i}`, score: ["15-0", "15-15", "30-15", "30-30", "40-30", "GAME 1-0", "0-15", "15-15"][i], ended: i === 5 ? "game" : null });
  }
  const put = await fetch(`${HERE}/api/overlay/agent/marks/court12/multi_20261225-101500`, { method: "PUT", headers: { Authorization: `Bearer ${AGENT}`, "Content-Type": "application/json" }, body: JSON.stringify({ run: "multi_20261225-101500", sides: { 1: "n", 2: "south" }, marks }) });
  if (!put.ok) throw new Error(`the game was not taken: ${put.status} ${await put.text()}`);
  /** What is wrong with the page as it stands: something beside or under the screen, words over their button's edge or cut, a key too small
   *  for a finger, letters too small to read. And how large the picture is. */
  const look = (page) => page.evaluate(() => {
    const u = innerWidth / 720, box = (e) => { const r = e.getBoundingClientRect(); return r.width > 1 && r.height > 1 && getComputedStyle(e).visibility !== "hidden" ? r : null; };
    const all = (q) => [...document.querySelectorAll(q)].filter(box), name = (e) => (e.getAttribute("aria-label") || e.innerText || e.className).toString().replace(/\s+/g, " ").trim().slice(0, 24), odd = new Set();
    const de = document.documentElement, con = document.querySelector(".rd-console");
    if (de.scrollWidth > innerWidth + 1 || con.scrollWidth > con.clientWidth + 1) odd.add("the page slides sideways");
    const stats = con.querySelector(".rd-stats");
    if (stats && Math.max(...[...stats.children].map((e) => e.getBoundingClientRect().right)) > innerWidth) odd.add("the statistics line goes on behind the edge");
    if (con.scrollHeight > con.clientHeight + 1) odd.add(`the page is ${con.scrollHeight - con.clientHeight} too high`);
    const inStrip = (e) => { for (let p = e; p && p !== con; p = p.parentElement) { const c = getComputedStyle(p); if ((["auto", "scroll"].includes(c.overflowX) && p.scrollWidth > p.clientWidth + 1) || (["auto", "scroll"].includes(c.overflowY) && p.scrollHeight > p.clientHeight + 1)) return true; } return false; };
    for (const e of all(".rd-console button, .rd-console select, .rd-console a")) {
      const r = box(e), t = document.createRange(); t.selectNodeContents(e);
      const w = [...t.getClientRects()].filter((x) => x.width > 1 && x.height > 1);
      if (e.closest(".c3d")) continue;
      if (!inStrip(e) && (r.x < -0.5 || r.right > innerWidth + 0.5 || r.bottom > innerHeight + 0.5)) odd.add(`off the screen: ${name(e)}`);
      if (w.length && e.tagName !== "SELECT" && (Math.min(...w.map((x) => x.left)) < r.left - 0.5 || Math.max(...w.map((x) => x.right)) > r.right + 0.5) && !e.querySelector(".truncate")) odd.add(`over its edge: ${name(e)}`);
      if (r.height < 47 * u) odd.add(`low (${Math.round(r.height / u)}): ${name(e)}`);
    }
    const w = document.createTreeWalker(con, NodeFilter.SHOW_TEXT);
    for (let n = w.nextNode(); n; n = w.nextNode()) {
      const e = n.parentElement, size = parseFloat(getComputedStyle(e).fontSize) / u;
      if (n.data.trim() && box(e) && size > 0 && size < 14.9 && !e.closest(".c3d, [aria-hidden=true]")) odd.add(`letters of ${Math.round(size * 10) / 10}: ${n.data.trim().slice(0, 20)}`);
    }
    const tiles = all(".rd-console .tile").map(box), pane = all(".rd-analysis").map(box)[0];
    return { odd: [...odd], n: tiles.length, wide: tiles[0]?.width / innerWidth, ratio: tiles[0]?.width / tiles[0]?.height, empty: Math.round((innerHeight - Math.max(...all(".control-deck button, .ez button").map((e) => box(e).bottom))) / u), says: all(".rd-note").length > 0, pane: pane ? Math.round(pane.height / u) : 0 };
  });
  const keep = process.env.SHOTS, shot = async (page, name) => { if (keep) { fs.mkdirSync(keep, { recursive: true }); await page.screenshot({ path: path.join(keep, `${name}.png`) }); } };
  try {
    await Promise.all(["az", "ru", "en"].map(async (lang) => {
      const context = await chrome.newContext({ locale: "en-GB", viewport: { width: 720, height: 1280 }, deviceScaleFactor: 1.5, hasTouch: true, reducedMotion: "reduce" });
      await context.addCookies([{ name: "padel_lang", value: lang, url: HERE }]);
      const page = await context.newPage();
      await page.route((u) => u.href.startsWith(`${HERE}/court/`) || u.href.startsWith(OWN), (r) => (r.request().url().endsWith("/api/score") ? r.fulfill({ json: { phase: "recording", var_court: "court12", id: "multi_20261225-101500", score: { games: [2, 1], points: ["15", "0"], sets: [], points_played: 9 } } }) : r.fulfill({ json: {} })));
      const go = async (court, who = {}) => { await page.goto(HERE + door(ticket(who), `/courts/${court}?at=${then + 62_000}&paused=1`)); await page.waitForFunction(() => [...document.querySelectorAll("video")].some((v) => v.offsetParent && v.readyState >= 2 && !v.seeking), null, { timeout: 20_000 }); await page.waitForTimeout(500); };
      const tried = async (what, want) => {
        const wrong = [];
        for (const [w, h] of SIZES) {
          await page.setViewportSize({ width: w, height: h }); await page.waitForTimeout(350);
          const s = await look(page), why = [...s.odd, ...want(s, h / w)]; await shot(page, `${what.replace(/\W+/g, "_")}_${lang}_${w}x${h}`);
          if (why.length) wrong.push(`${w}x${h}: ${why.slice(0, 8).join("; ")}`);
        }
        check(!wrong.length, `the standing screen (${lang}), ${what}`, wrong.join(" | "));
      };
      // (the cameras here stopped ten minutes ago: the line that says so takes its height from the picture)
      const whole = (s, tall) => [...(s.wide > 0.985 && s.ratio > 1.7 && s.ratio < (tall < 1.7 ? 2.05 : 1.9) + (s.says ? 0.2 : 0) ? [] : [`the picture is ${Math.round(s.wide * 100)} % wide, ${s.ratio.toFixed(2)} : 1`]), ...(s.empty <= 24 ? [] : [`${s.empty} empty below the keys`])];
      await go("court11");
      await tried("one camera", whole);
      await page.locator(".tile-full:visible").first().click(); await page.waitForTimeout(300);
      await tried("one camera in full screen", whole);
      await page.locator(".tile-full:visible").first().click();
      await go("court12");
      await tried("two cameras, a game", (s, tall) => [...(s.n === 2 && s.ratio < (tall < 1.7 ? 2.8 : 2.2) ? [] : [`${s.n} pictures, ${s.ratio?.toFixed(2)} : 1`]), ...(s.empty <= 24 ? [] : [`${s.empty} empty`])]);
      await page.locator(".rd-extras select").selectOption({ index: 1 }); await page.waitForTimeout(300);
      await tried("one of two cameras, a game", whole);
      await page.locator(".rd-actions button").filter({ hasText: words("rc.calls", lang) }).first().click(); await page.waitForTimeout(300);
      const listed = await page.locator(".rd-sheet li").count();
      await tried("the list of calls", () => (listed >= 16 ? [] : [`${listed} calls`]));
      await page.locator(".rd-sheet-close").click();
      await page.locator(".rd-tabs button", { hasText: words("rc.stats", lang) }).first().click(); await page.waitForTimeout(300);
      await tried("the statistics line", () => []);
      await page.locator(".rd-tabs button", { hasText: words("rc.stats", lang) }).first().click();
      await page.locator(".rd-tabs button", { hasText: "3D" }).first().click(); await page.waitForTimeout(500);
      await tried("the 3D beside the picture", (s, tall) => (s.pane >= (tall < 1.7 ? 220 : 250) ? [] : [`the 3D is ${s.pane} high`]));
      const finger = async (what, press, lies) => {
        await page.locator(press).first().click(); await page.locator(lies).waitFor({ timeout: 4000 }).catch(() => {}); await page.waitForTimeout(350); await shot(page, `${what.replace(/\W+/g, "_")}_${lang}`);
        const small = await page.locator(`${lies} :is(button,a,input,select,textarea):visible`).evaluateAll((a) => a.filter((e) => { const r = e.getBoundingClientRect(); return !["checkbox", "radio"].includes(e.type) && (r.height < 47 || r.right > innerWidth || r.bottom > innerHeight); }).map((e) => `${(e.getAttribute("aria-label") || e.innerText || e.name || e.type).slice(0, 20)} ${Math.round(e.getBoundingClientRect().height)}`));
        const words = await page.locator(lies).first().evaluate((d) => { const w = document.createTreeWalker(d, NodeFilter.SHOW_TEXT), out = []; for (let n = w.nextNode(); n; n = w.nextNode()) { const e = n.parentElement, z = parseFloat(getComputedStyle(e).fontSize); if (n.data.trim() && e.getClientRects().length && z > 0 && z < 15.9) out.push(`letters of ${z}: ${n.data.trim().slice(0, 20)}`); } return out; }).catch(() => []);
        check((await page.locator(lies).count()) > 0 && !small.length && !words.length, `the standing screen (${lang}), ${what}: large enough for a finger and an eye`, [...small, ...words].join(", "));
        await page.keyboard.press("Escape"); await page.waitForTimeout(300);
      };
      await page.setViewportSize({ width: 720, height: 1280 }); await page.waitForTimeout(300);
      await finger("the window with the score", ".rd-actions .cs-chip", ".cs-sheet");
      await finger("the window for a time", ".rd-goto", ".rd-dialog[open]");
      await finger("the window for a clip", ".control-deck .btn-brand", ".sheet-backdrop");
      await go("court13");
      await tried("four cameras", (s, tall) => (s.n === 4 && s.ratio > 1.7 && s.ratio < (tall < 1.7 ? 2.05 : 1.9) && s.empty <= 24 ? [] : [`${s.n} pictures, ${s.ratio.toFixed(2)} : 1, ${s.empty} empty`]));
      await go("court14");
      await tried("six cameras", (s, tall) => (s.n === 6 && s.ratio > 1.7 && s.ratio < (tall < 1.7 ? 2.2 : 1.9) && s.empty <= 24 ? [] : [`${s.n} pictures, ${s.ratio.toFixed(2)} : 1, ${s.empty} empty`]));
      // the court's own locked screen: its one page, with the players' keys
      await context.clearCookies({ name: PLAIN });
      const locked = (court) => ({ sub: "device:x", name: "Court screen", role: "screen", court, home: OWN });
      await go("court11", locked("court11"));
      await tried("one camera on the locked screen", whole);
      check((await page.locator(".screen-back:visible").count()) === 1, `the standing screen (${lang}), locked: the way back to the game is in sight`);
      await context.clearCookies({ name: PLAIN });
      await go("court12", locked("court12"));
      await tried("two cameras and a game on the locked screen", (s, tall) => (s.n === 2 && s.ratio < (tall < 1.7 ? 2.9 : 2.3) && s.empty <= 24 ? [] : [`${s.n} pictures, ${s.ratio.toFixed(2)} : 1, ${s.empty} empty`]));
      for (const [court, n] of [["court13", 4], ["court14", 6]]) {
        await context.clearCookies({ name: PLAIN });
        await go(court, locked(court));
        await tried(`${n} cameras on the locked screen`, (s) => (s.n === n && s.empty <= 24 ? [] : [`${s.n} pictures, ${s.empty} empty`]));
      }
      await context.close();
    }));
  } finally {
    await chrome.close();
    await pc.stop();
  }
}

/** The players' keys (components/easy-deck.tsx): on a phone and on the court's own screen, with the points somebody touched there; while the picture
 *  stands some of them are steps; the line under the pictures is the whole game. On a phone "More tools" is the whole deck, and one touch leads back; the
 *  court's screen has no other page. A tablet and a computer have the whole deck from the start. SHOTS=<folder> keeps the pictures. */
async function fiveKeys() {
  const chrome = await plainChrome();
  if (!chrome) return;
  const pc = computer("five", {}, {}), lines = computer("lines", {}, {});
  const CAM = "court1-north";
  /** The only court of this computer: these cameras, and two minutes they recorded ten minutes ago (from when, ms). */
  const begins = (on, slug, cams) => {
    fs.writeFileSync(on.at("courts.json"), JSON.stringify({ courts: [{ slug, name: "Kort 1", club: "Test", retentionHours: 4, cameras: cams.map((c) => (/-det-/.test(c) ? { path: c, label: `Line camera ${c.at(-1)}`, fps: 25, group: "detector" } : { path: c, label: c.endsWith("south") ? "South end" : "North end", fps: 25, group: "var" })) }] }));
    const from = Math.floor(Date.now() / 1000) * 1000 - 600_000;
    for (const cam of cams) {
      fs.rmSync(on.at("recordings", cam), { recursive: true, force: true });
      fs.mkdirSync(on.at("recordings", cam));
      for (let i = 0, first = null; i < 6; i++) { const next = film(on.at("recordings", cam), from + i * 20_000, 20, first); first ??= next; }
    }
    return from;
  };
  const then = begins(pc, "court1", [CAM]);
  await pc.start();
  const HERE = `http://127.0.0.1:${PORT.site}`, OWN = "http://192.168.66.20:8080", GAME = "multi_20261227-101500";
  // touched 40, 70 and 78 s after the recording began: the last rally cannot have begun before 60
  const point = (n, s, team, points, more = {}) => ({ n, id: `tap:${n}`, t: (then + s * 1000) / 1000, team, ended: null, after: { sets: [], games: [0, 0], points }, ...more });
  const POINTS = { game: GAME, running: true, t_go: then / 1000 + 5, replay: { page: `${HERE}/courts/court1` }, points: [point(1, 40, "A", ["15", "0"]), point(2, 70, "B", ["15", "15"]), point(3, 78, "A", ["30", "15"])] };
  const SCREEN = { sub: "device:x", name: "Court screen", role: "screen", court: "court1", home: OWN }, keep = process.env.SHOTS;
  const open = async (to, { lang = "en", size, who = {} }) => {
    const context = await chrome.newContext({ locale: "en-GB", viewport: { width: size[0], height: size[1] }, hasTouch: true, reducedMotion: "reduce" });
    await context.addCookies([{ name: "padel_lang", value: lang, url: HERE }]);
    const page = await context.newPage();
    await page.route((u) => u.href.startsWith(`${HERE}/court/`) || u.href.startsWith(OWN), (r) => (r.request().url().includes("/api/points") ? r.fulfill({ json: POINTS }) : r.request().url().includes("/api/") ? r.fulfill({ json: {} }) : r.fulfill({ contentType: "text/html", body: "<h1>The court website</h1>" })));
    await page.goto(HERE + door(ticket(who), to));
    await page.waitForFunction(() => document.querySelector("[data-deck]") && [...document.querySelectorAll("video")].some((v) => v.offsetParent && v.readyState >= 2 && !v.seeking), null, { timeout: 20_000 });
    // (the line "the cameras stopped sending video" comes two seconds after the page, and the picture makes room for it: not in the middle of a measurement)
    await page.locator(".rd-note").waitFor({ timeout: 12_000 }).catch(() => {});
    return page;
  };
  const deck = (page) => page.locator("[data-deck]").getAttribute("data-deck");
  const second = (page) => page.locator("[data-clock]").innerText().then((x) => { const [h, m, sec] = x.trim().split(":").map(Number), d = new Date(then); return h * 3600 + m * 60 + sec - (d.getHours() * 3600 + d.getMinutes() * 60 + d.getSeconds()); });
  const goes = (page, from, to) => until(async () => { const n = await second(page); return n >= from && n <= to; }, 5000);
  /** What a finger cannot use, or an eye not read: a key off the screen or under something, lower than `least`, words over its edge. */
  const wrong = (page, least) => page.evaluate((least) => {
    const odd = [], keys = [...document.querySelectorAll(".ez-key, .ez-again, .ez-point")].filter((e) => e.offsetParent && getComputedStyle(e).visibility === "visible");
    if (keys.filter((e) => e.matches(".ez-key")).length !== (document.querySelector(".ez[data-screen]") ? 7 : 6)) odd.push(`${keys.filter((e) => e.matches(".ez-key")).length} keys`);
    if (document.documentElement.scrollWidth > innerWidth) odd.push("slides sideways");
    for (const e of keys) {
      const r = e.getBoundingClientRect(), t = document.createRange(), name = e.innerText.replace(/\s+/g, " ").slice(0, 24);
      t.selectNodeContents(e);
      const w = [...t.getClientRects()].filter((x) => x.width > 1), at = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
      if (r.x < 0 || r.right > innerWidth || r.y < 0 || r.bottom > innerHeight || !e.contains(at)) odd.push(`not to be touched: ${name}`);
      if (r.height < (e.matches(".ez-key") ? least : 44)) odd.push(`${Math.round(r.height)} high: ${name}`);
      if (w.length && (Math.min(...w.map((x) => x.left)) < r.left - 0.5 || Math.max(...w.map((x) => x.right)) > r.right + 0.5)) odd.push(`over its edge: ${name}`);
    }
    return odd.join(", ");
  }, least);
  const NOW = `/courts/court1?at=${then + 100_000}&paused=1`;
  const RUNS = "closer slow 3d play save more", STANDS = "closer back1 frameback play frameon on1";
  const ITS_RUNS = "closer 3d slow play save drawings pen", ITS_STANDS = "closer 3d frameback play frameon drawings pen"; // (the court's own screen)
  /** The keys one sees, from left to right, and where everything on the page is. */
  const row = (page) => page.evaluate(() => [...document.querySelectorAll(".ez-key")].filter((e) => getComputedStyle(e).visibility === "visible").sort((a, b) => a.getBoundingClientRect().x - b.getBoundingClientRect().x).map((e) => /ez-(?!key)(\w+)/.exec(e.className)[1]).join(" "));
  const places = (page) => page.evaluate(() => [".tiles", ".ez-line", ".ez-points", ".ez-again", ".ez-keys", ".ez-closer", ".ez-play", ".ez-rail", ".ez[data-screen] .ez-3d", ".ez-drawings", ".ez-pen"].map((s) => { const r = document.querySelector(s)?.getBoundingClientRect(); return r ? `${s} ${[r.x, r.y, r.width, r.height].map((v) => Math.round(v * 2) / 2).join(" ")}` : `${s} -`; }).join(", "));
  /** The row in its two states at this size: every key in reach, and nothing on the page moves. */
  const both = async (page, least, shot) => {
    const said = [], seen = [], [stands, runs] = (await page.locator(".ez[data-screen]").count()) ? [ITS_STANDS, ITS_RUNS] : [STANDS, RUNS];
    for (const want of [stands, runs]) {
      if (await until(async () => (await row(page)) === want, 4000) === null) said.push(`the row is ${await row(page)}`);
      await sleep(250);
      if (shot) await shot(want === stands ? "stands" : "runs");
      const w = await wrong(page, least);
      if (w) said.push(`${want === stands ? "stands" : "runs"}: ${w}`);
      seen.push(await places(page));
      await page.locator(".ez-play").click();
    }
    if (seen[0] !== seen[1]) said.push(`something moved: ${seen.join(" / ")}`);
    return said.join("; ");
  };
  try {
    for (const lang of ["en", "ru", "az"]) {
      const page = await open(NOW, { lang, size: [390, 844] });
      await page.locator(".ez-point").first().waitFor({ timeout: 8000 }).catch(() => {});
      await table(`a phone (${lang}): six keys, standing and playing, each in reach, its words inside, and nothing moves`, [[360, 640], [375, 667], [390, 664], [390, 844], [430, 932], [844, 390]], async (w, h) => { await page.setViewportSize({ width: w, height: h }); await sleep(250); if (keep) fs.mkdirSync(keep, { recursive: true }); return [`${w} x ${h}`, await both(page, h < 500 ? 44 : 52, keep && ((s) => page.screenshot({ path: path.join(keep, `phone_${lang}_${w}x${h}_${s}.png`) })))]; });
      await page.context().close();
      const screen = await open(NOW, { lang, size: [720, 1280], who: SCREEN });
      await screen.locator(".ez-point").first().waitFor({ timeout: 8000 }).catch(() => {});
      await table(`the court's own screen (${lang}): the same with seven, for a hand on glass`, [[720, 1280], [720, 1152], [1194, 834]], async (w, h) => { await screen.setViewportSize({ width: w, height: h }); await sleep(250); return [`${w} x ${h}`, await both(screen, 60, keep && ((s) => screen.screenshot({ path: path.join(keep, `screen_${lang}_${w}x${h}_${s}.png`) })))]; });
      await screen.context().close();
    }

    // ---- what they do
    const page = await open(NOW, { size: [390, 844] });
    await page.locator(".ez-point").nth(2).waitFor({ timeout: 8000 }).catch(() => {});

    // the steps, while it stands
    const at = (p) => p.evaluate(() => [...document.querySelectorAll("video")].filter((v) => v.offsetParent && v.readyState >= 2).map((v) => v.currentTime));
    /** By how much every picture on the page moved, in frames of 1/25 s. */
    const moved = async (p, press) => { const a = await at(p); await press(); await sleep(700); return (await at(p)).map((x, i) => Math.round((x - a[i]) * 25)).join(); };
    const tap = (p, name) => moved(p, () => p.locator(`.ez-${name}`).click());
    const steps = [];
    await tap(page, "frameon"); // (it opened on the edge of a picture: the first step leads into the middle of the next one)
    for (const k of ["frameon", "frameon", "frameback", "on1", "back1"]) steps.push(await tap(page, k));
    check(steps.join(" ") === "1 1 -1 25 -25" && (await row(page)) === STANDS, "a picture on, on and back, a second on and back; it goes on standing", steps.join(" "));
    const press = async (p, name, ms) => { const b = await p.locator(`.ez-${name}`).boundingBox(); await p.mouse.move(b.x + b.width / 2, b.y + 20); await p.mouse.down(); await sleep(ms); await p.mouse.up(); };
    const held = await moved(page, () => press(page, "frameback", 1500));
    // (and a real finger: Chrome has a menu of its own for a long touch)
    const glassy = await page.context().newCDPSession(page), key = await page.locator(".ez-frameon").boundingBox();
    const touched = await moved(page, async () => {
      await glassy.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: key.x + key.width / 2, y: key.y + 20 }] });
      await sleep(900);
      await glassy.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: key.x + key.width / 2 + 6, y: key.y + 34 }] });
      await sleep(600);
      await glassy.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    });
    const about8 = (n) => n >= 7 && n <= 11;
    check(about8(-held) && about8(Number(touched)), "a picture key that is held goes on, about eight in a second, and stops with the finger", `mouse ${held}, finger ${touched}`);
    const said = await page.locator(".ez-key:not(.is-off)").evaluateAll((all) => all.map((e) => e.getAttribute("aria-label") ?? e.innerText.trim()).join(", "));
    check(said === "Closer, back one second, back one frame, Play, forward one frame, forward one second", "each says what it does to whoever does not see its sign", said);
    // nothing but a stop brings them: not a jump that loads, not a finger on the line
    await page.locator(".ez-play").click();
    await until(async () => (await row(page)) === RUNS, 4000);
    await page.evaluate(() => { window.__flash = 0; window.__look = setInterval(() => { if (!document.querySelector(".ez-back1").matches(".is-off")) window.__flash++; }, 15); });
    await page.locator(".ez-point").first().click();
    await sleep(900);
    const rail = await page.locator(".ez-rail").boundingBox();
    await page.mouse.move(rail.x + rail.width * 0.3, rail.y + rail.height / 2);
    await page.mouse.down();
    for (const x of [0.35, 0.4, 0.45]) { await page.mouse.move(rail.x + rail.width * x, rail.y + rail.height / 2); await sleep(150); }
    await page.mouse.up();
    await sleep(700);
    const flash = await page.evaluate(() => { clearInterval(window.__look); return window.__flash; });
    check(flash === 0 && (await row(page)) === RUNS, "a jump and a pull on the line leave the row of a playing picture alone", String(flash));
    // the keyboard: a key that goes hands over to Play
    await page.locator(".ez-slow").focus();
    await page.keyboard.press("k");
    const stoodRow = await until(async () => (await row(page)) === STANDS, 4000);
    await sleep(150);
    const focus = await page.evaluate(() => document.activeElement?.className ?? "");
    check(!!stoodRow && /ez-play/.test(focus), "stopped with the keyboard: the steps are there, and it goes on at Play", focus);
    await page.keyboard.press("Tab");
    const stood1 = await at(page);
    await page.keyboard.press("Enter"); // (from anywhere in the picture it stood on into the middle of the next)
    await until(async () => (await at(page)).join() !== stood1.join(), 4000); // (on a busy computer it comes later than the next key)
    await sleep(700);
    const typed = await moved(page, () => page.keyboard.press("Enter"));
    check(typed === "1", "and the next key is a picture on", typed);
    // the 3D is closed by its own key: that one stays
    await page.locator(".ez-play").click();
    await until(async () => (await row(page)) === RUNS, 4000);
    await page.locator(".ez-3d").click();
    await page.locator('.ez-3d[aria-pressed="true"]').waitFor({ timeout: 4000 }).catch(() => {});
    // (by the key's own word: a picture that waits for its 3D has stopped for a moment, and plays)
    if ((await page.locator(".ez-play").innerText()).trim() !== words("c.play")) await page.locator(".ez-play").click();
    await until(async () => (await page.locator(".ez-play").innerText()).trim() === words("c.play"), 4000);
    await sleep(500);
    const model = await row(page);
    await page.locator(".ez-3d").click();
    check(model === RUNS && !!(await until(async () => (await row(page)) === STANDS, 4000)), "with the 3D open the row stays, and closing it brings the steps", model);

    const named = await page.locator(".ez-point").evaluateAll((all) => all.map((e) => /\d+–\d+/.exec(e.innerText)?.[0]).join());
    check(named === "15–0,15–15,30–15", "the points somebody touched, in the order they were played", named);
    await page.locator(".ez-point").last().click();
    check(!!(await goes(page, 60, 62)), "one of them: from where its rally can have begun, ten seconds before the touch before it", String(await second(page)));
    await page.locator(".ez-point").nth(1).click();
    check(!!(await goes(page, 45, 47)), "and the one before: 25 seconds before its touch", String(await second(page)));
    await sleep(1500);
    await page.locator(".ez-again").click();
    check(!!(await goes(page, 45, 46.5)), "the first key plays that rally again", String(await second(page)));
    const rate = () => page.evaluate(() => [...document.querySelectorAll("video")].find((v) => v.offsetParent).playbackRate);
    const rates = [];
    for (let i = 0; i < 3; i++) { await page.locator(".ez-slow").click(); await sleep(200); rates.push(await rate()); }
    check(rates.join() === "0.5,0.25,1", "Slow, slower, and as it was", rates.join());
    await page.locator(".ez-closer").click();
    const asks = await page.locator(".ez-where").waitFor({ timeout: 3000 }).then(() => true, () => false);
    await page.locator(".ez-closer").click();
    check(asks && (await until(async () => !(await page.locator(".ez-where").count()), 3000)), "Closer asks where to look, and the same key shows the whole court again");
    await page.locator(".ez-play").click();
    const stood = await second(page);
    await sleep(700);
    check((await second(page)) === stood, "Pause stands still");
    await page.locator(".ez-play").click(); // (Save is there while it plays)
    await page.locator(".ez-save").click();
    const kept = await page.locator("[role=dialog]", { hasText: words("rc.saved") }).waitFor({ timeout: 25_000 }).then(() => true, () => false);
    const clip = pc.clips().map((id) => JSON.parse(fs.readFileSync(pc.at("clips", id, "clip.json"), "utf8")))[0];
    check(kept && clip?.label === "15–15" && Math.abs((Date.parse(clip.start) - then) / 1000 - 45) <= 2, "Save is one touch: the rally that is on, called by its score", `${clip?.label}, from ${clip && (Date.parse(clip.start) - then) / 1000} s, ${clip?.durationSec} s`);
    await page.goBack({ waitUntil: "commit" }).catch(() => {});
    await page.locator(".ez-more").click();
    const all = [await deck(page), await page.locator(".control-deck button:visible").count() > 10];
    await page.reload();
    await page.waitForFunction(() => document.querySelector("[data-deck]"), null, { timeout: 15_000 });
    all.push(await deck(page));
    await page.locator(".ez-less").click();
    check([...all, await deck(page)].join() === "all,true,all,easy", '"More tools" is the whole deck, the phone remembers it, and one touch leads back', [...all, await deck(page)].join());
    await page.context().close();

    // ---- on the court's screen it is the next group's again, and the clip comes as a code
    const glass = await open(NOW, { size: [720, 1280], who: SCREEN });
    await glass.locator(".ez-point").last().click();
    await goes(glass, 60, 62);
    await glass.locator(".ez-save").click();
    check(await glass.locator(".qr-over svg, .qr-over img").first().waitFor({ timeout: 25_000 }).then(() => true, () => false), "a clip saved on the court's screen comes as a code for the phone");
    await glass.goBack({ waitUntil: "commit" }).catch(() => {});
    check((await deck(glass)) === "easy" && !(await glass.locator(".ez-more, .ez-less, .rd-goto, .control-deck .btn-brand").count()), "the court's screen has one replay page, and no other behind it", await deck(glass));

    // ---- the line under the pictures is the whole game, as every video has it
    const line = (p) => p.evaluate(() => { const s = document.querySelector(".ez-rail"), r = s.getBoundingClientRect(); return { long: Number(s.getAttribute("aria-valuemax")), x: r.x, y: r.y + r.height / 2, w: r.width, rallies: s.querySelectorAll(".ez-rally").length }; });
    /** A finger pulls the line to this part of it: the time over the finger, in seconds after the recording began. */
    const pull = async (p, part) => {
      const l = await line(p);
      await p.mouse.move(l.x + l.w / 2, l.y); await p.mouse.down(); await p.mouse.move(l.x + l.w * part, l.y, { steps: 5 });
      const [h, m, sec] = (await p.locator(".ez-when").innerText()).split(":").map(Number), d = new Date(then);
      await p.mouse.up();
      return h * 3600 + m * 60 + sec - (d.getHours() * 3600 + d.getMinutes() * 60 + d.getSeconds());
    };
    const whole = await line(glass);
    check(Math.abs(whole.long - 115) <= 1 && whole.rallies === 3, "the line is the whole game, from START to the newest picture, with its rallies on it", JSON.stringify(whole));
    const over = await pull(glass, 0.3);
    check(over >= 38 && over <= 41 && !!(await goes(glass, over - 1, over + 2)) && !(await glass.locator(".ez-when").count()), "pulled back to the first third: the time stands over the finger, and the picture goes there", `${over}, ${await second(glass)}`);
    const jump = async (n) => { const a = await second(glass); await glass.locator(".ez-jump").nth(n < 0 ? 0 : 1).click(); await sleep(600); return (await second(glass)) - a; };
    const ten = [await jump(1), await jump(-1)];
    await glass.locator(".ez-play").click();
    await until(async () => (await row(glass)) === ITS_STANDS, 4000);
    const one = [await jump(1), await jump(-1)];
    check(ten[0] >= 10 && ten[0] <= 12 && ten[1] <= -8 && ten[1] >= -10 && one.join() === "1,-1", "beside it ten seconds back and on, and one while the picture stands", `${ten} | ${one}`);
    // (the newest picture is ten minutes old here: "Live" says how old. That it says "Live" is in part 22, where a camera goes on)
    await glass.locator(".ez-live").click();
    const newest = await until(async () => (await second(glass)) >= 112, 5000);
    await pull(glass, 0.5);
    const back = await second(glass);
    await pull(glass, 1.02);
    check(!!newest && back < 70 && !!(await until(async () => (await second(glass)) >= 112, 5000)), '"Live" leads to the newest picture, and so does a finger that lets the line go at its very end', `${newest}, ${back}, ${await second(glass)}`);
    // whose turn "again" is: the newest rally after "Live", and after a pull the one the finger has found -- not the one somebody chose before
    const plays = async (what) => { await what.click(); await sleep(900); return second(glass); };
    const points = glass.locator(".ez-point"), again = glass.locator(".ez-again"), [young, old] = [await plays(points.last()), await plays(points.first())];
    await glass.locator(".ez-live").click();
    await until(async () => (await second(glass)) >= 112, 5000);
    await glass.locator(".ez-jump").first().click();
    const afterLive = await plays(again);
    await plays(points.first());
    await pull(glass, await glass.evaluate(() => { const l = document.querySelector(".ez-rail").getBoundingClientRect(), r = [...document.querySelectorAll(".ez-rally")].at(-1).getBoundingClientRect(); return (r.x + r.width * 0.9 - l.x) / l.width; })); // (its end: where it begins, the one before it is not counted yet)
    const found = await plays(again);
    check(old < young - 5 && Math.abs(afterLive - young) <= 2 && Math.abs(found - young) <= 2, '"Last rally again": the newest one after "Live", and after a pull the one the finger has found', `newest ${young}, chosen ${old}, after Live ${afterLive}, after a pull ${found}`);

    // ---- the pen: the picture stands for it, and it asks nobody for drawings
    await glass.locator(".ez-pen").click();
    await until(async () => (await row(glass)) === ITS_STANDS, 4000);
    const ink = await glass.locator(".rd-ink").first().boundingBox(), lines1 = () => glass.locator(".rd-ink polyline").count(), on = (name) => glass.locator(`.ez-${name}`).getAttribute("aria-pressed");
    await glass.mouse.move(ink.x + ink.width * 0.4, ink.y + ink.height * 0.5); await glass.mouse.down(); await glass.mouse.move(ink.x + ink.width * 0.6, ink.y + ink.height * 0.6, { steps: 5 }); await glass.mouse.up();
    const drew = [await lines1(), await on("pen"), await on("drawings")];
    await glass.locator(".rd-undo").click();
    drew.push(await lines1());
    await glass.locator(".ez-play").click();
    await until(async () => (await row(glass)) === ITS_RUNS, 4000);
    drew.push(await on("pen"));
    check(drew.join() === "1,true,false,0,false", "the pen draws on the picture that stands, its line goes again, and Play puts it away", drew.join());
    await glass.context().close();
    for (const [what, size, who] of [["a tablet", [1194, 834], {}], ["a tablet held upright", [820, 1106], {}], ["a computer", [1440, 900], { role: "staff" }]]) {
      const p = await open(NOW, { size, who });
      check((await deck(p)) === "all" && !(await p.locator(".ez-more, .ez-less").count()), `${what} has the referees' whole deck, and no other`, await deck(p));
      await p.context().close();
    }

    // two cameras, and none of them a security camera
    await pc.stop();
    const its = begins(lines, "court9", ["court9-det-a", "court9-det-b"]);
    await lines.start();
    const two = await open(`/courts/court9?at=${its + 100_000}&paused=1`, { size: [720, 1280], who: { ...SCREEN, court: "court9" } });
    await until(() => two.evaluate(() => [...document.querySelectorAll("video")].filter((v) => v.offsetParent && v.readyState >= 2).length === 2), 10_000);
    await sleep(500);
    const along = [await row(two)];
    await tap(two, "frameon");
    for (const k of ["frameon", "jump >> nth=1", "frameback", "jump >> nth=0"]) along.push(await tap(two, k));
    check(along.join(" ") === `${ITS_STANDS.replace("3d ", "")} 1,1 25,25 -1,-1 -25,-25`, "two cameras: both go along, picture by picture", along.join(" "));
    const x = () => two.locator(".ez-play").boundingBox().then((b) => Math.round(b.x));
    const was = await x();
    if (keep) await two.screenshot({ path: path.join(keep, "no3d_stands.png") });
    await two.locator(".ez-play").click();
    const five = await until(async () => (await row(two)) === ITS_RUNS.replace("3d ", ""), 4000);
    await sleep(250);
    if (keep) await two.screenshot({ path: path.join(keep, "no3d_runs.png") });
    check(!!five && was === (await x()), "without a security camera there is no 3D, and Play stays where it is", `${await row(two)}, ${was} ${await x()}`);
    await two.context().close();
    // (seven places on a small phone)
    for (const lang of ["ru", "az"]) {
      const small = await open(`/courts/court9?at=${its + 100_000}&paused=1`, { lang, size: [360, 640] });
      const cut = async () => small.evaluate(() => [...document.querySelectorAll(".ez-key:not(.is-off)")].filter((e) => { const r = document.createRange(); r.selectNodeContents(e.querySelector("span")); const w = r.getBoundingClientRect(), b = e.getBoundingClientRect(); return w.left < b.left - 0.5 || w.right > b.right + 0.5 || e.querySelector("i").offsetWidth > b.width + 0.5; }).map((e) => e.innerText).join());
      const stands = await cut();
      if (keep) await small.screenshot({ path: path.join(keep, `no3d_${lang}_360_stands.png`) });
      await small.locator(".ez-play").click();
      await until(async () => (await row(small)) === "closer slow play save more", 4000);
      await sleep(250);
      if (keep) await small.screenshot({ path: path.join(keep, `no3d_${lang}_360_runs.png`) });
      check(stands === "" && (await cut()) === "", `and every word is inside its key on a small phone (${lang})`, `${stands} ${await cut()}`);
      await small.context().close();
    }

    // two security cameras and a line camera at each end: the two that show the court are as large as they can be, each line camera lies small in the
    // upper corner of the one at its end, and a touch shows it in full (lib/glass.ts spotsOf, components/easy-deck.css [data-inset])
    await lines.stop();
    const four = begins(lines, "court9", ["court9-north", "court9-south", "court9-det-a", "court9-det-b"]);
    await lines.start();
    const tiles = (p) => p.evaluate(() => [...document.querySelectorAll(".tile")].filter((e) => e.offsetParent).map((e) => { const r = e.getBoundingClientRect(), n = e.querySelector(".tile-label"); return { x: r.x, y: r.y, w: r.width, h: r.height, half: e.dataset.half, small: "small" in e.dataset, name: n?.innerText.trim() ?? "", cut: !!n && n.scrollWidth > n.clientWidth + 1 }; }));
    for (const [what, sizes, who] of [["the court's screen", [[720, 1280], [720, 1152], [1180, 820]], { ...SCREEN, court: "court9" }], ["a phone", [[390, 844], [412, 839], [390, 664], [844, 390]], {}]]) {
      const p = await open(`/courts/court9?at=${four + 100_000}&paused=1`, { size: sizes[0], who });
      await until(() => p.evaluate(() => [...document.querySelectorAll("video")].filter((v) => v.offsetParent && v.readyState >= 2).length === 4), 10_000);
      await table(`${what}, two court cameras and two line cameras: the two large, the others small in their corners, in full at a touch and back`, sizes, async (w, h) => {
        await p.setViewportSize({ width: w, height: h });
        await sleep(350);
        if (keep) await p.screenshot({ path: path.join(keep, `inset_${w}x${h}.png`) });
        const all = await tiles(p), big = all.filter((t) => !t.small), odd = [];
        if (big.length !== 2 || all.length !== 4) return [`${w} x ${h}`, `${big.length} large ones of ${all.length}`];
        // (four of one size are at most 0.5 of the width, on a phone on its side 0.28; the line above the pictures takes some room too)
        for (const b of big) if (Math.min(b.w, (b.h * 16) / 9) < w * (w > h ? 0.45 : 0.62)) odd.push(`${b.name} is ${Math.round(b.w)} x ${Math.round(b.h)}`);
        for (const t of all.filter((x) => x.small)) {
          const b = big.find((x) => x.half === t.half);
          if (!b || t.x < b.x + b.w / 2 || t.x + t.w > b.x + b.w + 1 || t.y < b.y - 1 || t.y + t.h > b.y + b.h * 0.6) odd.push(`${t.name} is not in its corner`);
          if (t.cut || !t.name) odd.push(`the name ${t.name} is cut`);
          await p.touchscreen.tap(t.x + t.w / 2, t.y + t.h / 2);
          const full = await until(async () => { const now = await tiles(p); return now.length === 1 && now[0].w > w * 0.98 && now[0].name.startsWith(t.name); }, 4000);
          if (!full) odd.push(`a touch does not show ${t.name} in full`);
          await p.locator(".tile-full:visible").first().click();
          if (!(await until(async () => JSON.stringify(await tiles(p)) === JSON.stringify(all), 4000))) odd.push(`after ${t.name} in full the pictures lie elsewhere`);
        }
        return [`${w} x ${h}`, odd.join(", ")];
      });
      await p.setViewportSize({ width: sizes[0][0], height: sizes[0][1] });
      if (who.role === "screen") {
        // (after a picture in full, "the whole court" left that camera alone on the page, and no key there brought the others back)
        await p.locator(".tile-full:visible").first().click();
        for (let i = 0; i < 2; i++) { await sleep(300); await p.locator(".ez-closer").click(); }
        check(!!(await until(async () => (await tiles(p)).length === 4, 4000)), `${what}: a picture in full, closer, the whole court: all four again`, String((await tiles(p)).length));
        await p.locator(".tile-full:visible").first().click();
        for (let i = 0; i < 2; i++) { await sleep(300); await p.locator(".ez-3d").click(); }
        check(!!(await until(async () => (await tiles(p)).length === 4, 4000)), `${what}: and after a picture in full, the 3D and the 3D closed`, String((await tiles(p)).length));
        await p.locator(".ez-3d").click(); await sleep(400);
        await p.locator(".tile-full:visible").first().click(); await sleep(300);
        await p.locator(".ez-3d").click(); await sleep(300);
        await p.locator(".tile-full:visible").first().click();
        check(!!(await until(async () => (await tiles(p)).length === 4, 4000)), `${what}: and where the 3D is closed while a picture is in full`, String((await tiles(p)).length));
      } else {
        await p.locator(".ez-play").click(); // ("More tools" is there while it plays)
        await p.locator(".ez-more").click();
        const even = await until(async () => { const now = await tiles(p); return now.length === 4 && now.every((t) => !t.small && Math.abs(t.w - now[0].w) < 2); }, 4000);
        check(!!even, `${what}: behind "More tools" the four are of one size, as before`, JSON.stringify((await tiles(p)).map((t) => [Math.round(t.w), Math.round(t.h)])));
      }
      await p.context().close();
    }
  } finally {
    await chrome.close();
    await pc.stop();
    await lines.stop();
  }
}

// ================================================================================================= go
const PARTS = [
  [1, "saved clips are files", clipsAsFiles], [2, "deleting", deleting], [3, "the cameras' corrections", align], [4, "the way in", tickets],
  [5, "the court's touch screen", touchScreen], [6, "signing out, no accounts here", signingOut], [7, "share links", shareLinks],
  [8, "small things", smallThings], [9, "off: as before", asBefore], [10, "through the front", throughTheFront],
  [11, "logins that are over", endedLogins], [12, "outside the club", outsideTheClub], [13, "the clock is put back", clockPutBack], [14, "the replay page in Chrome", inAChrome],
  [15, "the saved clips in Chrome", clipsInAChrome],
  [16, "a clip around a cut of the network", aroundACut], [17, "nobody answers at the game's page", nobodyAtTheGame],
  [18, "the replay page at the edges of the recording", atTheEdges], [19, "the pictures in Chrome", picturesInAChrome],
  [20, "the replay's player", thePlayer],
  [21, "saving a moment, and the saved clips", savedMoments],
  [22, "phones, one camera and the ways through the pages", phonesAndWays],
  [23, "nobody leaves the court's screen", nobodyLeaves],
  [24, "the court's standing touch screen", standingScreen],
  [25, "the players' keys", fiveKeys],
];

/** One part, in its own process: what it found goes to the check that started it. */
async function onePart([, , run]) {
  try {
    await media.start();
    await run();
  } catch (e) {
    fails.push("the check itself");
    console.log(`FAIL the check stopped: ${e.stack}\n--- the site's last words\n${logOfSite().slice(-3000)}`);
  } finally {
    await media.stop();
    for (const c of running) c.kill();
    await sleep(200);
  }
  process.send({ count, fails, fell }, () => process.exit(0));
}

async function wholeCheck() {
  const t0 = Date.now();
  const mayFall = canFall(process);
  console.log(`club mode check: ${SITE}\nports ${PORT0}-${PORT0 + 4}, node ${process.version}`);
  for (const [n, title] of PARTS.filter(([n]) => !ONLY.length || ONLY.includes(String(n)))) {
    for (let turn = 1; ; turn++) {
      console.log(`\n${n}  ${title}`);
      const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "club-mode-"));
      const child = spawn(process.execPath, [...process.execArgv, fileURLToPath(import.meta.url)],
        { env: { ...process.env, CLUB_CHECK_PART: String(n), CLUB_CHECK_SCRATCH: scratch }, stdio: ["ignore", "inherit", "inherit", "ipc"], windowsHide: true });
      let said = null;
      child.on("message", (m) => (said = m));
      const [code] = await Promise.all([new Promise((done) => child.once("exit", (c) => done((c ?? 0) >>> 0))), new Promise((done) => child.once("disconnect", done))]);
      await sleep(300); // (what it had started ends with it, a moment later)
      if (process.env.KEEP === "1") console.log(`left: ${scratch}`);
      else fs.rmSync(scratch, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
      if (mayFall && turn < 6 && (code === FALLEN || said?.fell)) {
        console.log(`AGAIN part ${n}: ${said ? "its site" : "it"} ended by itself, as Node ${process.version} can on Windows (lib/node-version.ts). What this part said does not count.`);
        continue;
      }
      if (said) { count += said.count; fails.push(...said.fails); }
      if (!said || said.fell) { fails.push(`part ${n}`); console.log(`FAIL part ${n} ended by itself (exit code 0x${code.toString(16)}${said ? ", its site" : ""})`); }
      break;
    }
  }
  console.log(`\n${count} checks, ${fails.length} failed, ${((Date.now() - t0) / 1000).toFixed(0)} s`);
  for (const f of fails) console.log(`  FAIL ${f}`);
  process.exit(fails.length ? 1 : 0);
}

// (a part is found by its number: of two with the same one, the second would never run, and all would look well)
if (new Set(PARTS.map(([n]) => n)).size < PARTS.length) throw new Error("two parts of this check have the same number");
const mine = PARTS.find(([n]) => String(n) === process.env.CLUB_CHECK_PART);
if (mine && SCRATCH && process.send) await onePart(mine);
else await wholeCheck();

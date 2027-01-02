// The 3D beside the replay, as somebody at the court meets it: the production build on a port of its own, two security cameras with made-up films, and the
// court's computer played by this file: what it is asked, how long it takes for it, what it answers. (1 January 2027: the first 3D after START took 17 s. The
// picture waited ten, played on past everything that was being made for it, asked for the same seconds again and again, and the page said "end of this 3D".)
//
//   cd <a folder with playwright-core>  &&  node <var-replay>/scripts/checks/model-check.mjs          (README)
//
// Environment:  SITE    the folder of the build (default .next/standalone)        PORT0   two free ports from this one on (default 13300)
//               ONLY    parts of it, by their names: evening,slow,fast,..         SHOTS   a folder for pictures of what was seen
//               CHROME  another Chrome than the one installed (the court's screen has version 131: https://googlechromelabs.github.io/chrome-for-testing)
//               STATIC  the court website's static folder: its real 3D in the place of the stand-in (drawn by the processor, so slow)
//               GPU     1: with the graphics card (only for the part "real", which needs STATIC too and is not among the others)
// Without GPU nothing here touches the graphics card. Prints OK / FAIL per step; exit code 1 on any FAIL.
import { spawn } from "node:child_process";
import { createHmac, randomBytes } from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { register as registerCjs } from "tsx/cjs/api";
import { register } from "tsx/esm/api";

// (the dictionary is TypeScript)
registerCjs();
register();
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const { DICT } = await import(new URL("../../lib/i18n/dictionary.ts", import.meta.url).href);
const words = (key, lang = "en") => DICT[key][lang];
const SITE = path.resolve(process.env.SITE ?? path.join(ROOT, ".next", "standalone"));
const PORT = Number(process.env.PORT0 ?? 13300), HERE = `http://127.0.0.1:${PORT}`;
const ONLY = (process.env.ONLY ?? "").split(",").map((s) => s.trim()).filter(Boolean), SHOTS = process.env.SHOTS, STATIC = process.env.STATIC;
if (!fs.existsSync(path.join(SITE, "server.js"))) { console.error(`no build in ${SITE}: pnpm build first`); process.exit(1); }
const { chromium } = createRequire(pathToFileURL(`${process.cwd()}/`).href)("playwright-core");
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });

let bad = 0;
const check = (ok, what, detail = "") => { if (!ok) bad++; console.log(`${ok ? "OK  " : "FAIL"} ${what}${detail === "" ? "" : `  (${detail})`}`); return ok; };
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
async function until(ask, ms = 10_000, every = 40) {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(every)) { const got = await Promise.resolve(ask()).catch(() => null); if (got) return got; }
  return null;
}

// ------------------------------------------------------------------------------------------------- what was recorded
const SCRATCH = fs.mkdtempSync(path.join(os.tmpdir(), "model-check-")), at = (...p) => path.join(SCRATCH, ...p);
const nameAt = (ms) => { const d = new Date(ms), p = (n, w = 2) => String(n).padStart(w, "0"); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}-${p(d.getMinutes())}-${p(d.getSeconds())}-${p(d.getMilliseconds() * 1000, 6)}`; };
// (one plain 64 x 36 picture that Chrome really plays, 25 of them a second, a keyframe every two seconds: as in club-mode-check.mjs)
const FIELD = Buffer.from("0000001d65888404bc4628000a28c700011c48e00022f72727275d75d75d75d780", "hex");
const FIELD_TRAK = Buffer.from(
  "AAAB6nRyYWsAAABcdGtoZAAAAAMAAAAAAAAAAAAAAAEAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAQAAAAAAAAAAAAAAAAAAAAEAAAAAAAAAAAAAAAAAAEAAAAAAQAAAACQAAAAAAYZtZGlhAAAAIG1kaGQAAAAAAAAAAAAAAAAAAV+QAAAAAFXEAAAAAAAt" +
  "aGRscgAAAAAAAAAAdmlkZQAAAAAAAAAAAAAAAFZpZGVvSGFuZGxlcgAAAAExbWluZgAAABR2bWhkAAAAAQAAAAAAAAAAAAAAJGRpbmYAAAAcZHJlZgAAAAAAAAABAAAADHVybCAAAAABAAAA8XN0YmwAAAClc3RzZAAAAAAAAAABAAAAlWF2YzEAAAAAAAAA" +
  "AQAAAAAAAAAAAAAAAAAAAAAAQAAkAEgAAABIAAAAAAAAAAEVTGF2YzYyLjI4LjEwMCBsaWJ4MjY0AAAAAAAAAAAAAAAY//8AAAAvYXZjQwFCwAr/4QAXZ0LACtxH+fARAAADAAEAAAMAMg8SJ4ABAAVozg8sgAAAABBwYXNwAAAAAQAAAAEAAAAQc3R0cwAAAAAA" +
  "AAAAAAAAEHN0c2MAAAAAAAAAAAAAABRzdHN6AAAAAAAAAAAAAAAAAAAAEHN0Y28AAAAAAAAAAA==", "base64");
/** `sec` seconds of a camera from `from` (ms) on, as MediaMTX writes them; `of`: the file they go on from. */
function film(dir, from, sec, of) {
  const u32 = (...n) => { const b = Buffer.alloc(4 * n.length); n.forEach((v, i) => b.writeUInt32BE(v >>> 0, i * 4)); return b; };
  const u64 = (n) => { const b = Buffer.alloc(8); b.writeBigUInt64BE(BigInt(Math.round(n))); return b; };
  const box = (type, ...its) => { const body = Buffer.concat(its); return Buffer.concat([u32(8 + body.length), Buffer.from(type, "latin1"), body]); };
  const { stream, began } = of ?? { stream: randomBytes(16), began: from }, all = [
    box("ftyp", Buffer.from("isom"), u32(512), Buffer.from("isomiso5")),
    box("moov", box("mvhd", u32(0, 0, 0, 1000, 0, 0x10000), Buffer.alloc(76)), FIELD_TRAK, box("mvex", box("trex", u32(0, 1, 1, 0, 0, 0))),
      box("udta", box("mtxi", u32(0), stream, u64(0), u64((from - began) * 1e6), u64(from * 1e6))))];
  for (let s = 0; s < sec; s++) {
    const pictures = Buffer.concat(Array.from({ length: 25 }, (_, i) => u32(3600, FIELD.length, i || s % 2 ? 0x01010000 : 0x02000000)));
    const moof = (dataAt) => box("moof", box("mfhd", u32(0, s + 1)), box("traf", box("tfhd", u32(0x020000, 1)), box("tfdt", u32(0x01000000), u64(s * 90_000)), box("trun", u32(0x701, 25, dataAt), pictures)));
    all.push(moof(moof(0).length + 8), box("mdat", ...Array(25).fill(FIELD)));
  }
  fs.writeFileSync(path.join(dir, `${nameAt(from)}.mp4`), Buffer.concat(all));
  return { stream, began };
}
/** Four minutes of both courts, ten minutes ago. On the second one nobody recorded anything from 80 to 92 s. */
const then = Math.floor(Date.now() / 1000) * 1000 - 600_000, HOLE = [80, 92];
for (const court of ["court1", "court2"]) for (const end of ["north", "south"]) {
  const dir = at("recordings", `${court}-${end}`);
  fs.mkdirSync(dir, { recursive: true });
  for (let s = 0, of; s < 240; s += 20) if (court === "court1" || s !== 80) of = film(dir, then + s * 1000, 20, of);
  if (court === "court2") film(dir, then + HOLE[1] * 1000, 8);
}
for (const d of ["clips", "private"]) fs.mkdirSync(at(d));
fs.writeFileSync(at("courts.json"), JSON.stringify({ courts: ["court1", "court2"].map((slug, i) => ({ slug, name: `Court ${i + 1}`, club: "Test", retentionHours: 4,
  cameras: ["north", "south"].map((end) => ({ path: `${slug}-${end}`, label: end === "north" ? "North end" : "South end", fps: 25, group: "var" })) })) }));

// ------------------------------------------------------------------------------------------------- the site, and who comes to it
const SECRET = randomBytes(24).toString("base64url"), MEDIA = `http://127.0.0.1:${PORT + 1}`;
const media = http.createServer((q, r) => r.writeHead(q.url.startsWith("/v3/") ? 200 : 404, { "Content-Type": "application/json" }).end('{"items":[]}')).listen(PORT + 1, "127.0.0.1");
const CLEAN = Object.fromEntries(["PATH", "Path", "SystemRoot", "windir", "TEMP", "TMP", "HOME", "USERPROFILE"].flatMap((k) => (process.env[k] ? [[k, process.env[k]]] : [])));
let log = "";
const site = spawn(process.execPath, ["server.js"], { cwd: SITE, windowsHide: true, stdio: ["ignore", "pipe", "pipe"], env: { ...CLEAN,
  NODE_ENV: "production", PORT: String(PORT), HOSTNAME: "127.0.0.1", AUTH_TRUST_HOST: "true", AUTH_SECRET: randomBytes(32).toString("base64url"), COURT_TICKET_SECRET: SECRET, MONGODB_URI: "",
  RECORDINGS_DIR: at("recordings"), CLIPS_DIR: at("clips"), OFFSETS_FILE: at("private", "offsets.json"), COURTS_FILE: at("courts.json"), COURT_ENDED_FILE: at("private", "ended.json"),
  MEDIAMTX_PLAYBACK_URL: MEDIA, MEDIAMTX_HLS_URL: MEDIA, MEDIAMTX_API_URL: MEDIA, MEDIAMTX_READ_USER: "site", MEDIAMTX_READ_PASS: "x",
  DRAWN_AGENT_TOKEN: randomBytes(12).toString("hex"), PUBLISH_PASS: "x", THUMBS: "0", COURT_PC_COURT: "", PUBLIC_URL: "", CLIP_KEEP_DAYS: "30" } });
for (const s of [site.stdout, site.stderr]) s.on("data", (d) => (log += d));
let over = false;
site.on("exit", (code, signal) => over || console.error(`THE SITE ENDED IN THE MIDDLE (${code ?? signal}), not by this check:\n${log.slice(-1500)}`));
process.on("exit", () => site.kill());
if (!(await until(async () => (await fetch(`${HERE}/api/version`)).ok, 30_000))) { console.error(`the site did not start:\n${log}`); process.exit(1); }

const OWN = "http://192.168.66.20:8080", SCREEN = { sub: "device:x", name: "Court screen", role: "screen", court: "court1", home: OWN }, STAFF = { sub: "7", name: "Leyla", role: "staff", court: null };
function door(who, to) {
  const iat = Math.floor(Date.now() / 1000), p = `v1.${Buffer.from(JSON.stringify({ aud: "replay", jti: randomBytes(9).toString("base64url"), iat, exp: iat + 60, ...who })).toString("base64url")}`;
  return `${HERE}/court-login?t=${encodeURIComponent(`${p}.${createHmac("sha256", SECRET).update(p).digest("base64url")}`)}&to=${encodeURIComponent(to)}`;
}

// ------------------------------------------------------------------------------------------------- the court's computer
/** `first`: ms until the first three seconds of a 3D are there, `more`: for every six after those (it makes the same pieces as the real one, in the same order:
 *  PLAY_WINDOW and the lists beside it in court_web/quick3d.py). `clock`: the camera whose time it takes. `says`: "fails", "no_footage" or "silent" in the place of a 3D. `room`: it
 *  also makes what nobody waits for yet; "later": that stands in the row until somebody does; "taken": it is thrown out of it at once, for somebody else's.
 *  `torn`: the piece just "before" or "behind" the first tap cannot be made (one camera has a hole there), and it says so as the real one does (_go_on): with a new version that
 *  has no new seconds. `ahead`: a 3D that is made already when somebody asks, { at, steps, fails: [numbers of the steps that cannot be made] }. `live`: the second of the films
 *  that is now, when the page opens: what lies more than five seconds after that has not happened yet. `lose`: so many of the questions for somebody who waits get lost on their way.
 *  `marks`: the game's calls. One has a 3D of its own (OWN_3D: seconds from the ball), a further piece of it every `own` ms. `file`: how long each file of the 3D's program takes,
 *  `building`: and the court itself on this screen, ms. Seconds count from `then`. */
const PLAYS = [[-0.6, 2.4], [2.4, 5.4], [5.4, 11.4], [11.4, 17.4], [17.4, 23.4]], STANDS = [[-1, 2], [2, 5], [-4, -1], [5, 11], [11, 17], [17, 20], [-10, -4]];
const OWN_3D = [[-4, 1.5], [-4, 6.5], [-9, 6.5], [-14, 6.5]];
function computer({ first = 1500, more = 1500, clock = "A", says = null, room = false, hole = null, torn = "", ahead = null, live = null, lose = 0, marks = null, own = 1500, pieces = OWN_3D, file = 0, building = 0 } = {}) {
  const jobs = [], by = new Map(), me = { asked: [], seen: [], program: [], early: 0, first, more, clock, says, room, files: null, marks };
  const S = then / 1000, opened = Date.now();
  const make = (t, on, steps = on ? PLAYS : STANDS, fails = torn && !jobs.length ? [torn === "before" ? 2 : 1] : []) => {
    const [from, to] = !hole ? [-Infinity, Infinity] : t < hole[0] ? [-Infinity, hole[0]] : [hole[1], Infinity];
    // (nothing of it was recorded: it is not there)
    const own = steps.map(([a, b], i) => ({ a: Math.max(from, t + a), b: Math.min(to, t + b), fails: fails.includes(i) })).filter((p) => p.b - p.a >= 0.05);
    const job = { at: t, steps: own, began: Date.now() };
    jobs.push(job);
    return job;
  };
  /** The first step from number k on that lies against the seconds [a, b] and has more than those (_after there), or null. */
  const after = (job, k, a, b) => { const i = job.steps.findIndex((p, n) => n >= k && p.a < b + 0.6 && p.b > a - 0.6 && (p.a < a - 0.5 || p.b > b + 0.5)); return i < 0 ? null : i; };
  /** How far it is: the seconds that are there, its version (0: nothing yet), and the step that is being made (null: it is as long as it gets). */
  const far = (job) => {
    const age = Date.now() - job.began, p = { a: job.steps[0].a, b: job.steps[0].b, version: age < me.first ? 0 : 1 };
    p.step = after(job, 1, p.a, p.b);
    for (let ms = me.first; p.version && p.step !== null; ) {
      const s = job.steps[p.step];
      if ((ms += (me.more * (s.b - s.a)) / 6) > age) break;
      if (!s.fails) Object.assign(p, { a: Math.min(p.a, s.a), b: Math.max(p.b, s.b) });
      p.version++;
      p.step = after(job, p.step + 1, p.a, p.b);
    }
    return p;
  };
  /** The seconds it has, with its next step, with the one after that too; or with `all` that can still be made (_reach). */
  const reach = (job, all = false) => {
    let { a, b, step } = far(job);
    const out = [[a, b]];
    while (step !== null && (all || out.length < 3)) { const s = job.steps[step]; out.push([(a = Math.min(a, s.a)), (b = Math.max(b, s.b))]); step = after(job, step + 1, a, b); }
    return out;
  };
  /** Is this one the answer for that moment? It shows it, or has it with its first seconds or one of its next two pieces (_covering and _comes_to there). */
  const has = (job, t) => reach(job).some(([a, b]) => a <= t - 0.5 && t + 1 <= b);
  const state = (job) => {
    if (me.says) return { state: "failed", error: me.says === "no_footage" ? "no_footage" : "it broke" };
    const age = Date.now() - job.began, part = age / me.first;
    // (how far it will get is said from the first answer on)
    if (age < me.first) return { state: part < 0.1 ? "queued" : part < 0.35 ? "fetching" : part < 0.85 ? "analysing" : "finishing", ahead: 0, ...(job.steps ? { until: S + Math.max(...job.steps.map((p) => p.b)) } : {}) };
    if (job.key) {
      const version = Math.min(pieces.length, 1 + Math.floor((age - me.first) / own)), [t0, t1] = pieces[version - 1].map((s) => job.at + s), grows = version < pieces.length;
      return { state: "ready", version, more: grows, scene: { game: "g1", key: job.key, clock: me.clock, t0, t1, more: grows, version, club_cams: ["court1-north", "court1-south"], shots: [], people: [], contacts: [], flights: [], projections: { A: [], B: [] } } };
    }
    const { a: t0, b: t1, version, step } = far(job), grows = step !== null;
    const scene = { moment: true, court: "court1", clock: me.clock, at: S + job.at, t0: S + t0, t1: S + t1, more: grows, version, club_cams: ["court1-north", "court1-south"], shots: [], people: [], contacts: [], flights: [], projections: { A: [], B: [] } };
    // (from where on it will be there soon, and how far it can get)
    return { state: "ready", version, more: grows, until: S + reach(job, true).at(-1)[1], ...(grows ? { from: S + reach(job).at(-1)[0] } : {}), scene };
  };
  const key = (a) => (a.state === "ready" ? `ready:${a.version}` : a.state);
  async function answer(route) {
    const q = route.request(), url = new URL(q.url()), json = (d, status = 200) => route.fulfill({ status, json: d }).catch(() => {});
    if (url.pathname === "/court/static/court3d.js" || url.pathname === "/court/static/sync3d.js") {
      const name = path.basename(url.pathname);
      me.program.push({ name, when: Date.now() });
      if (file) await sleep(file);
      if (me.files === "silent" || (me.files === "half" && q.resourceType() === "script")) return;
      if (me.files === "502") return route.fulfill({ status: 502, body: "no" }).catch(() => {});
      return route.fulfill({ contentType: "text/javascript", body: STATIC ? fs.readFileSync(path.join(STATIC, name), "utf8") : name === "sync3d.js" ? `(${standIn})(${building})` : "export {};" }).catch(() => {});
    }
    if (url.pathname === "/court/api/3d/seen") { me.seen.push(q.postDataJSON()); return json({ ok: true }); }
    if (url.pathname !== "/court/api/calls/3d") return url.pathname.includes("/api/") ? json({}) : route.fulfill({ contentType: "text/html", body: "<h1>The court website</h1>" }).catch(() => {});
    if (me.says === "silent") return; // (the line is open, and nobody says a word)
    const callKey = (q.method() === "POST" ? q.postDataJSON() : Object.fromEntries(url.searchParams)).key;
    if (q.method() === "POST") {
      const b = q.postDataJSON(), t = callKey ? "the call" : Math.round((Number(b.at) - S) * 10) / 10;
      me.asked.push({ when: Date.now(), t, key: callKey, on: !!b.on, soon: b.soon, next: !!b.next });
      if (!b.soon && lose > 0) { lose--; return route.abort().catch(() => {}); }
      if (live !== null && t > live + (Date.now() - opened) / 1000 + 5) { me.early++; return json({ error: "That moment has not happened yet." }, 404); }
      if (ahead && !jobs.length) make(ahead.at, false, ahead.steps, ahead.fails);
      if (callKey && !by.has(callKey)) by.set(callKey, { key: callKey, at: Number(callKey.split(":").at(-1)), began: Date.now() });
      let job = callKey ? by.get(callKey) : jobs.find((j) => has(j, t));
      if (b.soon && !job && !me.room) return json({ state: "none", clock: me.clock });
      if (b.soon && me.room === "taken") return json({ state: "queued", ahead: 0, watch: true, clock: me.clock });
      job ??= make(t, !!b.on);
      // (a wish stands in the row until somebody waits for it)
      if (me.room === "later" && !job.for) job.began = b.soon ? Infinity : Date.now();
      job.for ||= !b.soon;
      by.set(callKey ?? t, job);
      if (!callKey) by.set(job.at, job); // (from its first answer on the page asks by the moment it was made for)
      return json({ ...state(job), watch: true, clock: me.clock });
    }
    const t = Math.round((Number(url.searchParams.get("at")) - S) * 10) / 10, job = by.get(callKey ?? t), after = url.searchParams.get("after");
    if (!job) return json({ error: "Not asked yet." }, 404);
    for (const end = Date.now() + 5000; key(state(job)) === after && Date.now() < end; ) await sleep(30);
    return json({ ...state(job), watch: true, clock: me.clock });
  }
  /** What was asked for somebody who waits. */
  me.for = () => me.asked.filter((a) => !a.soon);
  return Object.assign(me, { answer });
}
/** In the place of the court website's 3D: a dark field with the second it shows, and a list of what the page did with it. The court itself takes `building` ms; one is kept, and the
 *  next 3D goes on with it, also in the middle; while nobody waits for it, it leaves air between its steps and takes four times as long (sync3d.js). */
function standIn(building) {
  window.__3d = []; window.__warm = [];
  let kept = null;
  const court = (air) => ({ air, part: 0, at: performance.now() });
  const built = (c, air = c.air) => { const t = performance.now(); c.part += (t - c.at) / (c.air ? 4 : 1); c.at = t; c.air = air; return c.part >= building; };
  window.courtsideModel = (box, scene, key) => {
    const el = document.createElement("canvas"), me = { key, made: performance.now(), seeks: [], ends: null };
    el.width = 700; el.height = 480; el.style.cssText = "display:block;width:100%;height:100%;object-fit:contain;background:#14181c";
    box.append(el);
    window.__3d.push(me);
    let begun = false;
    const mine = kept ?? court(false);
    kept = null; built(mine, false);
    localStorage.setItem("padel_3d_used", "1");
    requestAnimationFrame(function first() { if (window.__lose || !built(mine)) requestAnimationFrame(first); else begun = true; });
    return {
      seek(s) {
        const c = el.getContext("2d"), t = scene.t0 + s;
        me.seeks.push([performance.now(), t]);
        c.clearRect(0, 0, 700, 480); c.fillStyle = "#f4f4f1"; c.font = "600 64px system-ui"; c.textAlign = "center"; c.fillText((t % 1000).toFixed(1), 350, 260);
      },
      extend(s) { scene = s; }, ready: () => begun, lost: () => !!window.__lose, destroy() { me.ends = performance.now(); el.remove(); built(mine, true); kept ??= mine; },
      figures: () => ({ gpu: "a stand-in", level: "full", fps: 60, low: 58, ratio: 1, mount_ms: 3, w: box.clientWidth, h: box.clientHeight }),
    };
  };
  // (for whom: false, nobody yet; true, somebody waits; null, nobody does any more)
  window.courtsideWarm = (scene, now) => {
    if (!kept && (!scene || document.hidden || document.querySelector(".rd-model canvas"))) return;
    window.__warm.push([performance.now(), scene && !!now]);
    built(kept ??= court(!now), !now);
  };
}

// ------------------------------------------------------------------------------------------------- the page, and somebody who looks at it
/** Twenty times a second: which camera is large, at which second, and everything that the place of the 3D says. */
function look(then) {
  window.__look = [];
  addEventListener("click", () => { window.__tap = performance.now(); }, true);
  const text = (s) => document.querySelector(s)?.innerText.trim() ?? "", lit = (s) => { const e = document.querySelector(s); return e && Number(getComputedStyle(e).opacity) > 0.05 ? text(s) : ""; };
  setInterval(() => {
    const on = Object.entries(window.__replay ?? {}).filter(([, p]) => p.video.offsetParent), wait = document.querySelector(".rd-stage .rd-wait"), wall = on[0]?.[1].wallNow();
    window.__look.push({ t: performance.now(), cams: on.map(([c]) => c.split("-").at(-1)).join("+"), at: wall == null ? null : (wall - then) / 1000, paused: on[0]?.[1].video.paused,
      wait: wait ? Number(getComputedStyle(wait).opacity) : 0, lit: wait ? [...wait.querySelectorAll("img")].map((i) => Number(Number(getComputedStyle(i).opacity).toFixed(2))) : [],
      there: document.querySelector(".rd-model")?.dataset.ready === "true", end: lit(".rd-outside"), why: lit(".rd-retry"), word: text(".rd-stage .ez-where, .rd-stage .rd-onecam"), says: text(".rd-stage .rd-progress"),
      high: Math.round(on[0]?.[1].video.getBoundingClientRect().height), over: text(".rd-hole"), line: text(".rd-status") });
  }, 50);
}
const launch = () => chromium.launch({ ...(process.env.CHROME ? { executablePath: process.env.CHROME, headless: false } : { channel: "chrome", headless: true }), args: [...(process.env.CHROME ? ["--headless=new"] : []), "--mute-audio", ...(process.env.GPU ? ["--enable-gpu", "--ignore-gpu-blocklist", "--use-angle=d3d11"] : ["--disable-gpu", ...(STATIC ? ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] : [])])] });
const chrome = await launch();
async function open(pc, { size = [720, 1280], who = SCREEN, lang = "en", from = 30, paused = false, motion = "no-preference", scale = 1, slower = 1, browser = chrome, keeps = null, drawn = null, also = null } = {}) {
  const context = await browser.newContext({ locale: "en-GB", viewport: { width: size[0], height: size[1] }, hasTouch: true, reducedMotion: motion, deviceScaleFactor: scale });
  await context.addCookies([{ name: "padel_lang", value: lang, url: HERE }]);
  const page = await context.newPage();
  page.errors = [];
  if (slower > 1) await (await context.newCDPSession(page)).send("Emulation.setCPUThrottlingRate", { rate: slower });
  page.on("pageerror", (e) => page.errors.push(e.message));
  await page.addInitScript(look, then);
  if (keeps) await page.addInitScript((all) => { for (const [k, v] of Object.entries(all)) localStorage.setItem(k, v); }, keeps);
  if (also) await page.addInitScript(also);
  await page.route((u) => u.href.startsWith(`${HERE}/court/`) || u.href.startsWith(OWN), (r) => pc.answer(r));
  if (pc.marks) await page.route((u) => u.pathname === "/api/overlay/marks", (r) => r.fulfill({ json: { games: pc.marks } }));
  if (drawn) await page.route((u) => u.pathname === "/api/overlay/available", (r) => r.fulfill({ json: { cameras: { "court1-north": { static: false, first: null, last: null, kind: "full", spans: [drawn.map((t) => then + t * 1000)] } } } }));
  await page.goto(door(who, `/courts/${who.court ?? "court1"}?at=${then + from * 1000}${paused ? "&paused=1" : ""}&debug`));
  await page.waitForFunction(() => document.querySelector("[data-deck]") && [...document.querySelectorAll("video")].some((v) => v.offsetParent && v.readyState >= 2 && !v.seeking), null, { timeout: 20_000 });
  await sleep(1500);
  return page;
}
const key3d = (page) => page.locator(".ez-3d, .rd-tabs button:has-text('3D')").filter({ visible: true }).first();
/** One touch on 3D: when it was (the page's clock). */
async function tap(page) { await key3d(page).click(); return page.evaluate(() => window.__tap); }
const seenSince = (page, t) => page.evaluate((t) => window.__look.filter((s) => s.t >= t), t);
const models = (page) => page.evaluate((S) => (window.__3d ?? []).map((m) => ({ made: m.made, ends: m.ends, first: m.seeks[0] && [m.seeks[0][0], m.seeks[0][1] - S], n: m.seeks.length })), then / 1000);
/** By how much the picture moved between two moments of the page's clock. */
const moved = (all, a, b) => { const s = all.filter((x) => x.at !== null && x.t >= a && x.t <= b); return s.length < 2 ? NaN : s.at(-1).at - s[0].at; };
/** For how long it stood in one piece after second `from` of the films (s). */
function stood(all, from) {
  let most = 0, since = null;
  for (const [i, s] of all.entries()) {
    if (s.at === null || s.at < from) continue;
    if (i && all[i - 1].at !== null && Math.abs(s.at - all[i - 1].at) < 0.005) most = Math.max(most, s.t - (since ??= all[i - 1].t)); else since = null;
  }
  return most / 1000;
}
/** For how long the place of the 3D was without one (s). */
const bare = (all) => (all.filter((s) => !s.there || s.why || s.end || s.wait > 0.5).length * 50) / 1000;
/** An OUT of a game at second `t` of the films. */
const out = (t) => [{ run: "g1", start: { t: then, cam: "court1-north" }, sides: { 1: "n", 2: "s" }, marks: [{ type: "call", t: then + t * 1000, cam: "court1-north", key: `1:double:${(then / 1000 + t).toFixed(2)}`, side: 1, call: "OUT", kind: "double", how: "agree", by: null, corrected: false }] }];
/** The picture plays past the ball, up to second `to`: what was on the page from a tap on 3D at second `at` on. */
async function pastTheBall(pc, { at = 37, from = 36, to = 50 } = {}) {
  const page = await open(pc, { from });
  await until(() => page.evaluate((at) => window.__look.at(-1).at >= at, at), 30_000);
  const t = await tap(page);
  await until(() => page.evaluate((to) => window.__look.at(-1).at > to, to), 45_000);
  const all = await seenSince(page, t);
  await page.context().close();
  return { page, all, asked: pc.for().map((a) => `${a.t}${a.next ? " next" : ""}`).join(", ") };
}
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `${name}.png`) }); };
const s1 = (ms) => (ms / 1000).toFixed(1);

const parts = {
  /** The first 3D after START: seventeen seconds. */
  async evening() {
    const pc = computer({ first: 17_000, more: 3500 }), page = await open(pc);
    const t = await tap(page);
    const shown = await until(() => page.evaluate(() => window.__look.find((s) => s.there)?.t), 30_000);
    await sleep(14_000);
    const all = await seenSince(page, t), m = (await models(page))[0], held = all.filter((s) => s.t > t + 300 && s.t < shown);
    check(!!shown && Math.abs(moved(all, t + 300, shown - 50)) < 0.05, "the first 3D takes 17 s: the picture stands for as long as that, at the moment of the tap", `${s1(shown - t)} s, moved ${moved(all, t + 300, shown - 50).toFixed(2)} s`);
    check(held.filter((s) => s.wait > 0.9).length > held.length * 0.9 && held.every((s) => !s.end && !s.why), "with the waiting picture, and no other word", held.at(-1)?.says.replace(/\s+/g, " "));
    check(Math.abs(m.first[1] - held.at(-1).at) < 0.12 && moved(all, shown + 300, shown + 3300) > 2.7, "then both play on from there", `3D from ${m.first[1].toFixed(2)}, picture at ${held.at(-1).at.toFixed(2)}, and ${moved(all, shown + 300, shown + 3300).toFixed(1)} s in the next three`);
    check(all.every((s) => !s.end) && all.filter((s) => s.t > shown + 500).every((s) => s.there && !s.why && s.wait < 0.05), "for the whole time nobody is told that the 3D ends, or asked to make a new one");
    const asked = pc.for();
    check(asked.length && asked.slice(1).every((a) => a.next) && asked.length <= 2, "one chain of seconds was asked for, not the same ones again", asked.map((a) => `${a.t}${a.next ? " next" : ""}`).join(", "));
    check(pc.seen.length === 1 && pc.seen[0].made === "made" && Math.abs(pc.seen[0].tap_ms - (shown - t)) < 250 && pc.seen[0].from === "replay" && pc.seen[0].court === "court1" && pc.seen[0].fps === 60, "the court's computer is told how it went, once", JSON.stringify(pc.seen));
    await key3d(page).click();
    await sleep(600);
    check(pc.seen.length === 1 && !page.errors.length, "and not again when it is closed", page.errors.join());
    await page.context().close();
  },
  /** The first tap, on a device as slow as the court's own screen: each file of the 3D's program takes 0.9 s, building the court two and a half (four times that while nobody waits for
   *  it). (2 January 2027, the first real game with this 3D: the seconds were there, and then the program came, and then it built the court. 10.7 s.) */
  async first() {
    const slow = { first: 2600, more: 400, file: 900, building: 2500 }, calm = { ...slow, building: 900 }, desk = { size: [1180, 820], who: STAFF };
    const shown = (page, t) => until(() => page.evaluate((t) => window.__look.find((s) => s.t > t && s.there && !s.wait)?.t, t), 20_000);
    const warmed = (page) => page.evaluate(() => window.__warm?.map(([t, now]) => [t - window.__look[0].t, now]) ?? null), program = (page) => until(() => warmed(page), 12_000);
    const begun = (page) => until(async () => (await warmed(page))?.length, 12_000), quiet = (page, t, there) => seenSince(page, t).then((all) => all.filter((s) => s.t > t + 300 && s.t < there).every((s) => !s.end && !s.why));
    const end = async (page) => { check(!page.errors.length, "no error on the page", page.errors.join()); await page.context().close(); };
    const cases = [async () => {
      const pc = computer({ ...calm, room: true }), page = await open(pc, { from: 60 }), built = await begun(page);
      await sleep(4 * calm.building + 300);
      // (from the moment when its building began: before that the picture itself had to come)
      const [[since, now]] = await warmed(page), zero = await page.evaluate(() => window.__look[0].t), all = await seenSince(page, zero + since), t = await tap(page), there = await shown(page, t);
      check(!!built && now === false && all.every((s) => !s.paused) && moved(all, 0, 1e9) > 3.3, "on the court's own screen it is all built before anybody taps, and the picture plays on meanwhile",
        `begun ${s1(since)} s after the page${now ? " as if somebody waited" : ""}, then ${moved(all, 0, 1e9).toFixed(1)} s of film in ${s1(all.at(-1).t - all[0].t)} s, it stood at ${all.filter((s) => s.paused).map((s) => s1(s.t - all[0].t)).join()}`);
      check(!!there && there - t < 500, "then the first tap finds it", `${Math.round(there - t)} ms`);
      await end(page);
    }, async () => {
      const pc = computer({ ...slow, room: true }), page = await open(pc, { from: 60 });
      await begun(page); await sleep(2500);
      const t = await tap(page), there = await shown(page, t);
      check(!!there && there - t < 3000, "tapped while it is being built: the rest of it comes without the air", `${s1(there - t)} s (with it: 7.5)`);
      await end(page);
    }, async () => {
      const pc = computer({ ...slow, room: true }), page = await open(pc, { ...desk, from: 60 }), ready = await program(page);
      await sleep(1000);
      check(!!ready && !(await warmed(page)).length && pc.for().length === 0, "on a computer where nobody has opened one yet: its program is there, and nothing is built for nobody");
      await page.keyboard.press("j"); await page.keyboard.press("j");
      const t = await tap(page), there = await shown(page, t);
      check(!!there && there - t < 3600, "the first tap there, at a moment nobody asked for: the court is built while its seconds are made", `${s1(there - t)} s (one after the other: 2.6 + 2.5)`);
      await key3d(page).click(); await sleep(600);
      // (drawn is when the 3D is there; the waiting picture over it fades away after that)
      const told = pc.seen.at(-1), drawn = (await seenSince(page, t)).find((s) => s.there)?.t;
      check(told && Math.abs(told.tap_ms - (drawn - t)) < 250 && told.data_ms > 1500 && told.data_ms <= told.tap_ms, "and the court's computer is told how much of that was waiting for the seconds", JSON.stringify({ tap_ms: told?.tap_ms, data_ms: told?.data_ms }));
      await page.reload();
      check(!!(await until(async () => (await warmed(page))?.length, 15_000)), "from then on it is built ahead here too");
      await end(page);
    }, async () => {
      const pc = computer(slow), page = await open(pc, { from: 60 }), t = await tap(page), there = await shown(page, t);
      check(!!there && there - t < 5200, "a tap right after the page has opened, and nothing is there yet: program and court come while the seconds are made", `${s1(there - t)} s (one after the other: 2.6 + 1.8 + 2.5)`);
      check(await quiet(page, t, there), "and no other word is said");
      check(pc.program.filter((p) => p.name === "court3d.js").length === 1, "and on a line that works the program is asked for once", JSON.stringify(pc.program.map((p) => [p.name, p.when - pc.program[0].when])));
      await end(page);
    }, async () => {
      const pc = computer({ ...slow, room: true, file: 1800 }), page = await open(pc, { ...desk, from: 60 });
      await tap(page); await sleep(250); await tap(page); // (on, and off again)
      await program(page); await sleep(500);
      check(!(await warmed(page)).length, "closed again before the program is there: nothing is built for nobody");
      await page.keyboard.press("j"); await page.keyboard.press("j"); // (where its seconds are not there yet)
      await tap(page); await until(async () => (await warmed(page)).length, 5000); await tap(page);
      check(JSON.stringify((await warmed(page)).map(([, now]) => now)) === "[true,null]", "closed while it is being built: the rest of it takes its time", JSON.stringify(await warmed(page)));
      await end(page);
    }, async () => {
      const pc = computer({ ...slow, room: true }), page = await open(pc, { ...desk, from: 60 });
      await program(page); await page.keyboard.press("j"); await page.keyboard.press("j");
      const is = (n) => until(async () => (await warmed(page)).length === n, 5000);
      await tap(page); await is(1);
      await page.keyboard.press("f"); await is(2);
      await page.keyboard.press("f"); await is(3);
      check(JSON.stringify((await warmed(page)).map(([, now]) => now)) === "[true,null,true]", "so it does in full screen, where nobody sees the 3D's place, and after it somebody waits again", JSON.stringify(await warmed(page)));
      // (back to the courts: the same page of the browser goes on, and the 3D with it)
      await page.evaluate(() => { window.__same = true; });
      await page.locator(".rd-top a[aria-label]").first().click(); await until(() => page.evaluate(() => !document.querySelector("[data-deck]")), 10_000);
      check(await page.evaluate(() => window.__same === true && window.__warm.at(-1)[1] === null), "and when Replay is left in the middle of it", JSON.stringify(await page.evaluate(() => [location.pathname, window.__same, window.__warm])));
      await end(page);
    }, async () => {
      // (the 3D of an OUT was made at its signal: it comes with the first answer. The page opens at the ball, where nobody asks for other seconds)
      const pc = computer({ ...calm, first: 100, own: 100, marks: out(70) }), page = await open(pc, { from: 69, paused: true, keeps: { padel_3d_used: "1" }, ...desk }), built = await begun(page);
      await sleep(4 * calm.building + 300);
      const t = await tap(page), there = await shown(page, t), asked = pc.asked.map((a) => a.key ?? a.t);
      check(!!built && !!there && there - t < 700 && asked.length === 1 && String(asked[0]).includes("double"), "opened at an OUT: the court is there all the same, and its own 3D goes into it", `${Math.round(there - t)} ms, asked for ${asked.join(", ")}`);
      await end(page);
    }, async () => {
      const pc = computer({ ...calm, first: 100, room: true }), page = await open(pc, { from: 60, drawn: [0, 200] }), built = await begun(page);
      check(!!built && pc.asked.length > 0 && !pc.for().length, "beside a game that has drawings of its own: built ahead too, and its seconds are asked for", pc.asked.map((a) => a.t).join());
      await sleep(4 * calm.building + 300);
      const t = await tap(page), there = await shown(page, t);
      check(!!there && there - t < 500, "and the first tap finds it there too", `${Math.round(there - t)} ms`);
      await end(page);
    }, async () => {
      // (the line goes dead at the tap, and is there again two and a half seconds later: nobody has to tap once more)
      const pc = computer({ first: 100, room: true }); pc.files = "silent";
      const page = await open(pc, { from: 60 }), t = await tap(page);
      await sleep(2500); pc.files = null;
      const there = await shown(page, t);
      check(!!there && there - t < 6500 && await quiet(page, t, there), "its program hangs on a line that is dead at the tap and comes back: asked for again by itself", `${s1(there - t)} s after the tap, ${pc.program.length} requests`);
      await end(page);
    }, async () => {
      // (the line was dead when the page asked for the program, and it is there again at the tap)
      const pc = computer({ first: 100, room: true }); pc.files = "silent";
      const page = await open(pc, { from: 60 });
      await until(() => pc.program.length, 8000); pc.files = null;
      const asked = pc.program[0]?.when, t = await tap(page), at = Date.now(), there = await shown(page, t);
      check(!!there && there - t < 3000 && await quiet(page, t, there), "its program hung on a line that was dead: a second and a half after that it is asked for once more, and nobody is told that the computer does not answer", `${s1(there - t)} s after the tap, ${s1(at - asked + there - t)} s after the first request, ${pc.program.length} requests`);
      await end(page);
    }];
    // (five pages at a time: with ten in one browser the pictures themselves come late)
    for (const some of [cases.slice(0, 5), cases.slice(5)]) await Promise.all(some.map((f) => f()));
  },
  /** (with STATIC and GPU) The real 3D, on a processor six times slower than this one: building it ahead takes no picture from the one that plays. In the look of the court's own
   *  screen it is built beside it; with reflections it waits until the picture stands. Each in a browser of its own: the card's programs are kept in it. */
  async real() {
    if (!STATIC || !process.env.GPU) return void check(false, "needs STATIC and GPU");
    for (const level of ["light", "plain"]) {
      const browser = await launch(), pc = computer({ first: 400, more: 300, room: true });
      const page = await open(pc, { from: 60, slower: 6, browser, keeps: { padel_3d_level: JSON.stringify({ level, fixed: true }) }, also: () => {
        const lost = () => [...document.querySelectorAll("video")].reduce((n, v) => n + v.getVideoPlaybackQuality().droppedVideoFrames, 0);
        window.__built = []; new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__built.push({ t: e.startTime, long: e.duration }); }).observe({ type: "longtask" });
        setInterval(() => window.__built.push({ t: performance.now(), on: !!document.querySelector("body > div[aria-hidden] .c3d"), lost: lost() }), 50);
      } });
      const all = () => page.evaluate(() => window.__built), last = async () => (await all()).filter((s) => "on" in s);
      await until(async () => (await last()).some((s) => s.on), 15_000);
      const gone = (ms) => until(async () => !(await last()).at(-1).on, ms);
      if (level === "light") await gone(30_000); else {
        await sleep(6000);
        check((await last()).at(-1).on, "with reflections it is not built beside a picture that plays");
        await page.keyboard.press(" ");
        check(!!(await gone(30_000)), "but as soon as the picture stands");
        await page.keyboard.press(" ");
      }
      await sleep(3000);
      const a = await all(), seen = a.filter((s) => "on" in s), on = seen.filter((s) => s.on), [t0, t1] = [on[0].t, on.at(-1).t];
      // (up to a moment: as the last look before it says. It begins between two looks, and what it took is counted a little later)
      const at = (t) => seen.filter((s) => s.t <= t).at(-1).lost, lost = (x, y) => at(y) - at(x), before = lost(seen[0].t, t0 - 1), built = lost(t0 - 1, t1 + 300), after = lost(t1 + 300, 1e12);
      const long = a.filter((s) => s.long && s.t + s.long > t0 - 50 && s.t < t1).map((s) => Math.round(s.long)).sort((x, y) => y - x);
      check(built <= 2, `${level}: made ahead, it takes no picture from the one that plays`, `${s1(t1 - t0)} s, ${built} lost then, ${before} before, ${after} after; the page's own longest breaks: ${long.slice(0, 5).join(", ")} ms`);
      const t = await tap(page), there = await until(() => page.evaluate((t) => window.__look.find((s) => s.t > t && s.there && !s.wait)?.t, t), 15_000);
      await sleep(3000); await shot(page, `real_${level}`); await key3d(page).click(); await sleep(600);
      check(!!there && there - t < 1000, `${level}: and the first tap finds it`, `${Math.round(there - t)} ms; ${JSON.stringify(pc.seen.at(-1))}`);
      check(pc.seen.at(-1)?.level === level && pc.seen.at(-1)?.ahead_lost !== undefined, `${level}: and the court's computer is told what it cost`, String(pc.seen.at(-1)?.ahead_lost));
      check(!page.errors.length, "no error on the page", page.errors.join());
      await browser.close();
    }
  },
  /** Six seconds take seven and a half to make: the picture has to wait in the middle. */
  async slow() {
    const pc = computer({ first: 800, more: 7500 }), page = await open(pc);
    const t = await tap(page);
    await sleep(22_000);
    const all = (await seenSince(page, t)).filter((s) => s.t > t + 1500);
    const waited = all.filter((s) => s.word === words("rd.loadingMore")), ran = all.at(-1).at - all[0].at;
    check(waited.length > 20 && ran > 12, "seconds that are made slower than they play: the picture waits for the next ones and goes on", `waited ${s1(waited.length * 50)} s, played ${ran.toFixed(1)} s`);
    check(all.every((s) => s.there && !s.end && !s.why && s.wait < 0.05), "its 3D stays on the page for all of it, and nothing else is said");
    check(pc.for().length <= 2, "and one chain of seconds was asked for", pc.for().map((a) => a.t).join(", "));
    await page.context().close();
  },
  /** At double speed, just behind the live picture. */
  async twice() {
    // (the first seconds of a game: what comes next is asked for 22 s ahead, and more than five of those have not happened)
    const pc = computer({ first: 400, more: 1200, live: 30 + 14 }), page = await open(pc, { size: [1440, 900], who: STAFF });
    const speed = page.getByRole("button", { name: "2×", exact: true }).or(page.getByRole("button", { name: "2x", exact: true })).filter({ visible: true }).first();
    await speed.click();
    const t = await tap(page);
    await sleep(14_000);
    const all = (await seenSince(page, t)).filter((s) => s.t > t + 1500), early = words("rd.notYet" in DICT ? "rd.notYet" : "rd.cannotMoment"), said = [...new Set(all.map((s) => s.why || s.end).filter(Boolean))];
    check(pc.early > 0 && said.every((x) => x === words("rd.notHere")) && !said.includes(early), "at double speed just behind the live picture: what has not happened yet is asked for again, and nobody is told", `${pc.early} times too early, said ${said.join(" / ") || "nothing"}`);
    check(pc.early < 12 && all.filter((s) => s.there && !s.why && !s.end).length > all.length * 0.9, "and its 3D stays on the page", `${pc.asked.length} questions in 14 s, seen ${Math.round((100 * all.filter((s) => s.there && !s.why && !s.end).length) / all.length)} %, at ${all.at(-1).at.toFixed(1)}`);
    await page.context().close();
  },
  /** It was made before the tap. */
  async fast() {
    const pc = computer({ first: 0, more: 300, room: true }), page = await open(pc);
    const t = await tap(page);
    await sleep(2500);
    const all = await seenSince(page, t), shown = all.find((s) => s.there)?.t;
    check(!!shown && shown - t < 250 && Math.max(...all.map((s) => s.wait)) < 0.02, "a 3D that is there already comes at once, without a waiting picture", `${Math.round(shown - t)} ms, light ${Math.max(...all.map((s) => s.wait))}`);
    check(moved(all, t, t + 2000) > 1.6 && all.every((s) => !s.end && !s.why), "and the picture plays on", `${moved(all, t, t + 2000).toFixed(2)} s in two`);
    await key3d(page).click();
    await sleep(500);
    check(pc.seen.length === 1 && pc.seen[0].made === "there" && pc.seen[0].tap_ms < 250, "closed before its ten seconds: told then", JSON.stringify(pc.seen));
    await page.context().close();
  },
  /** It cannot be made, or there is no recording, or nobody answers. */
  async cannot() {
    for (const [says, sentence, again, most] of [["fails", "rd.failedMoment", true, 2000], ["no_footage", "rd.noFootageMoment", false, 2000], ["silent", "rd.courtDownVideo", true, 12_000]]) {
      const pc = computer({ says }), page = await open(pc);
      const t = await tap(page);
      const told = await until(() => page.evaluate(() => window.__look.find((s) => s.why)?.t), 15_000);
      await sleep(3500);
      const all = await seenSince(page, t), why = all.at(-1).why;
      check(!!told && told - t < most && why.startsWith(words(sentence)) && why.includes(words("c.tryAgain")) === again, `"${says}": one sentence says so${again ? ", and that one may try again" : ""}`, `after ${s1(told - t)} s: ${why.replace(/\s+/g, " ")}`);
      check(moved(all, told + 300, told + 3300) > 2.6 && all.every((s) => !s.end), "the picture plays on beside it", `${moved(all, told + 300, told + 3300).toFixed(1)} s in three`);
      check(!pc.seen.length, "no 3D was seen, and none is told of");
      await shot(page, `cannot_${says}`);
      if (says === "fails") {
        pc.says = null;
        await page.locator(".rd-retry button").click();
        const good = await until(() => page.evaluate(() => window.__look.at(-1).there), 6000);
        check(!!good && pc.for().length <= 3, "try again: now it is made", pc.for().map((a) => a.t).join(", "));
      }
      if (says === "no_footage") {
        // (the camera beside it made large: the 3D's reason is not about that picture, until somebody wants drawings on it)
        const over = async () => { await sleep(1500); return page.evaluate(() => window.__look.at(-1).over); };
        await page.locator(".tile-full:visible").first().click();
        const plain = await over();
        await page.locator(".ez-drawings").click();
        const wanted = await over();
        check(!plain && wanted.startsWith(words(sentence)), "why there is no 3D is not said over the picture in full; why there are no drawings is", `"${plain}", "${wanted}"`);
      }
      await page.context().close();
    }
  },
  /** Nobody recorded anything for twelve seconds. */
  async hole() {
    const pc = computer({ first: 700, more: 500, hole: HOLE }), page = await open(pc, { who: { ...SCREEN, court: "court2" }, from: 66 });
    const t = await tap(page);
    const over = await until(() => page.evaluate(() => { const s = window.__look.at(-1); return s.at > 97 && s.t; }), 30_000);
    const all = await seenSince(page, t), texts = [...new Set(all.map((s) => s.why).filter(Boolean))];
    check(!!over && all.at(-1).there, "a hole in the recording: the picture goes on behind it, and its 3D too", `at ${all.at(-1).at?.toFixed(1)} s`);
    check(all.every((s) => !s.end) && texts.every((x) => x === words("rd.noFootageMoment") || x === words("rd.notHere")), "nobody is asked to make a new one", texts.join(" / ") || "nothing was said");
    await page.context().close();
  },
  /** The camera whose clock is true stands beside the 3D. */
  async clock() {
    const pc = computer({ first: 2500, clock: "B" }), page = await open(pc);
    const before = await page.evaluate(() => window.__look.at(-1).cams);
    const t = await tap(page);
    await until(() => page.evaluate(() => window.__look.at(-1).there), 8000);
    await sleep(1500);
    const all = await seenSince(page, t), cams = all.map((s) => s.cams).filter((c, i, a) => c !== a[i - 1]);
    check(cams.at(-1) === "south" && all.find((s) => s.cams === "south").t - t < 600, `the south camera's clock is true: that one is beside the 3D from the first answer on`, `${before} -> ${cams.join(" -> ")}, after ${Math.round(all.find((s) => s.cams === "south")?.t - t)} ms`);
    const m = (await models(page))[0], shown = all.find((s) => s.there);
    check(Math.abs(m.first[1] - shown.at) < 0.15, "and both are at the same moment", `3D ${m.first[1].toFixed(2)}, picture ${shown.at.toFixed(2)}`);
    await key3d(page).click();
    await sleep(700);
    check((await page.evaluate(() => window.__look.at(-1).cams)) === before, "closed, the page is as it was", before);
    await page.context().close();
  },
  /** Closed while it is being made. */
  async closed() {
    const pc = computer({ first: 9000 }), page = await open(pc);
    await tap(page);
    await sleep(2500);
    const t = await tap(page);
    await sleep(2500);
    const all = await seenSince(page, t);
    check(moved(all, t + 400, t + 2400) > 1.7 && !all.at(-1).wait, "closed while it is being made: the picture plays on at once", `${moved(all, t + 400, t + 2400).toFixed(1)} s in two`);
    check(!pc.seen.length, "nothing is told of a 3D that nobody saw");
    await page.context().close();
  },
  /** The graphics chip is taken away from the page, or does not build it at all. */
  async lost() {
    const pc = computer({ first: 300, more: 300 }), page = await open(pc), lose = (v) => page.evaluate((v) => { window.__lose = v; return performance.now(); }, v);
    const told = (t) => until(() => page.evaluate((t) => window.__look.find((s) => s.t > t && s.why)?.t, t), 9000), there = (t) => until(() => page.evaluate((t) => window.__look.find((s) => s.t > t && s.there && !s.why)?.t, t), 6000);
    await lose(true);
    const t = await tap(page), a = await told(t);
    await sleep(2500);
    let all = await seenSince(page, t);
    check(!!a && a - t < 5500 && all.at(-1).why.startsWith(words("rd.failed3d")) && all.at(-1).why.includes(words("c.tryAgain")), "a device that cannot build it says so, and that it may be tried again", `after ${s1(a - t)} s: ${all.at(-1).why.replace(/\s+/g, " ")}`);
    check(all.every((s) => s.t < a || s.wait < 1) && moved(all, a + 300, a + 2300) > 1.6, "the waiting picture goes, and the video plays on", `${moved(all, a + 300, a + 2300).toFixed(1)} s in two`);
    let from = await lose(false);
    await page.locator(".rd-retry button").click();
    check(!!(await there(from)), "tried again: there it is");
    await sleep(500);
    from = await lose(true); await sleep(1500); await lose(false); await sleep(3500);
    all = await seenSince(page, from);
    check(all.every((s) => s.there && !s.why), "taken away for a second and a half: nothing is said, it goes on by itself");
    from = await lose(true);
    const b = await told(from);
    check(!!b && b - from > 2500 && b - from < 4500, "taken away for good: said after three seconds", `${s1(b - from)} s`);
    check(!page.errors.length, "no error on the page", page.errors.join());
    await page.context().close();
  },
  /** The 3D's own program does not come from the court website: refused, or never answered. */
  async program() {
    for (const [files, most] of [["502", 2500], ["silent", 12_500], ["half", 12_500]]) {
      const pc = Object.assign(computer({ first: 300, more: 300 }), { files }), page = await open(pc), t = await tap(page);
      const told = await until(() => page.evaluate(() => window.__look.find((s) => s.why)?.t), 15_000);
      await sleep(2500);
      const all = await seenSince(page, t), why = all.at(-1).why;
      check(!!told && told - t < most && why.startsWith(words("rd.courtDownVideo")) && why.includes(words("c.tryAgain")), `the 3D's program, "${files}": it is the connection, and it may be tried again`, `after ${s1(told - t)} s: ${why.replace(/\s+/g, " ")}`);
      check(moved(all, told + 300, told + 2300) > 1.6, "the picture plays on beside it");
      // (a script that hangs half-way: the browser holds on to that one until the page is loaded anew)
      if (files === "half") { await page.context().close(); continue; }
      pc.files = null;
      await page.locator(".rd-retry button").click();
      check(!!(await until(() => page.evaluate(() => window.__look.at(-1).there), 6000)) && !page.errors.length, "tried again: there it is", page.errors.join());
      await page.context().close();
    }
  },
  /** An OUT has a 3D of its own, which ends one and a half seconds after the ball at first. (1 January 2027: the picture stood there for 30 s whenever the seconds after
   *  that did not come, or when nobody told the page of them.) */
  async call() {
    const pc = computer({ first: 500, own: 4000, marks: out(40) }), page = await open(pc, { size: [1180, 820], who: STAFF, from: 40, paused: true }), now = () => page.evaluate(() => window.__look.at(-1));
    await tap(page);
    await until(async () => (await now()).there, 8000);
    for (let i = 0; i < 2; i++) { await page.keyboard.press("Shift+ArrowRight"); await sleep(400); }
    const since = await page.evaluate(() => performance.now());
    await sleep(6000);
    const s = await now(), held = (await seenSince(page, since)).filter((x) => x.wait > 0.5).length;
    check(held > 20 && Math.abs(s.at - 42) < 0.1 && s.there && !s.wait && !s.why && !s.end, "the picture stands two seconds after the ball before those are made: its 3D comes there by itself", `at ${s.at.toFixed(1)}: ${s.says || s.why || s.end || "it is there"}`);
    await page.context().close();
    for (const [what, set] of [
      ["the seconds after it are there, the rally before it is still being made: the picture goes on into the next 3D", { own: 6000, more: 300, pieces: [[-4, 6.5], [-9, 6.5], [-14, 6.5]] }],
      ["the seconds after it cannot be made: the next 3D takes over", { own: 1000, more: 300, pieces: [[-4, 1.5], [-9, 1.5], [-14, 1.5]] }],
      ["another 3D of these seconds is there already: the picture goes on in it, and no word is said", { own: 8000, more: 200, room: true, from: 30 }],
      ["the 3D cannot be shown at all: the video plays on, as it says", { own: 1500, more: 300, files: "502" }],
    ]) {
      // (with the next seconds it tries the 3D's program once more, for a picture or two without a word)
      const { files = null, from, ...how } = set, { page, all, asked } = await pastTheBall(Object.assign(computer({ first: 500, marks: out(40), ...how }), { files }), { from }), after = all.filter((s) => s.at > 40.5);
      check(after.at(-1).at > 50 && stood(all, 40.5) < 2.5 && (files ? after.filter((s) => !s.why.startsWith(words("rd.courtDownVideo"))).length < 3 : bare(after) < 0.7) && !page.errors.length, what, `stood ${stood(all, 40.5).toFixed(1)} s, ${bare(after).toFixed(1)} s without a 3D; asked for ${asked}${page.errors.join()}`);
    }
  },
  /** A game is on: what nobody waits for yet has to wait, and only the newest place that anybody looks at is kept. Then somebody taps. (The page took its own wish for
   *  something that was on its way, and the picture stood for 30 s.) */
  async wish() {
    for (const [room, what] of [["later", "what the page asked for before the tap is never made"], ["taken", "what the page asks for before the tap is thrown out each time"]]) {
      const pc = computer({ first: 500, own: 300, more: 300, room, marks: out(40) }), { all, asked } = await pastTheBall(pc, { from: 30, to: 53 }), after = all.filter((s) => s.at > 40.5);
      check(pc.asked.some((a) => a.soon) && after.at(-1).at > 53 && stood(all, 40.5) < 2.5 && bare(after) < 0.7, `${what}: after the tap the next seconds are asked for anew, and the 3D goes on`, `stood ${stood(all, 40.5).toFixed(1)} s, ${bare(after).toFixed(1)} s without a 3D; asked for ${asked}`);
    }
  },
  /** Ten seconds back, and a second later forth again, while its 3D is being made. */
  async away() {
    const pc = computer({ first: 4000, more: 500 }), page = await open(pc, { size: [1180, 820], who: STAFF, from: 60, paused: true });
    await tap(page);
    await sleep(1500);
    await page.keyboard.press("j"); await sleep(1000); await page.keyboard.press("l");
    await sleep(7000);
    const s = await page.evaluate(() => window.__look.at(-1));
    check(Math.abs(s.at - 60) < 0.2 && s.there && !s.wait && !s.why, "away and back while it is being made: it comes", `at ${s.at.toFixed(1)}: ${s.says.replace(/\s+/g, " ") || s.why || "it is there"}`);
    await page.context().close();
  },
  /** The picture stands, and a finger on the line finds another place, rests there and lets go (2 January 2027: nobody asked for the 3D of that place, and "No 3D for these
   *  seconds." stayed on the screen). On the players' keys and in the whole deck, at a few places: one in five got its 3D all the same, where the finger's own time and the
   *  picture under it lie in two tenths of a second. */
  async rest() {
    const keys = [[720, 1280], SCREEN, ".ez-rail", "the players' line"], deck = [[1440, 900], STAFF, "[role=slider]", "the whole deck's line"];
    await Promise.all([[...keys, 0.02], [...keys, 0.035], [...keys, 0.05], [...deck, 0.03], [...deck, 0.06]].map(async ([size, who, line, name, where]) => {
      const pc = computer({ first: 600, more: 300 }), page = await open(pc, { size, who, from: 60 }), now = () => page.evaluate(() => window.__look.at(-1));
      await tap(page);
      await until(async () => (await now()).there, 8000);
      await sleep(900);
      if (who === SCREEN) await page.locator(".ez-play").click(); else await page.keyboard.press("k");
      await sleep(600);
      const before = pc.for().length, r = await page.locator(line).filter({ visible: true }).first().boundingBox(), y = r.y + r.height / 2;
      await page.mouse.move(r.x + r.width * 0.3, y); await page.mouse.down();
      await page.mouse.move(r.x + r.width * where, y, { steps: 6 }); // (before the tap: a 3D of a picture that plays has nothing of it)
      await sleep(900);
      const t = await page.evaluate(() => performance.now());
      await page.mouse.up();
      await sleep(3000);
      const s = await now(), all = (await seenSince(page, t)).filter((x) => x.t > t + 1500);
      check(s.paused && s.at < 60 && pc.for().length === before + 1 && s.there && !s.why && !s.end && all.every((x) => !x.why && !x.end), `${name}: it rests at another place and lets go, and the 3D of that place comes by itself`, `at ${s.at?.toFixed(1)}: ${s.why || s.end || (s.there ? "it is there" : s.says)}, asked for ${pc.for().map((a) => a.t).join(", ")}`);
      check(!page.errors.length, "no error on the page", page.errors.join());
      await page.context().close();
    }));
  },
  /** The picture stands, its 3D grows, and somebody steps back: two seconds, which the same 3D reaches after the ones behind the tap (they are not asked for again), and
   *  five, which get one of their own. (2 January 2027: "The 3D begins later." until it came, and Play ran on without it.) Or those two seconds cannot be made with it: then
   *  they get one of their own too, also where nothing moves and nobody taps. */
  async back() {
    const again = " a 3D of their own by themselves";
    for (const [steps, play, what, torn = "", ahead = null] of [[2, false, "two seconds back: the waiting picture until they are there, and no other word"], [5, false, "five seconds back: they have a 3D of their own"], [2, true, "two seconds back, and Play: the picture waits for its 3D"],
      [2, false, `two seconds back, and they cannot be made with it: they get${again}`, "before"], [-4, false, `four seconds on, and one camera has a hole there: they get${again}`, "behind"],
      [0, false, `the 3D of an IN / OUT was being made, and its last seconds cannot be: they get${again}`, "", { at: 55, steps: [[-3, 3], [3, 8]], fails: [1] }]]) {
      const pc = computer({ first: 700, more: 6000, torn, ahead }), page = await open(pc, { size: [1180, 820], who: STAFF, from: 60, paused: true }), now = () => page.evaluate(() => window.__look.at(-1));
      await tap(page);
      if (!ahead) await until(async () => (await now()).there, 8000);
      // (each from where the one before it has come to)
      for (let i = 0; i < Math.abs(steps); i++) { await page.keyboard.press(steps < 0 ? "Shift+ArrowRight" : "Shift+ArrowLeft"); await sleep(90); }
      if (!ahead) check(Math.abs((await now()).at - (60 - steps)) < 0.2, `(at ${60 - steps} s now)`, (await now()).at?.toFixed(1));
      const t = await page.evaluate(() => performance.now());
      await sleep(900);
      if (play) await page.keyboard.press("k");
      await until(async () => { const s = await now(); return s.there && !s.end && !s.why && s.wait < 0.05 && (!play || s.at > 60); }, 12_000);
      await sleep(600);
      const all = await seenSince(page, t), rest = all.filter((x) => x.t > t + 700), s = all.at(-1), waited = rest.filter((x) => x.wait > 0.5).length * 50;
      check(rest.every((x) => !x.end && !x.why) && s.there && s.wait < 0.05 && pc.for().length === (steps === 5 || torn || ahead ? 2 : 1) && (steps === 5 ? waited < 1500 : waited > 1500 && waited < (torn === "behind" ? 5500 : 9000)), what, `waited ${s1(waited)} s, at the end ${s.there && s.wait < 0.05 ? "it is there" : s.says || s.end || s.why || `light ${s.wait}`}; said ${[...new Set(rest.map((x) => x.end || x.why).filter(Boolean))].join(" / ").replace(/\s+/g, " ") || "nothing else"}; asked for ${pc.for().map((a) => a.t).join(", ")}`);
      if (play) check(moved(all, t + 1100, rest.find((x) => x.wait < 0.05 && x.t > t + 1500)?.t ?? t) < 0.3, "and it did not run on meanwhile");
      await page.context().close();
    }
  },
  /** What the page asks for, and how often (2 January 2027: a reader let two thousand made-up evenings run through the page's own code and the court computer's). */
  async asks() {
    const now = (page) => page.evaluate(() => window.__look.at(-1)), there = (page, ms) => until(async () => (await now(page)).there, ms), still = { size: [1180, 820], who: STAFF, from: 60, paused: true }, said = (pc) => pc.for().map((a) => a.t).join(", ");
    await Promise.all([async () => {
      // (the court computer takes everything that a page asked for as left when it asks for another place: that 3D was made after everybody else's, and a picture stood for 72 s)
      const pc = computer({ first: 5000, more: 1200 }), page = await open(pc, still);
      await tap(page); await sleep(500);
      await page.keyboard.press("l"); await sleep(600);
      await page.keyboard.press("j"); await sleep(900);
      check(said(pc) === "60, 70, 60", "ten seconds on and back before its first seconds are there: where the picture stands is what was asked for last", said(pc));
      await page.context().close();
    }, async () => {
      const pc = computer({ first: 500, more: 1200, says: "no_footage" }), page = await open(pc, still);
      await tap(page);
      await until(async () => (await now(page)).why, 5000);
      const why = (await now(page)).why;
      pc.says = null;
      await page.keyboard.press("Shift+ArrowRight");
      const came = await there(page, 9000), s = await now(page);
      check(why === words("rd.noFootageMoment") && came && !s.why, "no recording of this moment, and one second on there is one: its 3D comes by itself", `${why} At ${s.at.toFixed(0)} s: ${s.there ? "it is there" : s.why || s.says || "nothing"}; asked for ${said(pc)}`);
      await page.context().close();
    }, async () => {
      const pc = computer({ first: 700, more: 900, room: "later", lose: 1 }), page = await open(pc, { from: 60 });
      await until(() => pc.asked.length, 5000);
      await tap(page);
      check(await there(page, 7000), "the word that somebody waits now gets lost on its way: it is said again", `asked for ${said(pc)}`);
      await page.context().close();
    }, async () => {
      const pc = computer({ first: 700, more: 900, room: "later" }), page = await open(pc, { from: 60 });
      await until(() => pc.asked.length, 5000);
      await sleep(2500);
      const at = (await now(page)).at, t = await tap(page);
      await there(page, 7000);
      const all = await seenSince(page, t);
      check(Math.abs(pc.for()[0].t - at) < 0.8, "the page's own wish of some seconds ago is not begun yet: a tap asks for the seconds where the picture is now", `at ${at.toFixed(1)}, asked for ${said(pc)}, there after ${s1((all.find((s) => s.there)?.t ?? NaN) - t)} s`);
      await page.context().close();
    }, async () => {
      // (a slow computer: the last seconds before the hole take three seconds, and the page looks four times in each of them)
      const pc = computer({ first: 3000, more: 900, hole: HOLE }), page = await open(pc, { who: { ...SCREEN, court: "court2" }, from: 64 });
      await tap(page);
      const over = await until(async () => (await now(page)).at > HOLE[0] - 1.5, 30_000), ends = pc.for().filter((a) => a.next), close = ends.filter((a, i) => ends.some((b, j) => j < i && b.t === a.t && a.when - b.when < 5000));
      check(!!over && ends.length > 0 && !close.length, "the last seconds before a hole of both cameras are asked for once, not at every look", ends.map((a) => `${a.t} after ${s1(a.when - ends[0].when)} s`).join(", "));
      await page.context().close();
    }].map((f) => f()));
  },
  /** Drawings without the 3D: the picture waits for its next seconds too, and says so. */
  async drawings() {
    const pc = computer({ first: 500, own: 5000, marks: out(40) }), page = await open(pc, { size: [1440, 900], who: STAFF, from: 40, paused: true });
    await page.locator("button").filter({ hasText: new RegExp(`^${words("rc.drawings")}$`) }).filter({ visible: true }).first().click();
    await sleep(1500);
    const t = await page.evaluate(() => performance.now());
    await page.keyboard.press("k");
    await sleep(3500);
    await shot(page, "drawings_wait");
    await sleep(5500);
    const all = await seenSince(page, t), held = all.filter((s) => s.over === words("rd.loadingMore")), high = [...new Set(all.map((s) => s.high))];
    check(stood(all, 41) > 2 && held.length > 20 && held.every((s) => s.at > 41 && s.at < 42) && !all.at(-1).over && all.at(-1).at > 43, "the picture waits for the drawings of its next seconds: one word over it, then both go on", `stood ${stood(all, 41).toFixed(1)} s, said for ${s1(held.length * 50)} s`);
    check(high.length === 1 && all.every((s) => !s.line), "and it is as large as before all the time", high.join(", "));
    await page.context().close();
  },
  /** What is not seen costs nothing. */
  async hidden() {
    const pc = computer({ first: 400, more: 300 }), page = await open(pc);
    const films = []; page.on("request", (r) => { const m = /\/api\/replay\/court1-(north|south)\/seg/.exec(r.url()); if (m) films.push([Date.now(), m[1]]); });
    await tap(page);
    await until(() => page.evaluate(() => window.__look.at(-1).there), 8000);
    await sleep(1500);
    const frames = () => page.evaluate(() => Object.fromEntries(Object.entries(window.__replay).map(([c, p]) => [c.split("-").at(-1), p.video.getVideoPlaybackQuality().totalVideoFrames])));
    const a = await frames(), since = Date.now();
    await sleep(4000);
    const b = await frames(), shown = await page.evaluate(() => window.__look.at(-1).cams), other = shown === "north" ? "south" : "north";
    check(b[other] === a[other] && b[shown] - a[shown] > 80 && !films.some(([t, c]) => c === other && t > since), "the camera that is not seen beside the 3D decodes no picture and fetches no video", `${shown} +${b[shown] - a[shown]}, ${other} +${b[other] - a[other]} in 4 s`);
    const back = await page.evaluate(async (other) => {
      const p = Object.entries(window.__replay).find(([c]) => c.endsWith(other))[1], v = p.video, lead = Object.entries(window.__replay).find(([c]) => !c.endsWith(other))[1];
      const t = performance.now();
      document.querySelector(".ez-3d").click();
      for (;;) {
        await new Promise((r) => requestAnimationFrame(r));
        if (v.offsetParent && v.readyState >= 2 && !v.seeking && Math.abs(p.wallNow() - lead.wallNow()) < 300) return performance.now() - t;
        if (performance.now() - t > 5000) return null;
      }
    }, other);
    check(back !== null && back < 500, "closed, it is back beside the other one within half a second", `${Math.round(back)} ms`);
    await page.context().close();
  },
  /** The waiting picture. */
  async waiting() {
    const pc = computer({ first: 14_000 }), page = await open(pc, { scale: 1.5 });
    const t = await tap(page);
    await sleep(13_000);
    const all = await seenSince(page, t), lit = (s) => s.lit.filter((o) => o > 0.3).length;
    const steps = all.map(lit).filter((n, i, a) => n && n !== a[i - 1]);
    check(steps.join() === "1,2,3,4", "the court comes in four steps, and none of them goes again", steps.join());
    const jumps = all.flatMap((s, i) => (i && s.lit.length && all[i - 1].lit.length ? s.lit.map((o, k) => Math.abs(o - all[i - 1].lit[k]) / Math.max(1, (s.t - all[i - 1].t) / 50)) : []));
    check(Math.max(...jumps) < 0.16, "each with a slow light: in a twentieth of a second never more than a sixth of it", Math.max(...jumps).toFixed(2));
    await page.context().close();

    // a weak device building a 3D: the page itself does nothing for 400 ms at a time, and the light goes on
    const weak = computer({ first: 60_000 }), busy = await open(weak), cdp = await busy.context().newCDPSession(busy);
    await tap(busy);
    await sleep(7500); // (the floor is being lit and breathes from here on)
    const got = [];
    cdp.on("Page.screencastFrame", (f) => { got.push([f.metadata.timestamp * 1000, f.data]); cdp.send("Page.screencastFrameAck", { sessionId: f.sessionId }).catch(() => {}); });
    await cdp.send("Page.startScreencast", { format: "png", everyNthFrame: 1, maxWidth: 360, maxHeight: 640 });
    const held = await busy.evaluate(async () => {
      const spans = [];
      for (let i = 0; i < 8; i++) { const a = Date.now(); while (Date.now() - a < 400); spans.push([a, Date.now()]); await new Promise((r) => setTimeout(r, 30)); }
      return spans;
    });
    await cdp.send("Page.stopScreencast").catch(() => {});
    const each = held.map(([a, b]) => new Set(got.filter(([when]) => when > a + 40 && when < b - 10).map(([, data]) => data)).size);
    check(each.filter((n) => n >= 3).length >= 6, "a page that is busy for 400 ms at a time: its light still changes in the middle of that", `different pictures in each: ${each.join(" ")}`);
    await busy.context().close();

    const still = await open(computer({ first: 6000 }), { motion: "reduce" }), t2 = await tap(still);
    await sleep(5500);
    const calm = [...new Set((await seenSince(still, t2)).flatMap((s) => s.lit))].sort();
    check(calm.join() === "0,1", "with less motion every part is there or not, and nothing moves", calm.join());
    await still.context().close();
  },
  /** The whole deck, on a computer. */
  async deck() {
    const pc = computer({ first: 2500, more: 600, clock: "B" }), page = await open(pc, { size: [1440, 900], who: STAFF, paused: true });
    const at0 = await page.evaluate(() => window.__look.at(-1).at), t = await tap(page);
    await until(() => page.evaluate(() => window.__look.at(-1).there), 8000);
    await sleep(800);
    let s = (await seenSince(page, t)).at(-1);
    check(s.there && s.paused && Math.abs(s.at - at0) < 0.05 && s.cams === "south", "the whole deck: a picture that stands stays where it is, beside the camera whose clock is true", `${s.cams}, ${at0.toFixed(2)} -> ${s.at.toFixed(2)}`);
    await shot(page, "deck_stands");
    // somewhere else, where no 3D is: it is made there by itself
    await page.evaluate((to) => { window.__look.length = 0; return to; }, 0);
    for (let i = 0; i < 3; i++) { await page.keyboard.press("l"); await sleep(150); }
    await sleep(6000);
    s = (await seenSince(page, 0)).at(-1);
    check(Math.abs(s.at - at0) > 6 && s.there && !s.end && !s.why, "moved to where there is none: its 3D is made by itself", `at ${s.at?.toFixed(1)}: ${s.end || s.why || "it is there"}`);
    await page.keyboard.press("k");
    await sleep(9000);
    const all = (await seenSince(page, 0)).slice(-160);
    check(all.every((x) => !x.end && !x.why) && moved(all, all[0].t, all.at(-1).t) > 6, "and while it plays nobody is told that the 3D ends", `${moved(all, all[0].t, all.at(-1).t).toFixed(1)} s`);
    check(!page.errors.length, "no error on the page", page.errors.join());
    await page.context().close();
  },
};
const names = ONLY.length ? ONLY : Object.keys(parts).filter((name) => name !== "real");
try {
  for (const name of names) {
    if (!parts[name]) { check(false, `no such part: ${name}`); continue; }
    console.log(`\n--- ${name}`);
    await parts[name]().catch((e) => check(false, `${name} ran to its end`, e.message));
  }
} finally {
  await chrome.close();
  media.close();
  over = true;
  site.kill();
  await new Promise((done) => (site.exitCode !== null || site.signalCode ? done() : site.once("exit", done)));
  fs.rmSync(SCRATCH, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
console.log(bad ? `\n${bad} FAILED` : "\nall right");
process.exit(bad ? 1 : 0);

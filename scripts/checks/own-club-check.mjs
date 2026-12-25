// Another club's name and logo (2026-12-23): this site on the computer of a club that is not the first one
// (lib/own-club.ts, HANDOVER "On a court's own computer"). It starts the PRODUCTION build twice by itself, on two
// scratch ports with scratch folders, and asks every page in the three languages as an admin, a player, the court's
// touch screen and a guest with a link, and then every file those pages name:
//   1  CLUB_NAME, CLUB_LOGO and CLUB_BADGE set: the club's own name and pictures, and the first club nowhere, not in
//      a title, a sentence, an icon, the manifest or a script
//   2  nothing set: the first club's own words and pictures, as they always were
//   3  settings nobody can use (a logo that is not a picture, one that is gone): the pages still come
//
//   pnpm build
//   node scripts/checks/own-club-check.mjs
//
// No browser, no camera, no internet; half a minute.
// Environment:  PORT0  first of three free ports (default 13180)     SITE  the folder of the build (default .next/standalone)
// Prints OK / FAIL per step; exit code 1 on any FAIL.
import { spawn } from "node:child_process";
import { createHmac, randomBytes } from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { crc32, deflateSync } from "node:zlib";
import { register as registerCjs } from "tsx/cjs/api";
import { register } from "tsx/esm/api";

// (the site's own sentences, from its dictionary: written down here they were wrong after every change of a word)
registerCjs();
register();
const { DICT } = await import(new URL("../../lib/i18n/dictionary.ts", import.meta.url).href);
const says = (key, lang, club) => DICT[key][lang].replace("{club}", club);

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const SITE = path.resolve(process.env.SITE ?? path.join(ROOT, ".next", "standalone"));
const PORT0 = Number(process.env.PORT0 ?? 13180);
if (!fs.existsSync(path.join(SITE, "server.js"))) {
  console.error(`no build in ${SITE}: pnpm build first`);
  process.exit(1);
}
const FIRST = "Padel Center Baku";
const NAME = "Şəki Padel Mərkəzi";
/** Its name in any form, its web address, the name on its home screen, and the pictures only it has. */
const FIRST_CLUB = /padel[\s_-]?center|\bPCB\b|\/icon-(?:192|512)|\/apple-icon|\/brand\/logo-light/i;
const LANGS = ["en", "ru", "az"];
const SECRET = randomBytes(24).toString("base64url");
const TOKEN = `share_${"a".repeat(26)}`;
const SCRATCH = fs.mkdtempSync(path.join(os.tmpdir(), "own-club-"));

let fails = 0;
function check(ok, what, detail = "") {
  if (!ok) fails++;
  console.log(`${ok ? "OK  " : "FAIL"} ${what}${detail === "" ? "" : `  (${detail})`}`);
}

/** A picture in one colour. */
function png(width, height) {
  const block = (type, data) => {
    const body = Buffer.concat([Buffer.from(type, "latin1"), data]);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length);
    body.copy(out, 4);
    out.writeUInt32BE(crc32(body), body.length + 4);
    return out;
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(width);
  head.writeUInt32BE(height, 4);
  head.set([8, 2], 8);
  const rows = Buffer.alloc((width * 3 + 1) * height, 200);
  for (let y = 0; y < height; y++) rows[y * (width * 3 + 1)] = 0;
  return Buffer.concat([Buffer.from("\x89PNG\r\n\x1a\n", "latin1"), block("IHDR", head), block("IDAT", deflateSync(rows)), block("IEND", Buffer.alloc(0))]);
}

/** One site with a court, a saved clip and nobody behind it. */
class Site {
  constructor(n, name, more) {
    this.port = PORT0 + n;
    const dir = path.join(SCRATCH, name);
    const id = "6a8f00000000000000000001";
    fs.mkdirSync(path.join(dir, "clips", id), { recursive: true });
    fs.mkdirSync(path.join(dir, "recordings"));
    const cameras = [{ path: "court1-north", label: "North end", fps: 25, group: "var" }];
    fs.writeFileSync(path.join(dir, "courts.json"), JSON.stringify({ courts: [{ slug: "court1", name: "Court 1", club: more.CLUB_NAME ?? FIRST, retentionHours: 4, cameras }] }));
    fs.writeFileSync(path.join(dir, "clips", id, "court1-north.mp4"), "x");
    fs.writeFileSync(
      path.join(dir, "clips", id, "clip.json"),
      JSON.stringify({ courtSlug: "court1", label: "Saved moment", start: new Date(), durationSec: 4, createdBy: "x", createdAt: new Date(), shareToken: TOKEN, cameras: [{ path: "court1-north", label: "North end", file: "court1-north.mp4", bytes: 1 }] }),
    );
    const windows = Object.fromEntries(["SystemRoot", "SystemDrive", "TEMP", "TMP", "PATH", "HOME"].filter((k) => process.env[k]).map((k) => [k, process.env[k]]));
    const nobody = `http://127.0.0.1:${PORT0 + 9}`;
    this.said = "";
    this.program = spawn(process.execPath, ["server.js"], {
      cwd: SITE,
      env: {
        ...windows, NODE_ENV: "production", NEXT_TELEMETRY_DISABLED: "1", PORT: String(this.port), HOSTNAME: "127.0.0.1", AUTH_TRUST_HOST: "true",
        AUTH_SECRET: randomBytes(32).toString("base64url"), COURT_TICKET_SECRET: SECRET, MONGODB_URI: "", COURTS_FILE: path.join(dir, "courts.json"),
        RECORDINGS_DIR: path.join(dir, "recordings"), CLIPS_DIR: path.join(dir, "clips"), OFFSETS_FILE: path.join(dir, "offsets.json"),
        MEDIAMTX_PLAYBACK_URL: nobody, MEDIAMTX_HLS_URL: nobody, MEDIAMTX_API_URL: nobody, THUMBS: "request", ...more,
      },
      stdio: ["ignore", "pipe", "pipe"],
    });
    for (const s of [this.program.stdout, this.program.stderr]) s.on("data", (d) => (this.said += d));
  }

  ask(at, cookie = "") {
    return new Promise((done, failed) => {
      const req = http.request({ host: "127.0.0.1", port: this.port, path: at, headers: { Cookie: cookie }, agent: false }, (res) => {
        const got = [];
        res.on("data", (d) => got.push(d));
        res.on("end", () => done({ status: res.statusCode, headers: res.headers, text: Buffer.concat(got).toString("utf8") }));
      });
      req.setTimeout(30_000, () => req.destroy(new Error("no answer in 30 s")));
      req.on("error", failed);
      req.end();
    });
  }

  async ready() {
    for (let i = 0; i < 120; i++) {
      if (await this.ask("/api/version").then((r) => r.status === 200, () => false)) return;
      await new Promise((r) => setTimeout(r, 250));
    }
    throw new Error(`the site does not start: ${this.said.slice(-500)}`);
  }

  async signIn(role) {
    const now = Math.floor(Date.now() / 1000);
    const said = { aud: "replay", sub: "check", name: "Check", role, court: role === "screen" ? "court1" : null, jti: randomBytes(12).toString("hex"), iat: now, exp: now + 60 };
    const body = `v1.${Buffer.from(JSON.stringify(said)).toString("base64url")}`;
    const r = await this.ask(`/court-login?t=${body}.${createHmac("sha256", SECRET).update(body).digest("base64url")}&to=/courts`);
    return (r.headers["set-cookie"] ?? []).map((c) => c.split(";")[0]).filter((c) => !c.endsWith("=")).join("; ");
  }
}

const PAGES = ["/courts", "/clips", "/courts/court1", "/courts/court1/live", "/replay", "/cameras", "/accounts", "/no/such/page", "/api/clips", "/api/live/cameras?court=court1", "/api/replay/state?court=court1"];
const PUBLIC = [`/share/${TOKEN}`, "/share/not-a-link", "/court-login/again?to=/courts", "/login", "/manifest.webmanifest", "/api/health", "/club/logo.png"];

/** Every page as everybody, every language: {what it said, by address and language}, and what `wrong` finds in it. In every
 *  page also a sentence that waits for its club's name. (The scripts carry the table of sentences, with {club} in them.) */
async function walk(site, wrong) {
  const said = {};
  const bad = [];
  const files = new Set();
  for (const role of [null, "admin", "player", "screen"]) {
    const cookie = role && (await site.signIn(role));
    if (role && !cookie) bad.push(`no session for the ${role}`);
    for (const lang of LANGS) for (const page of role ? PAGES : PUBLIC) {
      const r = await site.ask(page, `padel_lang=${lang}; ${cookie ?? ""}`);
      const found = r.status >= 500 ? `${r.status}` : r.text.includes("{club}") ? "{club}" : wrong(r.text + JSON.stringify(r.headers));
      if (found) bad.push(`${role ?? "guest"} ${page} ${lang}: ${found}`);
      said[`${page} ${lang}`] ??= r.text;
      for (const m of r.text.matchAll(/\/(?:_next\/static|club|brand)\/[^"'\\ )?<>]+\.\w+|\/[\w-]+\.(?:png|svg|ico|webmanifest)\b/g)) files.add(m[0]);
    }
  }
  for (const f of files) {
    const r = await site.ask(f);
    const found = r.status !== 200 && r.status !== 307 ? `${r.status}` : /javascript|css|svg|json/.test(r.headers["content-type"] ?? "") && wrong(r.text);
    if (found) bad.push(`${f}: ${found}`);
  }
  return { said, bad, files };
}
const title = (html) => html?.match(/<title>(.*?)<\/title>/)?.[1];
const has = (html, ...parts) => parts.every((p) => html?.includes(p));

const logo = path.join(SCRATCH, "logo.png");
const badge = path.join(SCRATCH, "badge.png");
const junk = path.join(SCRATCH, "junk.png");
fs.writeFileSync(logo, png(300, 146));
fs.writeFileSync(badge, png(512, 512));
fs.writeFileSync(junk, "<svg onload=alert(1)>");
const sites = [
  new Site(0, "other", { CLUB_NAME: NAME, CLUB_LOGO: logo, CLUB_BADGE: badge }),
  new Site(1, "first", {}),
  new Site(2, "broken", { CLUB_NAME: NAME, CLUB_LOGO: junk, CLUB_BADGE: path.join(SCRATCH, "gone.png") }),
];
try {
  const [other, first, broken] = sites;
  await Promise.all(sites.map((s) => s.ready()));
  await new Promise((r) => setTimeout(r, 1200)); // (a ticket from the second the site started in is refused)
  const link = `/share/${TOKEN}`;

  const a = await walk(other, (t) => t.match(FIRST_CLUB)?.[0]);
  check(a.bad.length === 0, "another club: the first one is named nowhere", a.bad.length ? a.bad.slice(0, 8).join("; ") : `${Object.keys(a.said).length} answers and ${a.files.size} files`);
  check(title(a.said["/courts en"]) === `Courts · ${NAME} VAR` && title(a.said["/courts ru"]) === `Корты · ${NAME} VAR`, "its name in the titles", title(a.said["/courts en"]));
  check(LANGS.every((l) => has(a.said[`${link} ${l}`], says("share.footerAny", l, NAME))), "its name under a shared clip");
  const pictures = [...a.files].filter((f) => f.startsWith("/club/"));
  const own = await Promise.all(pictures.map((f) => other.ask(f)));
  check(pictures.length === 2 && own.every((r) => /immutable/.test(r.headers["cache-control"]) && r.headers["content-type"] === "image/png"), "its logo and its small picture", pictures.join(" "));
  check(has(a.said["/courts en"], `alt="${NAME}"`, `width="62" height="30"`), "the logo in its own proportions");
  const m = JSON.parse(a.said["/manifest.webmanifest en"]);
  check(m.name === `${NAME} · VAR Replay` && m.short_name === "VAR Replay" && m.icons.length === 1 && m.icons[0].src.startsWith("/club/badge-"), "its home screen", `${m.name}, ${m.icons[0]?.sizes}`);
  for (const f of ["/club/x.png", "/club/logo-000000000000.png", "/club/%2e%2e%2fcourts.json"]) check(![200, 500].includes((await other.ask(f)).status), `nothing else comes from there: ${f}`);

  const b = await walk(first, (t) => t.match(/\/club\/(?:logo|badge)-\w+/)?.[0]);
  check(b.bad.length === 0, "nothing set: no page asks for a club's own picture", b.bad.slice(0, 8).join("; "));
  check(title(b.said["/courts en"]) === `Courts · ${FIRST} VAR` && has(b.said["/courts en"], `alt="${FIRST}"`, `src="/brand/logo-light.png"`, `width="132" height="30"`, `aria-label="${FIRST} VAR, courts"`, 'content="PCB VAR"', 'href="/icon-192.png"', 'href="/apple-icon.png"'), "the first club's title, logo, icons and home screen");
  check(LANGS.every((l) => has(b.said[`/courts ${l}`], says("meta.desc", l, FIRST))), "its descriptions");
  check(LANGS.every((l) => has(b.said[`${link} ${l}`], says("share.footer", l, FIRST), 'href="https://padelcenter.az/"')), "its shared clip, with the way to its own site");
  check(JSON.stringify(JSON.parse(b.said["/manifest.webmanifest en"])).startsWith(`{"name":"${FIRST} · VAR Replay","short_name":"PCB VAR"`) && b.said["/manifest.webmanifest en"].includes("maskable"), "its home screen");
  const r = await first.ask("/club/logo.png");
  check(r.status === 307 && r.headers.location === "/brand/logo-light.png", "the logo's one address that fits every club", `${r.status} ${r.headers.location}`);

  const c = await walk(broken, (t) => t.match(FIRST_CLUB)?.[0]);
  check(c.bad.length === 0, "a logo that is not a picture: every page comes, with the name in its place", c.bad.slice(0, 8).join("; "));
  check(has(c.said["/courts en"], `>${NAME}</span>`) && !c.said["/courts en"].includes("onload"), "the name in letters");
} catch (e) {
  check(false, "the check itself", e.stack);
} finally {
  await Promise.all(sites.map((s) => new Promise((done) => (s.program.exitCode === null ? (s.program.once("exit", done), s.program.kill()) : done()))));
  fs.rmSync(SCRATCH, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
}
console.log(fails ? `${fails} FAILED` : "all good");
process.exit(fails ? 1 : 0);

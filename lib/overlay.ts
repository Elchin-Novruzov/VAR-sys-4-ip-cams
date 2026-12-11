import { createHash } from "node:crypto";
import { mkdir, readdir, readFile, rename, stat, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { gunzipSync } from "node:zlib";
import { clipsDir } from "./clips";
import type {
  OverlayAvailability,
  OverlayChunk,
  OverlayEvent,
  OverlayPanel,
  OverlayPerson,
  OverlayPoint,
  OverlayStatic,
} from "./types";

/**
 * DRAWINGS AND ANALYTICS OVER THE VIDEO (overlays). The court PC works out
 * where the people, the ball and the court lines are in each camera's
 * picture and uploads them here as time-stamped shapes; the replay page
 * draws them on a canvas over that camera's video, in step with the frame
 * on screen (components/overlay-canvas.tsx). Nothing is burned into the
 * video, so the viewer switches them on and off instantly.
 *
 * Per camera, as files under CLIPS_DIR/overlay/<camera>/:
 *  - static.json: court lines, the wall, the box (replaced on each upload);
 *  - <minuteStartMs>.json: one minute of moving shapes (people boxes, the
 *    ball, bounces / shots / calls, the analytics card), re-sent whole by
 *    the PC as the minute grows; files older than 24 h go when a new one is
 *    written.
 *
 * Times are epoch ms on the camera's OWN recording clock (the clock of its
 * MediaMTX recording files, before the Align offset); the page adds the
 * camera's offset. Coordinates are pixels of the camera's native picture.
 * Uploads are normalised here (known fields only, numbers checked, sorted by
 * time), so the readers can pass the stored files on byte for byte.
 */

export const OVERLAY_CAM_RE = /^court[0-9]+-[a-z0-9][a-z0-9_-]{0,40}$/;
/** An upload as sent, and as JSON after gunzip. */
export const MAX_UPLOAD_BYTES = 4 * 1024 * 1024;
const MINUTE = 60_000;
/** How long the drawings are kept. OVERLAY_KEEP_HOURS only for browser checks on older footage
 *  (scripts/checks/README.md); the default is the product's 24 h. */
const KEEP_MS = (Number(process.env.OVERLAY_KEEP_HOURS) > 0 ? Number(process.env.OVERLAY_KEEP_HOURS) : 24) * 3600_000;
/** A reader may ask for at most this span. */
export const MAX_READ_SPAN_MS = 10 * MINUTE;
const CLEANUP_EVERY_MS = 60_000;

const lastCleanup = new Map<string, number>();

export function overlayDir(camera?: string) {
  const base = path.join(clipsDir(), "overlay");
  return camera ? path.join(base, camera) : base;
}

// ------------------------------------------------------------------ body

/** Reads a request body of at most MAX_UPLOAD_BYTES, gunzipping it when the
 *  PC sent Content-Encoding: gzip. Returns the parsed JSON, or an HTTP status
 *  and message. */
export async function readUpload(req: Request): Promise<{ json: unknown } | { status: number; error: string }> {
  const declared = Number(req.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > MAX_UPLOAD_BYTES) return { status: 413, error: "body over 4 MB" };
  const reader = req.body?.getReader();
  if (!reader) return { status: 400, error: "empty body" };
  const parts: Uint8Array[] = [];
  let n = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    n += value.length;
    if (n > MAX_UPLOAD_BYTES) {
      await reader.cancel().catch(() => {});
      return { status: 413, error: "body over 4 MB" };
    }
    parts.push(value);
  }
  let buf = Buffer.concat(parts);
  if (/\bgzip\b/i.test(req.headers.get("content-encoding") ?? "")) {
    try {
      buf = gunzipSync(buf, { maxOutputLength: MAX_UPLOAD_BYTES });
    } catch (e) {
      const big = (e as { code?: string }).code === "ERR_BUFFER_TOO_LARGE" || e instanceof RangeError;
      return big ? { status: 413, error: "body over 4 MB after gunzip" } : { status: 400, error: "bad gzip" };
    }
  }
  try {
    return { json: JSON.parse(buf.toString("utf8")) };
  } catch {
    return { status: 400, error: "body is not JSON" };
  }
}

// ------------------------------------------------------------- normalise

class Bad extends Error {}
const bad = (where: string, what: string): never => {
  throw new Bad(`${where}: ${what}`);
};

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const r1 = (v: number) => Math.round(v * 10) / 10;
const r2 = (v: number) => Math.round(v * 100) / 100;

function num(v: unknown, where: string): number {
  if (typeof v !== "number" || !Number.isFinite(v)) bad(where, "not a number");
  return v as number;
}
function optNum(v: unknown, where: string): number | null {
  return v === undefined || v === null ? null : num(v, where);
}
function str(v: unknown, max: number): string {
  return typeof v === "string" ? v.slice(0, max) : "";
}
function arr(v: unknown, where: string, max: number): unknown[] {
  if (v === undefined || v === null) return [];
  if (!Array.isArray(v)) bad(where, "not an array");
  const a = v as unknown[];
  if (a.length > max) bad(where, `more than ${max} entries`);
  return a;
}
function time(v: unknown, where: string): number {
  return Math.round(num(v, where));
}
function point(v: unknown, where: string): OverlayPoint {
  if (!Array.isArray(v) || v.length < 2) bad(where, "not an [x, y] point");
  const p = v as unknown[];
  return [r1(num(p[0], `${where}[0]`)), r1(num(p[1], `${where}[1]`))];
}
function size(v: unknown, where: string, required: boolean): [number, number] | null {
  if (v === undefined || v === null) return required ? bad(where, "[w, h] required") : null;
  if (!Array.isArray(v) || v.length !== 2) bad(where, "not [w, h]");
  const s = v as unknown[];
  const w = num(s[0], `${where}[0]`);
  const h = num(s[1], `${where}[1]`);
  if (!(w > 0 && h > 0 && w <= 20000 && h <= 20000)) bad(where, "out of range");
  return [w, h];
}
function team(v: unknown): "N" | "S" | "" {
  return v === "N" || v === "S" ? v : "";
}
function cameraField(v: unknown, camera: string) {
  if (v !== undefined && v !== camera) bad("camera", `does not match the path (${camera})`);
}

function normStatic(body: unknown, camera: string): OverlayStatic {
  if (!isObj(body)) bad("body", "not an object");
  const b = body as Record<string, unknown>;
  cameraField(b.camera, camera);
  const kind = b.kind === "detector" || b.kind === "cctv" ? b.kind : camera.includes("-det-") ? "detector" : "cctv";
  const farEnd = b.farEnd === "top" || b.farEnd === "bottom" || b.farEnd === "left" || b.farEnd === "right" ? b.farEnd : undefined;
  const lines = arr(b.lines, "lines", 500).map((l, i) =>
    arr(l, `lines[${i}]`, 5000).map((p, j) => point(p, `lines[${i}][${j}]`)),
  );
  const polygons = arr(b.polygons, "polygons", 200).map((g, i) => {
    if (!isObj(g)) bad(`polygons[${i}]`, "not an object");
    const o = g as Record<string, unknown>;
    const role: OverlayStatic["polygons"][number]["role"] =
      o.role === "wall" || o.role === "box" || o.role === "court" ? o.role : bad(`polygons[${i}].role`, "wall, box or court");
    const points = arr(o.points, `polygons[${i}].points`, 5000).map((p, j) => point(p, `polygons[${i}].points[${j}]`));
    return { role, label: str(o.label, 40), points };
  });
  return {
    camera,
    kind,
    size: size(b.size, "size", true) as [number, number],
    ...(farEnd ? { farEnd } : {}),
    mapFlip: b.mapFlip === true,
    lines,
    polygons,
  };
}

function normPanel(v: unknown, where: string): OverlayPanel {
  if (!isObj(v)) bad(where, "not an object");
  const o = v as Record<string, unknown>;
  const players = arr(o.players, `${where}.players`, 12).map((p, i) => {
    const w = `${where}.players[${i}]`;
    if (!isObj(p)) bad(w, "not an object");
    const q = p as Record<string, unknown>;
    return {
      label: str(q.label, 12),
      team: team(q.team),
      x: r2(num(q.x, `${w}.x`)),
      y: r2(num(q.y, `${w}.y`)),
      dist_m: optNum(q.dist_m, `${w}.dist_m`),
      kmh: optNum(q.kmh, `${w}.kmh`),
    };
  });
  let ball: OverlayPanel["ball"] = null;
  if (isObj(o.ball)) {
    ball = { x: r2(num(o.ball.x, `${where}.ball.x`)), y: r2(num(o.ball.y, `${where}.ball.y`)), z: optNum(o.ball.z, `${where}.ball.z`) };
  }
  let last: OverlayPanel["last_shot"] = null;
  if (isObj(o.last_shot)) {
    last = {
      kmh: optNum(o.last_shot.kmh, `${where}.last_shot.kmh`),
      by: str(o.last_shot.by, 12),
      type: str(o.last_shot.type, 24),
      t: o.last_shot.t === undefined || o.last_shot.t === null ? null : time(o.last_shot.t, `${where}.last_shot.t`),
    };
  }
  return {
    rally_s: optNum(o.rally_s, `${where}.rally_s`),
    shots: optNum(o.shots, `${where}.shots`),
    players,
    ball,
    last_shot: last,
    score: typeof o.score === "string" && o.score ? o.score.slice(0, 40) : null,
  };
}

function normChunk(body: unknown, camera: string, minute: number): OverlayChunk {
  if (!isObj(body)) bad("body", "not an object");
  const b = body as Record<string, unknown>;
  cameraField(b.camera, camera);
  if (b.start !== undefined && time(b.start, "start") !== minute) bad("start", "does not match the minute in the path");
  const boxes = arr(b.boxes, "boxes", 12_000).map((s, i) => {
    if (!Array.isArray(s) || s.length < 2) bad(`boxes[${i}]`, "not [t, people]");
    const e = s as unknown[];
    const people = arr(e[1], `boxes[${i}][1]`, 40).map((p, j): OverlayPerson => {
      const w = `boxes[${i}][1][${j}]`;
      if (!Array.isArray(p) || p.length < 4) bad(w, "not [x0, y0, x1, y1, label, team]");
      const q = p as unknown[];
      return [r1(num(q[0], w)), r1(num(q[1], w)), r1(num(q[2], w)), r1(num(q[3], w)), str(q[4], 12), team(q[5])];
    });
    return [time(e[0], `boxes[${i}][0]`), people] as [number, OverlayPerson[]];
  });
  const ball = arr(b.ball, "ball", 30_000).map((s, i) => {
    if (!Array.isArray(s) || s.length < 3) bad(`ball[${i}]`, "not [t, x, y]");
    const e = s as unknown[];
    return [time(e[0], `ball[${i}][0]`), r1(num(e[1], `ball[${i}][1]`)), r1(num(e[2], `ball[${i}][2]`))] as [number, number, number];
  });
  const events = arr(b.events, "events", 5_000).map((s, i): OverlayEvent => {
    const w = `events[${i}]`;
    if (!isObj(s)) bad(w, "not an object");
    const o = s as Record<string, unknown>;
    const type: OverlayEvent["type"] =
      o.type === "bounce" || o.type === "shot" || o.type === "call" ? o.type : bad(`${w}.type`, "bounce, shot or call");
    const color = o.color === "in" || o.color === "out" || o.color === "info" ? o.color : "info";
    const x = optNum(o.x, `${w}.x`);
    const y = optNum(o.y, `${w}.y`);
    return {
      t: time(o.t, `${w}.t`),
      type,
      x: x === null ? null : r1(x),
      y: y === null ? null : r1(y),
      label: str(o.label, 40),
      detail: str(o.detail, 120),
      color,
    };
  });
  const panel = arr(b.panel, "panel", 2_000).map((s, i) => {
    if (!Array.isArray(s) || s.length < 2) bad(`panel[${i}]`, "not [t, {...}]");
    const e = s as unknown[];
    return [time(e[0], `panel[${i}][0]`), normPanel(e[1], `panel[${i}][1]`)] as [number, OverlayPanel];
  });
  const byT = (a: [number, ...unknown[]], c: [number, ...unknown[]]) => a[0] - c[0];
  boxes.sort(byT);
  ball.sort(byT);
  panel.sort(byT);
  events.sort((a, c) => a.t - c.t);
  return { camera, start: minute, end: minute + MINUTE, size: size(b.size, "size", false), boxes, ball, events, panel };
}

// --------------------------------------------------------------- storage

/** Writes through a temporary file, so a reader never sees half a minute. */
async function writeAtomic(file: string, text: string) {
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
  await writeFile(tmp, text);
  try {
    await rename(tmp, file);
  } catch {
    // Windows refuses the rename while a reader has the old file open
    await writeFile(file, text);
    await unlink(tmp).catch(() => {});
  }
}

async function cleanup(camera: string) {
  const now = Date.now();
  if (now - (lastCleanup.get(camera) ?? 0) < CLEANUP_EVERY_MS) return;
  lastCleanup.set(camera, now);
  const dir = overlayDir(camera);
  for (const f of await readdir(dir).catch(() => [] as string[])) {
    const m = /^(\d+)\.json$/.exec(f);
    if (m && Number(m[1]) + MINUTE < now - KEEP_MS) await unlink(path.join(dir, f)).catch(() => {});
    else if (f.endsWith(".tmp")) {
      const st = await stat(path.join(dir, f)).catch(() => null);
      if (st && now - st.mtimeMs > 600_000) await unlink(path.join(dir, f)).catch(() => {});
    }
  }
}

export type Saved = { ok: true; bytes: number } | { ok: false; status: number; error: string };

export async function saveStatic(camera: string, body: unknown): Promise<Saved> {
  let s: OverlayStatic;
  try {
    s = normStatic(body, camera);
  } catch (e) {
    if (e instanceof Bad) return { ok: false, status: 400, error: e.message };
    throw e;
  }
  const text = JSON.stringify(s);
  await mkdir(overlayDir(camera), { recursive: true });
  await writeAtomic(path.join(overlayDir(camera), "static.json"), text);
  return { ok: true, bytes: text.length };
}

export async function saveChunk(camera: string, minute: number, body: unknown): Promise<Saved> {
  const now = Date.now();
  if (!Number.isSafeInteger(minute) || minute % MINUTE !== 0) {
    return { ok: false, status: 400, error: "minuteStartMs must be a whole minute (floor(t / 60000) * 60000)" };
  }
  if (minute + MINUTE < now - KEEP_MS || minute > now + 10 * MINUTE) {
    return { ok: false, status: 400, error: "minute outside the last 24 h" };
  }
  let c: OverlayChunk;
  try {
    c = normChunk(body, camera, minute);
  } catch (e) {
    if (e instanceof Bad) return { ok: false, status: 400, error: e.message };
    throw e;
  }
  const text = JSON.stringify(c);
  await mkdir(overlayDir(camera), { recursive: true });
  await writeAtomic(path.join(overlayDir(camera), `${minute}.json`), text);
  await cleanup(camera);
  return { ok: true, bytes: text.length };
}

// ---------------------------------------------------------------- reading

async function minutesOf(camera: string): Promise<{ minutes: number[]; hasStatic: boolean }> {
  const files = await readdir(overlayDir(camera)).catch(() => [] as string[]);
  const minutes: number[] = [];
  let hasStatic = false;
  for (const f of files) {
    if (f === "static.json") hasStatic = true;
    const m = /^(\d+)\.json$/.exec(f);
    if (m) minutes.push(Number(m[1]));
  }
  minutes.sort((a, b) => a - b);
  return { minutes, hasStatic };
}

/** The fixed drawing's kind, read once per change of static.json. */
const kindCache = new Map<string, { mtimeMs: number; kind: OverlayStatic["kind"] | null }>();
async function staticKind(camera: string): Promise<OverlayStatic["kind"] | null> {
  const p = path.join(overlayDir(camera), "static.json");
  try {
    const st = await stat(p);
    const hit = kindCache.get(camera);
    if (hit && hit.mtimeMs === st.mtimeMs) return hit.kind;
    const k = (JSON.parse(await readFile(p, "utf8")) as { kind?: unknown }).kind;
    const kind = k === "cctv" || k === "detector" ? k : null;
    kindCache.set(camera, { mtimeMs: st.mtimeMs, kind });
    return kind;
  } catch {
    return null;
  }
}

/** The first and last moment with something drawn in one stored minute (the ball, a box, an event, the
 *  card), read once per change of the file: the PC re-sends a growing minute, so its mtime changes. With
 *  `trust`, a span already read is taken without looking at the file again. */
const spanCache = new Map<string, { mtimeMs: number; span: [number, number] | null }>();
async function minuteSpan(camera: string, minute: number, trust = false): Promise<[number, number] | null> {
  const p = path.join(overlayDir(camera), `${minute}.json`);
  if (trust) {
    const known = spanCache.get(p);
    if (known) return known.span;
  }
  try {
    const st = await stat(p);
    const hit = spanCache.get(p);
    if (hit && hit.mtimeMs === st.mtimeMs) return hit.span;
    const c = JSON.parse(await readFile(p, "utf8")) as Partial<OverlayChunk>;
    let a = Infinity;
    let b = -Infinity;
    const see = (t: unknown) => {
      if (typeof t === "number" && Number.isFinite(t)) {
        a = Math.min(a, t);
        b = Math.max(b, t);
      }
    };
    for (const x of c.ball ?? []) see(x[0]);
    for (const x of c.boxes ?? []) if (x[1]?.length) see(x[0]);
    for (const x of c.events ?? []) see(x.t);
    for (const x of c.panel ?? []) see(x[0]);
    const span: [number, number] | null = a <= b ? [a, b] : null;
    spanCache.set(p, { mtimeMs: st.mtimeMs, span });
    if (spanCache.size > 5000) spanCache.delete(spanCache.keys().next().value as string);
    return span;
  } catch {
    return null; // deleted between readdir and read, or half written
  }
}

/** Stretches closer than this are one (a quiet spell inside a rally or between points). */
const SPAN_JOIN_MS = 90_000;
/** An answer is kept while the camera's folder is unchanged, for at most this long (minutes also age out of
 *  the 24 h with nobody writing); every minute file is looked at again at least this often. */
const AVAIL_KEEP_MS = 60_000;
/** A folder changed less than this before it was looked at is not trusted to show the next change: file
 *  times have a coarse clock (a few ms on Linux), and two writes in one tick leave one time. */
const AVAIL_SETTLE_MS = 2000;
/** The PC re-sends the minute it is in: when the folder changed, the spans of minutes that ended longer ago
 *  than this are taken as read before (an old minute sent again late shows at the next full look, within
 *  AVAIL_KEEP_MS). */
const AVAIL_RECENT_MS = 3 * MINUTE;

/** Per camera: the last answer, the folder's mtime it was made for, when, and when every file was last looked at. */
const availCache = new Map<string, { dirMtimeMs: number; at: number; fullAt: number; value: OverlayAvailability }>();

/** Whether the camera has a fixed drawing, the span of its kept minutes and the stretches with something
 *  drawn. The replay page asks every 10 s for every camera of the court; this used to stat every kept
 *  minute file each time (up to 1,440 per camera at the end of a game day). Now an unchanged folder answers
 *  from the last answer with one stat (a new or re-sent minute is a file renamed into the folder, which
 *  changes its mtime), and a changed one looks again only at the minutes the PC may still be writing. */
export async function availability(camera: string): Promise<OverlayAvailability> {
  const now = Date.now();
  const dir = await stat(overlayDir(camera)).catch(() => null);
  if (!dir) {
    availCache.delete(camera);
    return { static: false, first: null, last: null, kind: null, spans: [] };
  }
  const hit = availCache.get(camera);
  if (hit && hit.dirMtimeMs === dir.mtimeMs && now - hit.at < AVAIL_KEEP_MS && hit.at - hit.dirMtimeMs > AVAIL_SETTLE_MS) {
    return hit.value;
  }
  const full = !hit || now - hit.fullAt >= AVAIL_KEEP_MS;
  const { minutes, hasStatic } = await minutesOf(camera);
  const live = minutes.filter((m) => m + MINUTE >= now - KEEP_MS);
  // the moments with something drawn, as stretches (a minute file can hold nothing but an empty card)
  const spans: [number, number][] = [];
  for (const m of live) {
    const sp = await minuteSpan(camera, m, !full && m + MINUTE < now - AVAIL_RECENT_MS);
    if (!sp) continue;
    const last = spans[spans.length - 1];
    if (last && sp[0] - last[1] <= SPAN_JOIN_MS) last[1] = Math.max(last[1], sp[1]);
    else spans.push([sp[0], sp[1]]);
  }
  const value: OverlayAvailability = {
    static: hasStatic,
    first: live.length ? live[0] : null,
    last: live.length ? live[live.length - 1] + MINUTE : null,
    kind: hasStatic ? await staticKind(camera) : null,
    spans,
  };
  availCache.set(camera, { dirMtimeMs: dir.mtimeMs, at: now, fullAt: full ? now : hit!.fullAt, value });
  return value;
}

/** The static layer and the minutes overlapping [from, to), as the JSON text
 *  of { static, chunks } (the stored files passed on as they are), and an
 *  ETag of the files' sizes and times so an unchanged minute costs a 304. */
export async function readSpan(camera: string, from: number, to: number): Promise<{ body: string; etag: string }> {
  const dir = overlayDir(camera);
  const { minutes, hasStatic } = await minutesOf(camera);
  const want = minutes.filter((m) => m < to && m + MINUTE > from);
  const files = [...(hasStatic ? ["static.json"] : []), ...want.map((m) => `${m}.json`)];
  const read = await Promise.all(
    files.map(async (f) => {
      const p = path.join(dir, f);
      try {
        const [st, text] = await Promise.all([stat(p), readFile(p, "utf8")]);
        return { f, text, sig: `${f}:${st.size}:${Math.round(st.mtimeMs)}` };
      } catch {
        return null; // deleted between readdir and read
      }
    }),
  );
  const ok = read.filter((x): x is { f: string; text: string; sig: string } => x !== null);
  const st = ok.find((x) => x.f === "static.json");
  const chunks = ok.filter((x) => x.f !== "static.json");
  const body = `{"static":${st ? st.text : "null"},"chunks":[${chunks.map((c) => c.text).join(",")}]}`;
  const etag = `W/"${createHash("sha1").update(`${from}|${to}|${ok.map((x) => x.sig).join("|")}`).digest("base64url").slice(0, 22)}"`;
  return { body, etag };
}

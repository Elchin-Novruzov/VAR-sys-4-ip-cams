/** Keyframe thumbnails: a small JPEG of every recorded GOP's keyframe, per camera, for the replay's previews (since
 *  2026-12-12): the picture under the finger while the bar is dragged, and the target moment in every tile while a
 *  jump's full-quality GOPs download.
 *
 *  Why: a tile showed nothing new until a whole full-quality GOP had arrived (~0.5 MB a camera; a club camera's
 *  keyframe alone is ~400 KB). Dragging the bar left every tile on the picture from before the drag, and a
 *  six-camera jump showed the old moment for ~1.5 s on a 20 Mbit/s line. YouTube, Apple and Netflix show a small
 *  keyframe image at once, then the sharp frame. A thumbnail here is ~15 KB.
 *
 *  A thumbnail is the segment's keyframe -- the GOP's first frame, up to 1 s before the moment on a detector
 *  camera, 2 s on a club camera -- about 400 px wide. It is a preview: the page labels it, never shows it during
 *  frame steps, and a call is never judged on it.
 *
 *  How:
 *   - In the background (keepThumbsMade, started by instrumentation.ts next to the index warmer): every 5 s, one
 *     camera after another, the GOPs the replay index (lib/recordings.ts) cut since the last pass. Their keyframes
 *     alone go to ONE ffmpeg per camera, as an fMP4 on its stdin: the recording session's init section, then each
 *     keyframe as its own moof+mdat (CameraIndex.segment(file, from, from + 1)). ffmpeg decodes only those, H.264
 *     and H.265 alike, scales them and writes JPEGs into a temporary folder; each is then renamed into place, so a
 *     reader never sees half a file: CLIPS_DIR/thumbs/<camera>/<file>/<from>.jpg, the same <file> and <from> as
 *     the segment URL seg/<file>/<from>-<to>.m4s. ffmpeg runs with one thread at the lowest priority, and a pass
 *     never overlaps the last one. The first pass after a start reaches 5 minutes back (what a deploy's downtime
 *     missed; thumbnails on disk are kept and not made again); anything older is made when asked.
 *   - On request (thumbnail(), the route /api/replay/<camera>/thumb/<file>/<from>.jpg): a thumbnail not made yet
 *     whose segment exists is made now and kept. At most two ffmpeg at a time, below-normal priority, each taking
 *     every keyframe of its camera that waits (a drag over old footage asks for many at once), the newest first.
 *     A request waits at most 3 s, then gets nothing (404: the page shows no preview).
 *   - A recording's thumbnails go with it: once a minute, a folder whose recording file is gone is removed (also
 *     with thumbnails off, so none are left behind).
 *   - A broken setup is said once and pauses all of it 10 minutes, instead of being tried again for every keyframe
 *     of every pass: at once when ffmpeg cannot be started (not installed, or THUMBS_FFMPEG is not a program),
 *     after six failures in a row otherwise (runs that fail, a thumbnails folder that cannot be written).
 *
 *  Settings (.env.example): THUMBS=0 turns it off, THUMBS=request makes thumbnails only when asked (no background
 *  work: the club cameras' H.265 keyframes are most of the cost, below), THUMBS_WIDTH (default 400),
 *  THUMBS_FFMPEG (default "ffmpeg" from PATH; the Docker image installs it).
 *
 *  Cost, measured 2026-12-12 on the dev PC (i7-11700K, Windows, ffmpeg 8.1, one thread; var-replay COMMIT_LOG):
 *  ~8 ms of CPU per keyframe on a detector camera (H.264 1280x800, one a second) and ~57 ms on a club camera
 *  (H.265 2560x1440, one every 2 s; the decode is nearly all of it), each ffmpeg's start included -- ~45 ms on
 *  Windows (a 213 MB static build), which a pass's few keyframes share: a 5 s pass cost 31-63 ms per detector
 *  camera and 156-188 ms per club camera. On request: ~60 ms (detector) / ~100 ms (club) for one thumbnail, from
 *  disk 0.3 ms. The job says what it spent in the log: "[thumbs] last 60 min: ...". */

import { type ChildProcessByStdio, spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import { mkdir, readdir, readFile, rename, rm, rmdir, stat } from "node:fs/promises";
import { constants as osConstants, setPriority } from "node:os";
import path from "node:path";
import type { Readable, Writable } from "node:stream";
import { clipsDir } from "./clips";
import { type CameraIndex, type Chunk, indexedCameras, RECORDING_NAME_RE, recordingsDir, replayIndex } from "./recordings";

// ------------------------------------------------------------------ settings

/** THUMBS: unset (or anything else) = on; "request" = made only when asked (the route), nothing in the background;
 *  0 (or off / false / no) = off: no ffmpeg at all, the route answers 404 and the page shows no previews. In
 *  every mode the thumbnails already made go with their recordings. Read on every use: a dev server or a test
 *  picks a change up without a restart. */
function thumbsMode(): "on" | "request" | "off" {
  const v = (process.env.THUMBS ?? "").trim();
  if (/^(0|off|false|no)$/i.test(v)) return "off";
  return /^request$/i.test(v) ? "request" : "on";
}

/** Whether the route may answer with thumbnails (THUMBS is not 0). */
export function thumbsEnabled(): boolean {
  return thumbsMode() !== "off";
}

const DEFAULT_WIDTH = 400;

/** THUMBS_WIDTH: the JPEG's width in pixels (default 400, kept within 64-1920; never wider than the camera); the
 *  height follows the camera's shape. A new width applies to the thumbnails made from then on. */
function thumbWidth(): number {
  const w = Math.round(Number(process.env.THUMBS_WIDTH));
  return w >= 64 && w <= 1920 ? w : DEFAULT_WIDTH;
}

/** THUMBS_FFMPEG: the ffmpeg to run, when it is not "ffmpeg" on PATH (e.g. a service whose PATH lacks it). */
export function ffmpegBin(): string {
  return process.env.THUMBS_FFMPEG?.trim() || "ffmpeg";
}

/** ffmpeg's JPEG quality (-q:v, 2 best .. 31 worst): ~14 KB at 400 px on a detector camera, ~17 KB on a club one. */
const JPEG_QUALITY = 5;
/** The background pass: every this often, the first one this long after the start (after the index's first
 *  build, which a pass would otherwise wait for). */
const PASS_EVERY_MS = 5000;
const FIRST_PASS_AFTER_MS = 10_000;
/** How far back from a camera's newest GOP the first pass after a start reaches, and a pass that fell behind:
 *  older GOPs are made when asked. 5 minutes covers a deploy (the web container is down ~1-2 min). */
const CATCH_UP_MS = 5 * 60_000;
/** Keyframes per background ffmpeg at most: ~4.5 s of one core with a club camera's. */
const MAX_BATCH = 90;
const BATCH_TIMEOUT_MS = 60_000;
/** On request: ffmpeg processes at once, keyframes each, how long a request waits for its thumbnail, when such an
 *  ffmpeg is killed, and how many keyframes of one camera may wait (the oldest are dropped first: the finger has
 *  moved on from them). */
const ASK_RUNNING_MAX = 2;
const ASK_BATCH = 16;
const ASK_WAIT_MS = 3000;
const ASK_TIMEOUT_MS = 10_000;
const ASK_QUEUE_MAX = 48;
/** A keyframe ffmpeg could not turn into a picture on its own is not tried again for this long. */
const FAILED_KEEP_MS = 10 * 60_000;
const FAILED_MAX = 5000;
/** ffmpeg could not be started at all (not installed, not a program), or this many tries failed in a row (any
 *  camera): nothing is tried for PAUSE_MS, and it is said once. */
const RUNS_FAILED_PAUSE = 6;
const PAUSE_MS = 10 * 60_000;
/** Spawn errors that mean the server is short of processes, open files or memory, not that the ffmpeg is unusable:
 *  failed tries like any other (RUNS_FAILED_PAUSE), not a pause at once. */
const SPAWN_BUSY = new Set(["EAGAIN", "EMFILE", "ENFILE", "ENOMEM"]);
/** Deleted recordings are looked for this often; a temporary folder older than TMP_STALE_MS was left by a
 *  process that died. */
const CLEAN_EVERY_MS = 60_000;
const TMP_STALE_MS = 10 * 60_000;
/** What the job spent goes to the log 10 minutes after the start, then every hour. */
const REPORT_FIRST_MS = 10 * 60_000;
const REPORT_EVERY_MS = 60 * 60_000;
/** Camera paths are folder names here: letters, digits, - and _ only (config/courts.json and the detector paths
 *  are; the route has already checked the camera is a court's). */
const CAMERA_RE = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/;

// ------------------------------------------------------------------ state

/** A thumbnail someone asked for that is not made yet. */
type Want = {
  key: string;
  camera: string;
  idx: CameraIndex;
  chunk: Chunk;
  /** When it was asked for: the newest is made first. */
  at: number;
  /** Requests waiting for it; one nobody waits for any more is dropped unless its ffmpeg already runs. */
  waiters: number;
  started: boolean;
  done: Promise<Buffer | null>;
  settle: (jpg: Buffer | null) => void;
};

type State = {
  job: { stop(): void } | null;
  /** Per camera: the last GOP a background pass took. */
  frontier: Map<string, { name: string; from: number }>;
  /** Keyframes ffmpeg could not make alone (key -> not before). */
  failed: Map<string, number>;
  /** Asked for and not made yet, by key; `running` of them have an ffmpeg now. */
  wants: Map<string, Want>;
  running: number;
  /** RUNS_FAILED_PAUSE tries failed in a row, or ffmpeg cannot be started: no thumbnail work before this time. */
  pausedUntil: number;
  runsFailed: number;
  cleanedAt: number;
  /** Error lines are said at most once a minute per camera. */
  saidAt: Map<string, number>;
  /** Since `since`, per camera: thumbnails made, ffmpeg processes run, and the CPU they used (their own count). */
  stats: { since: number; reported: boolean; failed: number; cams: Map<string, { made: number; runs: number; cpuMs: number }> };
};

// On globalThis, like the replay index: the dev server gives each route its own copy of this module, and the
// background job (instrumentation.ts) and every route copy must share one queue and one limit of two ffmpeg.
const G = globalThis as unknown as { __padelThumbsV1?: State };
function state(): State {
  return (G.__padelThumbsV1 ??= {
    job: null,
    frontier: new Map(),
    failed: new Map(),
    wants: new Map(),
    running: 0,
    pausedUntil: 0,
    runsFailed: 0,
    cleanedAt: 0,
    saidAt: new Map(),
    stats: { since: Date.now(), reported: false, failed: 0, cams: new Map() },
  });
}

// ------------------------------------------------------------------ files

/** CLIPS_DIR/thumbs (on the VPS the clips volume: the recordings volume is read-only for this site). */
export function thumbsDir(): string {
  return path.join(clipsDir(), "thumbs");
}

const thumbPath = (camera: string, file: string, from: number) => path.join(thumbsDir(), camera, file, `${from}.jpg`);
const keyOf = (camera: string, file: string, from: number) => `${camera}/${file}/${from}`;

/** Where a segment sits on the timeline against frame `from` of recording `name`: negative when it comes first.
 *  Recording file names sort by time (RECORDING_NAME_RE), then frames by their number in the file. */
function cmp(c: Chunk, name: string, from: number): number {
  return c.file.name < name ? -1 : c.file.name > name ? 1 : c.from - from;
}

/** The segment (GOP) of `file` that starts at frame `from`, if the index has it. The index's segments are in
 *  timeline order (its playlist numbers them that way). */
function chunkAt(idx: CameraIndex, file: string, from: number): Chunk | undefined {
  const ch = idx.chunks;
  let lo = 0;
  let hi = ch.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const d = cmp(ch[mid], file, from);
    if (d === 0) return ch[mid];
    if (d < 0) lo = mid + 1;
    else hi = mid - 1;
  }
  return undefined;
}

function say(st: State, camera: string, what: string) {
  const now = Date.now();
  if (now - (st.saidAt.get(camera) ?? 0) < 60_000) return;
  st.saidAt.set(camera, now);
  console.error(`[thumbs] ${camera}: ${what}`);
}

function failedLately(st: State, key: string): boolean {
  const until = st.failed.get(key);
  if (until === undefined) return false;
  if (until > Date.now()) return true;
  st.failed.delete(key);
  return false;
}

function markFailed(st: State, key: string) {
  st.failed.delete(key);
  st.failed.set(key, Date.now() + FAILED_KEEP_MS);
  st.stats.failed++;
  // the oldest go first (a Map keeps insertion order)
  for (const k of st.failed.keys()) {
    if (st.failed.size <= FAILED_MAX) break;
    st.failed.delete(k);
  }
}

// ------------------------------------------------------------------ ffmpeg

/** What one ffmpeg made; `ran` = a process ran (counted in the log with its CPU); `why` = it failed; `noFfmpeg` =
 *  the ffmpeg set cannot be started at all (account() then pauses everything at once). */
type Batch = { made: Chunk[]; cpuMs: number; ran: boolean; why?: string; noFfmpeg?: boolean };

/** One ffmpeg over `chunks` -- one camera, one recording session, timeline order -- writing 1.jpg, 2.jpg, ... into
 *  `dir`, one picture per keyframe fed, in that order. Returns the chunks fed (a keyframe whose file was deleted
 *  meanwhile is left out) and the CPU the process used (its own -benchmark line). */
async function runFfmpeg(
  idx: CameraIndex,
  chunks: Chunk[],
  dir: string,
  priority: number,
  timeoutMs: number,
): Promise<{ fed: Chunk[]; ok: boolean; ran: boolean; cpuMs: number; why?: string; noFfmpeg?: boolean }> {
  const init = idx.init(chunks[0].run.initKey);
  if (!init) return { fed: [], ok: false, ran: false, cpuMs: 0, why: "no init section" };
  const w = thumbWidth();
  // -skip_frame nokey: only keyframes are fed, and anything else that slipped in is not decoded (it would be a
  //   broken picture); it then gives one picture fewer than fed, and the batch is retried keyframe by keyframe.
  // -fps_mode passthrough: one picture per decoded frame, none doubled or dropped to make a frame rate (the image2
  //   muxer would otherwise get a constant rate).
  // format=yuvj420p: full-range YUV, which every ffmpeg's JPEG encoder takes (the club cameras send limited range,
  //   the detector copies full range; both come out right).
  // level+info: each line tagged with its level, so errors are told from the -benchmark line.
  const args = [
    "-hide_banner",
    "-nostats",
    "-loglevel",
    "level+info",
    "-benchmark",
    "-threads",
    "1",
    "-filter_threads",
    "1",
    "-skip_frame",
    "nokey",
    "-f",
    "mp4",
    "-i",
    "pipe:0",
    "-map",
    "0:v:0",
    "-vf",
    `scale='min(${w},iw)':-2,format=yuvj420p`,
    "-fps_mode",
    "passthrough",
    "-c:v",
    "mjpeg",
    "-q:v",
    String(JPEG_QUALITY),
    "-threads",
    "1",
    "-f",
    "image2",
    "-start_number",
    "1",
    "%d.jpg",
  ];
  // ffmpeg could not be started. Windows throws at once for a file it cannot run (EFTYPE for a text file, UNKNOWN
  // for a broken .exe), Linux for ENOEXEC or EPERM; a missing program, a folder, or a file without +x (EACCES on
  // Linux) comes as an 'error' event before 'spawn' instead. Each is a wrong THUMBS_FFMPEG or no ffmpeg at all:
  // `noFfmpeg`, which pauses the work at once with that advice -- tried again for every keyframe of every pass, it
  // only marked them all failed and moved past them. Two look alike and are not: ENOENT for a missing working
  // folder (ours, deleted meanwhile), and a server short of processes, files or memory (SPAWN_BUSY). Those are
  // failed tries like any other.
  const notStarted = async (e: NodeJS.ErrnoException) => {
    const ourFolder = e.code === "ENOENT" && !(await stat(dir).then(() => true, () => false));
    return { fed: [], ok: false, ran: false, cpuMs: 0, why: e.message, noFfmpeg: !ourFolder && !SPAWN_BUSY.has(e.code ?? "") };
  };
  let child: ChildProcessByStdio<Writable, null, Readable>;
  try {
    child = spawn(ffmpegBin(), args, { cwd: dir, stdio: ["pipe", "ignore", "pipe"], windowsHide: true });
  } catch (e) {
    return notStarted(e as NodeJS.ErrnoException);
  }
  // 'spawn' comes first when the process started; an 'error' without it means it never did
  let spawned = false;
  child.once("spawn", () => {
    spawned = true;
  });
  let exited = false;
  const exit = new Promise<{ code: number | null; error?: NodeJS.ErrnoException }>((resolve) => {
    child.once("error", (error: NodeJS.ErrnoException) => resolve({ code: null, error }));
    child.once("close", (code) => resolve({ code }));
  }).finally(() => {
    exited = true;
  });
  // short of open files (EMFILE, ENFILE) Node gives the child no pipes at all, only the 'error' event: a failed try
  if (!child.stdin || !child.stderr) {
    const r = await exit;
    return { fed: [], ok: false, ran: false, cpuMs: 0, why: r.error?.message ?? "spawn: no pipes" };
  }
  // lowest priority for the background, below normal on request (os.setPriority: nice on Linux, the priority
  // class on Windows); a process that is already gone has nothing to lower
  if (child.pid) {
    try {
      setPriority(child.pid, priority);
    } catch {}
  }
  let err = "";
  child.stderr.setEncoding("utf8");
  child.stderr.on("data", (s: string) => {
    err = (err + s).slice(-16_384);
  });
  const timer = setTimeout(() => child.kill("SIGKILL"), timeoutMs);
  (timer as { unref?: () => void }).unref?.();
  child.stdin.on("error", () => {}); // ffmpeg gone early (EPIPE): its exit says why

  const fed: Chunk[] = [];
  // stops reading keyframes from disk once ffmpeg is gone (it could not start, or failed)
  const write = async (b: Buffer): Promise<boolean> => {
    if (exited || child.stdin.destroyed) return false;
    if (child.stdin.write(b)) return true;
    return Promise.race([once(child.stdin, "drain").then(() => true, () => false), exit.then(() => false)]);
  };
  if (await write(init)) {
    for (const c of chunks) {
      // the keyframe alone, as the segment route would cut it: one moof+mdat with the stream's own times; one that
      // cannot be read (its file deleted meanwhile) is left out
      const piece = await idx.segment(c.file.name, c.from, c.from + 1).catch(() => null);
      if (!piece) continue;
      if (!(await write(piece))) break;
      fed.push(c);
    }
  }
  child.stdin.end();
  const r = await exit;
  clearTimeout(timer);
  const bench = /bench: utime=([\d.]+)s stime=([\d.]+)s/.exec(err);
  const cpuMs = bench ? Math.round((Number(bench[1]) + Number(bench[2])) * 1000) : 0;
  if (r.error) {
    // before 'spawn': it never started (above); after it: the process could not be killed, a run that failed
    if (!spawned) return notStarted(r.error);
    return { fed, ok: false, ran: true, cpuMs, why: r.error.message };
  }
  if (r.code !== 0) {
    const last = err.split(/\r?\n/).filter((l) => /\[(error|fatal|panic)\]/.test(l)).at(-1)?.trim();
    return { fed, ok: false, ran: true, cpuMs, why: `ffmpeg exit ${r.code ?? "killed"}${last ? `: ${last.slice(0, 200)}` : ""}` };
  }
  return { fed, ok: true, ran: true, cpuMs };
}

/** One ffmpeg for `chunks` (one camera, one session, timeline order); each picture renamed into its place. */
async function makeBatch(camera: string, idx: CameraIndex, chunks: Chunk[], priority: number, timeoutMs: number): Promise<Batch> {
  const tmp = path.join(thumbsDir(), ".tmp", `${process.pid}-${randomBytes(6).toString("hex")}`);
  try {
    await mkdir(tmp, { recursive: true });
    const r = await runFfmpeg(idx, chunks, tmp, priority, timeoutMs);
    if (!r.ok) return { made: [], cpuMs: r.cpuMs, ran: r.ran, why: r.why, noFfmpeg: r.noFfmpeg };
    // ffmpeg numbers its pictures 1, 2, ... in the order they come out. Keyframes only: each decodes alone and
    // comes out in the order fed. One missing (a keyframe it could not decode) would put every later picture on
    // the wrong GOP, so then none is kept and the caller tries each keyframe alone.
    const pics = (await readdir(tmp)).filter((n) => /^\d+\.jpg$/.test(n));
    if (pics.length !== r.fed.length) {
      return { made: [], cpuMs: r.cpuMs, ran: true, why: `${pics.length} pictures for ${r.fed.length} keyframes` };
    }
    const made: Chunk[] = [];
    const dirs = new Set<string>();
    for (let i = 0; i < r.fed.length; i++) {
      const c = r.fed[i];
      const to = thumbPath(camera, c.file.name, c.from);
      const d = path.dirname(to);
      try {
        if (!dirs.has(d)) {
          await mkdir(d, { recursive: true });
          dirs.add(d);
        }
        // same volume as the temporary folder: the rename is atomic, a reader gets the old file or the whole new one
        await rename(path.join(tmp, `${i + 1}.jpg`), to);
        made.push(c);
      } catch {
        // left out: made again when asked
      }
    }
    return { made, cpuMs: r.cpuMs, ran: true };
  } catch (e) {
    return { made: [], cpuMs: 0, ran: false, why: (e as Error).message };
  } finally {
    await rm(tmp, { recursive: true, force: true }).catch(() => {});
  }
}

/** Makes the thumbnails of `chunks` (one camera, timeline order): one ffmpeg per recording session among them --
 *  normally one, as a session ends only when the camera restarts or changes its settings. A batch that fails as a
 *  whole is tried again keyframe by keyframe (one bad keyframe must not cost its neighbours their thumbnails); a
 *  keyframe that fails alone is not tried again for 10 minutes -- unless that failure paused the work (account):
 *  then it was ffmpeg's or the server's, not the keyframe's. Returns the chunks whose thumbnail is now on disk. */
async function makeThumbs(camera: string, idx: CameraIndex, chunks: Chunk[], priority: number, timeoutMs: number): Promise<Chunk[]> {
  const st = state();
  const paused = () => Date.now() < st.pausedUntil;
  const made: Chunk[] = [];
  const groups: Chunk[][] = [];
  for (const c of chunks) {
    const g = groups.at(-1);
    // a new session starts its stream times again and may have another init section: its own ffmpeg
    if (g && g[0].run === c.run) g.push(c);
    else groups.push([c]);
  }
  for (const g of groups) {
    if (paused()) return made;
    const b = await makeBatch(camera, idx, g, priority, timeoutMs);
    account(st, camera, b);
    made.push(...b.made);
    if (!b.why || paused()) continue;
    if (g.length === 1) {
      markFailed(st, keyOf(camera, g[0].file.name, g[0].from));
      say(st, camera, `no thumbnail for ${g[0].file.name}/${g[0].from}: ${b.why}`);
      continue;
    }
    say(st, camera, `${g.length} keyframes from ${g[0].file.name}/${g[0].from}: ${b.why}; trying them one by one`);
    for (const c of g) {
      if (paused()) return made;
      const one = await makeBatch(camera, idx, [c], priority, timeoutMs);
      account(st, camera, one);
      if (one.made.length) made.push(...one.made);
      else if (one.why && !paused()) markFailed(st, keyOf(camera, c.file.name, c.from));
    }
  }
  return made;
}

/** Counts a batch for the log, and stops all thumbnail work for PAUSE_MS when ffmpeg cannot be started at all (not
 *  installed, THUMBS_FFMPEG not a program), or when RUNS_FAILED_PAUSE tries have failed in a row: runs that failed
 *  (an option an older build does not know, a full disk) and tries that never got to run (the thumbnails folder
 *  cannot be written, no process or file handle to spare) alike. Each would otherwise be tried again for every
 *  keyframe of every pass. One success clears the count. */
function account(st: State, camera: string, b: Batch) {
  const s = st.stats.cams.get(camera) ?? { made: 0, runs: 0, cpuMs: 0 };
  s.made += b.made.length;
  s.runs += b.ran ? 1 : 0;
  s.cpuMs += b.cpuMs;
  st.stats.cams.set(camera, s);
  if (b.noFfmpeg) {
    return pause(st, `ffmpeg (${ffmpegBin()}) could not be started (${b.why})`, "Install ffmpeg or set THUMBS_FFMPEG to one that runs");
  }
  if (!b.why) {
    st.runsFailed = 0;
    return;
  }
  if (++st.runsFailed >= RUNS_FAILED_PAUSE) {
    pause(
      st,
      `${st.runsFailed} tries in a row failed (the last on ${camera}: ${b.why})`,
      "Fix the cause (an ffmpeg older than 5.1, a full or read-only disk)",
    );
  }
}

function pause(st: State, why: string, advice: string) {
  st.pausedUntil = Date.now() + PAUSE_MS;
  st.runsFailed = 0;
  console.error(
    `[thumbs] ${why}: no thumbnails for ${PAUSE_MS / 60_000} minutes, then it tries again. ` +
      `${advice}, or turn thumbnails off with THUMBS=0.`,
  );
}

// ------------------------------------------------------------------ the background job

/** The GOPs of a camera since its last pass (at most CATCH_UP_MS back from its newest and MAX_BATCH of them, the
 *  oldest first): `took`, the last of them (the camera's next frontier), and `todo`, those not already on disk
 *  nor failed lately. */
async function newGops(st: State, camera: string, idx: CameraIndex): Promise<{ took: Chunk | null; todo: Chunk[] }> {
  const ch = idx.chunks;
  if (!ch.length) return { took: null, todo: [] };
  const since = ch[ch.length - 1].wall - CATCH_UP_MS;
  const last = st.frontier.get(camera);
  let i = ch.length;
  while (i > 0) {
    const c = ch[i - 1];
    if (c.wall < since || (last && cmp(c, last.name, last.from) <= 0)) break;
    i--;
  }
  const take = ch.slice(i, i + MAX_BATCH);
  if (!take.length) return { took: null, todo: [] };
  // made before (by an earlier run of the site: they stay on the volume, or on request): one listing per file
  const onDisk = new Map<string, Set<string>>();
  const todo: Chunk[] = [];
  for (const c of take) {
    let have = onDisk.get(c.file.name);
    if (!have) {
      have = new Set(await readdir(path.join(thumbsDir(), camera, c.file.name)).catch(() => [] as string[]));
      onDisk.set(c.file.name, have);
    }
    if (!have.has(`${c.from}.jpg`) && !failedLately(st, keyOf(camera, c.file.name, c.from))) todo.push(c);
  }
  return { took: take[take.length - 1], todo };
}

async function pass(st: State, stopped: () => boolean): Promise<void> {
  // every camera the replay index has: the index warmer keeps the same list (and a camera asked for since)
  for (const camera of thumbsMode() === "on" ? indexedCameras() : []) {
    if (stopped() || Date.now() < st.pausedUntil) break;
    if (!CAMERA_RE.test(camera)) continue;
    const idx = await replayIndex(camera, Infinity); // as the warmer left it: no directory read here
    const { took, todo } = await newGops(st, camera, idx);
    if (todo.length) await makeThumbs(camera, idx, todo, osConstants.priority.PRIORITY_LOW, BATCH_TIMEOUT_MS);
    // past them for good, unless the work stopped for a broken ffmpeg: the pass after the pause takes them again
    // (within CATCH_UP_MS; those made meanwhile are on disk and left out)
    if (took && Date.now() >= st.pausedUntil) st.frontier.set(camera, { name: took.file.name, from: took.from });
  }
  if (stopped()) return;
  // in every mode, also while paused: a deleted recording's thumbnails go
  if (Date.now() - st.cleanedAt >= CLEAN_EVERY_MS) {
    st.cleanedAt = Date.now();
    await clean();
  }
  report(st);
}

/** Removes the thumbnails of recordings that are gone (MediaMTX deletes them after recordDeleteAfter), and
 *  temporary folders a dead process left. Only what this module writes is touched: camera folders, recording-named
 *  folders in them, and .tmp. */
async function clean(): Promise<void> {
  const root = thumbsDir();
  // "gone" is believed only when the recordings folder itself is there: a missing mount (the volume not attached,
  // a wrong RECORDINGS_DIR) must not wipe every thumbnail
  const recordingsThere = await stat(recordingsDir()).then(
    (s) => s.isDirectory(),
    () => false,
  );
  const cams = await readdir(root, { withFileTypes: true }).catch(() => []);
  const indexed = new Set(indexedCameras());
  for (const d of cams) {
    if (!d.isDirectory()) continue;
    if (d.name === ".tmp") {
      await cleanTmp(path.join(root, d.name));
      continue;
    }
    if (!recordingsThere || !CAMERA_RE.test(d.name)) continue;
    // the files the index knows are there: only the others are looked at on disk (normally the few MediaMTX
    // deleted since the last look)
    const known = indexed.has(d.name) ? new Set((await replayIndex(d.name, Infinity)).files.map((f) => f.name)) : null;
    const camDir = path.join(root, d.name);
    const files = await readdir(camDir).catch(() => [] as string[]);
    let left = files.length;
    for (const f of files) {
      if (!RECORDING_NAME_RE.test(f) || known?.has(f)) continue;
      const gone = await stat(path.join(recordingsDir(), d.name, `${f}.mp4`)).then(
        () => false,
        (e: NodeJS.ErrnoException) => e.code === "ENOENT",
      );
      if (!gone) continue;
      await rm(path.join(camDir, f), { recursive: true, force: true }).catch(() => {});
      left--;
    }
    if (left === 0) await rmdir(camDir).catch(() => {});
  }
}

async function cleanTmp(dir: string) {
  for (const name of await readdir(dir).catch(() => [] as string[])) {
    const p = path.join(dir, name);
    const old = await stat(p).then(
      (s) => Date.now() - s.mtimeMs > TMP_STALE_MS,
      () => false,
    );
    if (old) await rm(p, { recursive: true, force: true }).catch(() => {});
  }
}

/** One line in the log: what was made and what ffmpeg spent, per camera (10 minutes after the start, then hourly). */
function report(st: State) {
  const s = st.stats;
  const span = Date.now() - s.since;
  if (span < (s.reported ? REPORT_EVERY_MS : REPORT_FIRST_MS)) return;
  const cams = [...s.cams].filter(([, c]) => c.made > 0 || c.cpuMs > 0);
  if (cams.length || s.failed) {
    const made = cams.reduce((a, [, c]) => a + c.made, 0);
    const cpuMs = cams.reduce((a, [, c]) => a + c.cpuMs, 0);
    // per camera: made, in how many ffmpeg runs, and CPU per thumbnail (the runs' start-up included)
    const each = cams.map(
      ([cam, c]) => `${cam} ${c.made} in ${c.runs} runs${c.made ? `, ${Math.round(c.cpuMs / c.made)} ms each` : ""}`,
    );
    console.log(
      `[thumbs] last ${Math.round(span / 60_000)} min: ${made} made, ${s.failed} failed; ffmpeg ${(cpuMs / 1000).toFixed(1)} CPU-s ` +
        `= ${((cpuMs / span) * 100).toFixed(1)} % of one core (${each.join("; ")})`,
    );
  }
  st.stats = { since: Date.now(), reported: true, failed: 0, cams: new Map() };
}

/** Makes the thumbnails of every camera's new GOPs in the background (started by instrumentation.ts). A pass
 *  every PASS_EVERY_MS, skipped while the last one still runs (a slow disk or a busy server never stacks them);
 *  the first one FIRST_PASS_AFTER_MS after the start. With THUMBS=request or 0 a pass only removes the
 *  thumbnails of deleted recordings (once a minute). A second call (a dev reload re-running register()) stops the
 *  first loop instead of stacking a second one. */
export function keepThumbsMade(): void {
  const st = state();
  st.job?.stop();
  st.job = null;
  let stopped = false;
  let busy = false;
  let every: ReturnType<typeof setInterval> | null = null;
  const tick = () => {
    if (busy || stopped) return;
    busy = true;
    void pass(st, () => stopped)
      .catch((e) => say(st, "background", `pass failed: ${(e as Error).message}`))
      .finally(() => {
        busy = false;
      });
  };
  const first = setTimeout(() => {
    if (stopped) return;
    tick();
    every = setInterval(tick, PASS_EVERY_MS);
    (every as { unref?: () => void }).unref?.(); // never what keeps the process alive
  }, FIRST_PASS_AFTER_MS);
  (first as { unref?: () => void }).unref?.();
  st.job = {
    stop() {
      stopped = true;
      clearTimeout(first);
      if (every) clearInterval(every);
    },
  };
  st.stats = { since: Date.now(), reported: false, failed: 0, cams: new Map() };
  const mode = thumbsMode();
  console.log(
    mode === "off"
      ? "[thumbs] off (THUMBS=0): the replay shows no previews; thumbnails already made go with their recordings"
      : `[thumbs] ${mode === "on" ? "on" : "on request only (THUMBS=request)"}: keyframe thumbnails ${thumbWidth()} px wide` +
          `${mode === "on" ? `, a pass every ${PASS_EVERY_MS / 1000} s` : ""}, in ${thumbsDir()}`,
  );
}

// ------------------------------------------------------------------ on request

/** The thumbnail of the segment of `camera` that starts at frame `from` of recording `file` (the route's): from
 *  disk, else made now when that segment exists. Null when there is none: thumbnails off, no such segment, ffmpeg
 *  missing or failing on it, or not made within ASK_WAIT_MS (it is still kept when its ffmpeg finishes later), or
 *  the request went away. */
export async function thumbnail(camera: string, file: string, from: number, signal?: AbortSignal): Promise<Buffer | null> {
  if (!thumbsEnabled() || !CAMERA_RE.test(camera) || !RECORDING_NAME_RE.test(file) || !Number.isSafeInteger(from) || from < 0) {
    return null;
  }
  const made = await readFile(thumbPath(camera, file, from)).catch(() => null);
  if (made) return made;
  const st = state();
  const key = keyOf(camera, file, from);
  if (Date.now() < st.pausedUntil || failedLately(st, key)) return null;
  let w = st.wants.get(key);
  if (!w) {
    // the segment must exist: a GOP of a file this camera's index knows (the segment route's lookup)
    let idx = await replayIndex(camera, Infinity);
    if (!idx.file(file)) idx = await replayIndex(camera, 0);
    const chunk = chunkAt(idx, file, from);
    if (!chunk) return null;
    w = st.wants.get(key); // asked for meanwhile
    if (!w) {
      let settle: (jpg: Buffer | null) => void = () => {};
      const done = new Promise<Buffer | null>((resolve) => {
        settle = resolve;
      });
      w = { key, camera, idx, chunk, at: Date.now(), waiters: 0, started: false, done, settle };
      st.wants.set(key, w);
      dropOldest(st, camera);
      pump(st);
    }
  }
  return wait(st, w, signal);
}

/** The picture of a camera at about moment `at` (ms, on the camera's own recording clock): the last keyframe up to it.
 *  For the list of cameras a visitor outside the club chooses from (components/camera-choice.tsx). Null when nothing
 *  was recorded within STILL_REACH_MS of it: an older picture would pass for that moment. */
export async function stillAt(camera: string, at: number, signal?: AbortSignal): Promise<Buffer | null> {
  const ch = (await replayIndex(camera)).chunks;
  let lo = 0;
  let hi = ch.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (ch[mid].wall <= at) lo = mid + 1;
    else hi = mid;
  }
  // (in a gap, or before the first one: the next keyframe, when that one is near)
  const c = [ch[lo - 1], ch[lo]].find((x) => x && Math.abs(x.wall - at) <= STILL_REACH_MS);
  return c ? thumbnail(camera, c.file.name, c.from, signal) : null;
}
const STILL_REACH_MS = 60_000;

async function wait(st: State, w: Want, signal?: AbortSignal): Promise<Buffer | null> {
  if (signal?.aborted) return null;
  w.waiters++;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let onAbort = () => {};
  const gaveUp = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), ASK_WAIT_MS);
    onAbort = () => resolve(null);
    signal?.addEventListener("abort", onAbort, { once: true });
  });
  try {
    return await Promise.race([w.done, gaveUp]);
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", onAbort);
    w.waiters--;
    // nobody waits for it any more and nothing was spent on it yet
    if (w.waiters === 0 && !w.started && st.wants.get(w.key) === w) {
      st.wants.delete(w.key);
      w.settle(null);
    }
  }
}

/** At most ASK_QUEUE_MAX keyframes of one camera wait: past that the oldest asks are answered "none". */
function dropOldest(st: State, camera: string) {
  const waiting = [...st.wants.values()].filter((w) => w.camera === camera && !w.started);
  if (waiting.length <= ASK_QUEUE_MAX) return;
  waiting.sort((a, b) => a.at - b.at);
  for (const w of waiting.slice(0, waiting.length - ASK_QUEUE_MAX)) {
    st.wants.delete(w.key);
    w.settle(null);
  }
}

/** Starts ffmpeg for waiting thumbnails while fewer than ASK_RUNNING_MAX run: the newest ask first (where the
 *  finger is now), with up to ASK_BATCH other waiting keyframes of its camera and recording session. */
function pump(st: State) {
  while (st.running < ASK_RUNNING_MAX) {
    let newest: Want | null = null;
    for (const w of st.wants.values()) if (!w.started && (!newest || w.at > newest.at)) newest = w;
    if (!newest) return;
    const lead = newest;
    const batch = [...st.wants.values()]
      .filter((w) => !w.started && w.camera === lead.camera && w.chunk.run === lead.chunk.run)
      .sort((a, b) => b.at - a.at)
      .slice(0, ASK_BATCH)
      .sort((a, b) => cmp(a.chunk, b.chunk.file.name, b.chunk.from));
    for (const w of batch) w.started = true;
    st.running++;
    void makeWanted(st, batch)
      .catch((e) => say(st, lead.camera, `on request: ${(e as Error).message}`))
      .finally(() => {
        st.running--;
        pump(st);
      });
  }
}

async function makeWanted(st: State, batch: Want[]) {
  let made = new Set<Chunk>();
  try {
    const chunks = batch.map((w) => w.chunk);
    made = new Set(await makeThumbs(batch[0].camera, batch[0].idx, chunks, osConstants.priority.PRIORITY_BELOW_NORMAL, ASK_TIMEOUT_MS));
  } catch (e) {
    say(st, batch[0].camera, `on request: ${(e as Error).message}`);
  }
  for (const w of batch) {
    const jpg = made.has(w.chunk) ? await readFile(thumbPath(w.camera, w.chunk.file.name, w.chunk.from)).catch(() => null) : null;
    if (st.wants.get(w.key) === w) st.wants.delete(w.key);
    w.settle(jpg);
  }
}

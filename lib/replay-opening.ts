/**
 * Where a replay page opens and which camera it follows first: pure functions shared by the page
 * (components/replay-console.tsx) and the server that renders it (app/(dashboard)/courts/[slug]/page.tsx), which asks
 * the browser for that camera's playlist and first segment while the page's scripts load (lib/replay-preload.ts).
 * Both sides must compute the same moment from the same state, so the page and its server import these and nothing
 * else decides it. Moved out of replay-console.tsx unchanged on 2026-12-13.
 */
import type { CameraConfig } from "./types";
import type { WallRange } from "./replay-player";

/** Opening the page plays from this many seconds before the newest moment
 *  (the live page's instant-replay buttons open it with ?back=<seconds>). */
export const OPEN_LEAD_SEC = 30;
/** `?ago=` and `?at=` reach at most this far back (the buffer keeps 4 h). */
export const MAX_BACK_MS = 6 * 3600_000;
/** "Live" on the replay page: this many seconds behind the newest moment. */
export const LIVE_LAG_SEC = 6;

/** A moment asked for that the recorder no longer keeps: older than the court's retention AND no camera has it (a
 *  development build keeps old test recordings). The page then opens live and says so, instead of quietly showing
 *  another moment as if it were that one. */
export function expiredMoment(
  asked: number,
  serverNow: number,
  keptMs: number,
  info: Record<string, { ranges: WallRange[] } | undefined>,
): boolean {
  if (asked >= serverNow - keptMs) return false;
  return !Object.values(info).some((ci) => ci?.ranges.some(([a, b]) => asked >= a - 1000 && asked <= b + 1000));
}

/** Where the page opens, from its address (court clock, ms):
 *  - `?at=<epoch ms>`: that moment (the court website's point page);
 *  - `?ago=<seconds, may be fractional>`: that long before `serverNow`, the server's clock when the page was
 *    rendered (the state rendered with it, `initialState.now`). The live page's "Replay" and its rewinds deeper
 *    than its own buffer open the frame its leading tile showed this way (that tile's distance behind live plus
 *    the rewind). The server's clock, never the tablet's: a tablet's clock can be seconds off, and the live tiles
 *    date their frames by their distance behind live. Without `serverNow` (no state with the page) `at` stays
 *    null and `ago` waits for the first state poll's clock;
 *  - `?back=<seconds>`: that long before the newest moment the cameras have (the instant-replay buttons);
 *  - `&paused=1` (with any of them): open paused on that frame.
 *  `now` is this browser's clock (only to keep `?at` within the buffer); `anyAge` lets `?at` name any moment (a
 *  development build's old test recordings). An `?at` further back than the buffer is returned as `tooOld` (the page
 *  opens live and says so); one between the court's retention and MAX_BACK_MS is judged by expiredMoment. */
export function openingFromQuery(
  search: string,
  serverNow: number | null,
  now: number,
  anyAge = false,
): { at: number | null; ago: number | null; back: number | null; paused: boolean; tooOld?: number } {
  const q = new URLSearchParams(search);
  const paused = q.get("paused") === "1";
  const num = (key: string) => {
    const s = q.get(key);
    return s === null || s.trim() === "" ? NaN : Number(s);
  };
  const at = num("at");
  if (at > (anyAge ? 1.6e12 : now - MAX_BACK_MS) && at < now + 60_000) return { at, ago: null, back: null, paused };
  if (at > 1.6e12 && at <= now - MAX_BACK_MS) return { at: null, ago: null, back: null, paused: false, tooOld: at };
  const ago = num("ago");
  if (ago >= 0 && ago * 1000 <= MAX_BACK_MS) {
    return { at: serverNow !== null ? serverNow - ago * 1000 : null, ago, back: null, paused };
  }
  const back = num("back");
  if (back >= 2 && back <= 3600) return { at: null, ago: null, back, paused };
  return { at: null, ago: null, back: null, paused };
}

/** Focus: "all", "group:<var|detector>", or one camera's path. */
export function shownIn(focus: string, cam: CameraConfig): boolean {
  if (focus === "all" || focus === cam.path) return true;
  if (focus.startsWith("pair:")) return focus.slice(5).split(",").includes(cam.path);
  return focus.startsWith("group:") && (cam.group ?? "var") === focus.slice(6);
}

/** Cameras worth a tile: the club's cameras always (they stream around the
 *  clock), a detector camera only when it recorded something in the buffer --
 *  the detector PC is at the court a few hours a week, and four empty tiles
 *  the rest of the time would bury the two that matter. */
export function isHere(cam: CameraConfig, info: Record<string, { segments: number }>): boolean {
  return (cam.group ?? "var") === "var" || (info[cam.path]?.segments ?? 0) > 0;
}

/** How far from court-clock moment `ms` a camera with these recorded spans (the state's, oldest first) opens when
 *  asked for it, placed the way CameraPlayer.start places it (timeAt with snap): on `ms` inside a span (0); in a gap
 *  or before its oldest moment, on the next span's start; past its newest moment, on that. Infinity with nothing
 *  recorded. */
function openingDistance(ranges: WallRange[], ms: number): number {
  for (const [a, b] of ranges) if (ms <= b) return Math.max(0, a - ms);
  const last = ranges[ranges.length - 1];
  return last ? ms - last[1] : Infinity;
}

/** The camera an opening at court-clock moment `wall` follows -- it downloads first, and the others keep to its
 *  clock -- among `shown` (config order): the first that recorded `wall`, else the one whose recordings come nearest
 *  it, so it opens as close to the moment as any camera can. The live page's Replay asks for the frame it showed,
 *  which the newest recordings trail by 2-5 s, so often no camera has it yet. The first camera with any recording
 *  led then: a club camera whose relay had stopped an hour earlier opened on its last frame, and every other camera
 *  followed it an hour back (review 2026-12-12). */
export function openingLeader(
  shown: string[],
  info: Record<string, { ranges: WallRange[]; segments: number } | undefined>,
  wall: number,
): string | null {
  let best: string | null = null;
  let bestDistance = Infinity;
  for (const path of shown) {
    const ci = info[path];
    if (!ci || ci.segments === 0) continue;
    const d = openingDistance(ci.ranges, wall);
    if (d === 0) return path;
    if (best === null || d < bestDistance) {
      best = path;
      bestDistance = d;
    }
  }
  return best;
}

/** The ONE moment a fresh page opens on (court clock), so every camera starts on the segment the others show:
 *  `leadSec` before the newest moment every streaming club camera on screen has (each camera used to open 30 s
 *  before its OWN newest moment, then the others were re-seeked onto the first one's: a second ~1 MB download,
 *  detector tiles at 10 s instead of 3.6 s, readers 2026-12-10). A detector camera counts only when no club
 *  camera streams; one that stopped long ago never pulls the moment back. With nothing streaming: before the
 *  newest moment any of them recorded. */
export function openingMoment(
  shown: CameraConfig[],
  info: Record<string, { until: number | null; ended: boolean } | undefined>,
  leadSec: number,
): number | null {
  const ends = (list: CameraConfig[]) =>
    list.map((c) => info[c.path]?.until).filter((u): u is number => typeof u === "number");
  const streaming = shown.filter((c) => info[c.path] && !info[c.path]!.ended);
  const club = ends(streaming.filter((c) => (c.group ?? "var") === "var"));
  const live = club.length ? club : ends(streaming);
  const all = ends(shown);
  const until = live.length ? Math.min(...live) : all.length ? Math.max(...all) : null;
  return until === null ? null : until - leadSec * 1000;
}

/**
 * Where a replay page opens and which camera it follows first: pure functions shared by the page
 * (components/replay-console.tsx) and the server that renders it (app/(dashboard)/courts/[slug]/page.tsx), which asks
 * the browser for that camera's playlist and first segment while the page's scripts load (lib/replay-preload.ts).
 * Both sides must compute the same moment from the same state, so the page and its server import these and nothing
 * else decides it. Moved out of replay-console.tsx unchanged on 2026-12-13. Beside them the page's rules about the
 * moment on screen (is it there, is it live, was there a hole) that can be tried without a browser.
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
/** The longest clip everybody may save (lib/clips.ts CLIP_MAX_S): a longer stretch is not offered as one. */
export const CLIP_MAX_MS = 60_000;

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

/** How far before the oldest recording, or after the newest, a moment asked for may lie and still be shown without a
 *  word: a point's moment can lie a little before the camera's first, the newest recording trails the live picture by a
 *  few seconds, and ten seconds back or on at either end lead no further. */
const NEAR_MS = 15_000;
/** The same at a hole between two recordings, and how long a hole must be for a word: a few seconds nobody misses. */
const FEW_MS = 5_000;

/** A moment asked for that no camera of the page recorded (`ranges`: all their spans): the recorder was off, or the
 *  cameras gave no picture. The page shows the next moment there is, and says so, or people take somebody else's play for
 *  their own (2026-12-24). With nothing recorded at all it is false: the page says that by itself. */
export function neverRecorded(asked: number, ranges: WallRange[]): boolean {
  const oldest = Math.min(...ranges.map(([a]) => a));
  const newest = Math.max(...ranges.map(([, b]) => b));
  return ranges.length > 0 && !ranges.some(([a, b]) => asked >= a - (a === oldest ? NEAR_MS : FEW_MS) && asked <= (b === newest ? b + NEAR_MS : b));
}

/** The moment on screen, `at`, is older than everything the camera still has (`ranges`): its video was deleted while the
 *  page stood there or played it. */
export function leftBehind(at: number, ranges: WallRange[]): boolean {
  return ranges.length > 0 && at < ranges[0][0] - 250;
}

/** How long (ms) nobody recorded between two moments, `a` and `b` in any order: what the picture leaps over when it plays
 *  or steps from one to the other. 0 when that is no more than a few seconds. */
export function holeBetween(a: number, b: number, ranges: WallRange[]): number {
  let at = Math.min(a, b);
  const to = Math.max(a, b);
  let hole = 0;
  for (const [from, until] of [...ranges].sort((x, y) => x[0] - y[0])) {
    if (from > at) hole += Math.min(from, to) - at;
    at = Math.max(at, Math.min(until, to));
    if (from >= to) break;
  }
  hole += Math.max(0, to - at);
  return hole >= FEW_MS ? hole : 0;
}

/** The camera the clock follows (`own`: its spans) has just played from `from` to `to`, over a hole of its own. The moment to
 *  go on from when another camera on screen (`all`: everybody's spans) recorded meanwhile: the picture had leapt over it on
 *  every camera. null when no more than a few seconds would be lost. */
export function leapt(from: number, to: number, own: WallRange[], all: WallRange[]): number | null {
  const end = own.filter(([a]) => a <= from).at(-1)?.[1];
  return end !== undefined && end < to && to - from - holeBetween(from, to, all) > FEW_MS ? end + 100 : null;
}

/** Whether the page says "Live", `behind` ms before the newest moment there is. That one grows in steps of seconds, so the
 *  distance goes up and down while the picture simply plays on, and one limit for both ways made the word come and go
 *  every second. `was`: what it said a moment ago; null right after a jump, which decides anew: "Live" goes six seconds
 *  back, the shortest replay ten. */
export function saysLive(was: boolean | null, behind: number): boolean {
  const s = behind / 1000;
  return s < (was === null ? LIVE_LAG_SEC + 3 : was ? LIVE_LAG_SEC + 8 : LIVE_LAG_SEC - 1);
}

/** And the distance (ms) it says when that is not "Live": the same steps made its number go up and down every second, so it
 *  stays what it was until it is wrong by more than a step and the seconds the picture may take to come after a jump.
 *  `was` null: after a move, after "Live", and while nothing plays on, it is `behind` itself. */
export function saysBehind(was: number | null, behind: number): number {
  return was !== null && Math.abs(behind - was) < 6500 ? was : behind;
}

/** The running game's score is the score of now. Is it still that of the moment on screen (`at`)? Not of one more than
 *  about a minute ago (the longest replay button goes a minute back from the newest picture, which trails the present,
 *  `now`, by some seconds). */
export function longAgo(at: number, now: number): boolean {
  return now - at > 75_000;
}

/** The moment (ms) a time of the day means within the recording [`from`, `to`], which can go over midnight: the day that
 *  puts it inside, else the one that brings it nearest. In the clock the page shows (lib/time.ts). */
export function atTimeOfDay(h: number, m: number, s: number, from: number, to: number): number {
  const day = new Date(from);
  const off = (t: number) => Math.max(from - t, t - to, 0);
  return [-1, 0, 1]
    .map((d) => new Date(day.getFullYear(), day.getMonth(), day.getDate() + d, h, m, s).getTime())
    .reduce((best, t) => (off(t) < off(best) ? t : best));
}

/** Since when the cameras on screen (`shown`: what the recorder says of each) give no picture: the newest moment they
 *  recorded, once none of them records any more. null while one still does (with all of them dark the page said "Live"
 *  over a picture from before, 2026-12-24), and with nothing recorded. */
export function noPictureSince(shown: ({ segments: number; ended: boolean; until: number | null } | undefined)[]): number | null {
  if (shown.some((c) => c && c.segments > 0 && !c.ended)) return null;
  const last = Math.max(...shown.map((c) => c?.until ?? -Infinity));
  return Number.isFinite(last) ? last : null;
}

/** Where the page opens, from its address (court clock, ms):
 *  - `?at=<epoch ms>`: that moment (the court website's point page); with `&to=<epoch ms>` the end of what is meant, a
 *    rally: a save offers that stretch first (at most a minute; the page plays on behind it as always);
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
): { at: number | null; to?: number; ago: number | null; back: number | null; paused: boolean; tooOld?: number } {
  const q = new URLSearchParams(search);
  const paused = q.get("paused") === "1";
  const num = (key: string) => {
    const s = q.get(key);
    return s === null || s.trim() === "" ? NaN : Number(s);
  };
  const at = num("at");
  if (at > (anyAge ? 1.6e12 : now - MAX_BACK_MS) && at < now + 60_000) {
    const to = num("to");
    return { at, ...(to - at >= 2000 && to - at <= CLIP_MAX_MS ? { to } : null), ago: null, back: null, paused };
  }
  if (at > 1.6e12 && at <= now - MAX_BACK_MS) return { at: null, ago: null, back: null, paused: false, tooOld: at };
  const ago = num("ago");
  if (ago >= 0 && ago * 1000 <= MAX_BACK_MS) {
    return { at: serverNow !== null ? serverNow - ago * 1000 : null, ago, back: null, paused };
  }
  const back = num("back");
  if (back >= 2 && back <= 3600) return { at: null, ago: null, back, paused };
  return { at: null, ago: null, back: null, paused };
}

/** What a save offers first: the rally whose replay this page was opened for (`?at=&to=`), or the last seconds a button of
 *  the game's page promised (`back`: how many). */
export type Stretch = { from: number; to: number; back?: number };
/** The replay plays on while a hand goes to Save: this long behind the end it is still that stretch he means. The next rally
 *  begins later than that. */
const REACH_MS = 8000;

/** Is the moment on screen, `at`, inside that stretch? After a jump elsewhere the seconds around the moment are what is
 *  meant. */
export function inStretch(stretch: Stretch | null, at: number): boolean {
  return stretch !== null && at >= stretch.from - 1000 && at <= stretch.to + REACH_MS;
}

/** Focus: "all", "group:<var|detector>", or one camera's path. */
export function shownIn(focus: string, cam: CameraConfig): boolean {
  if (focus === "all" || focus === cam.path) return true;
  if (focus.startsWith("pair:")) return focus.slice(5).split(",").includes(cam.path);
  return focus.startsWith("group:") && (cam.group ?? "var") === focus.slice(6);
}

/** Cameras worth a tile: every camera that recorded something in the buffer. While none has, the club's own cameras
 *  keep their places (they stream around the clock), and what is wrong is said there.
 *  One without a recording beside others that have one gets no place: in the founder's test game of 31 December 2026
 *  both security cameras were off, and "Nothing recorded in the last 4 hours" stood twice in the upper half of the
 *  court's screen, over the two line cameras that had the game. The list of cameras still names it. */
export function isHere(cam: CameraConfig, info: Record<string, { segments: number }>): boolean {
  if ((info[cam.path]?.segments ?? 0) > 0) return true;
  return (cam.group ?? "var") === "var" && !Object.values(info).some((c) => c.segments > 0);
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

/** Which camera the clock goes on with when the one it followed is gone: the first of `edges` (the newest moment of
 *  each shown camera that has a player; null = its playlist is not in yet) that reaches the moment on screen (`at`).
 *  With none, the first of them: its last picture is all there is. But not while a camera that stopped answering is
 *  `coming` back: then none (null), and the page goes on where it was once it is there. A camera whose recording had
 *  ended earlier (the last game's line cameras) took the clock over in those seconds, and every camera was back at that
 *  old moment, paused (2026-12-24). */
export function nextClock(edges: (number | null)[], at: number | null, coming: boolean): number | null {
  const i = edges.findIndex((e) => at === null || e === null || e > at - 4000);
  return i >= 0 ? i : coming || !edges.length ? null : 0;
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

/** What a review (Rock, Loop) plays: two seconds before its mark to one after it, as far as that was recorded in one piece (`spans`: of the
 *  cameras on screen; `keep`: how far it stays from the end, what plays between two looks at the clock). Past the end of a recording it
 *  played on into the next game, and the walk back then stood on that one's first picture for as long as the pause between the two had
 *  been: twenty minutes at half speed after a pause of ten. */
export const REVIEW_BEFORE_MS = 2000;
export const REVIEW_AFTER_MS = 1000;
export function reviewSpan(mark: number, spans: WallRange[], keep: number): WallRange {
  const holds = spans.filter(([a, b]) => mark >= a - 50 && mark <= b + 50);
  const from = Math.max(mark - REVIEW_BEFORE_MS, Math.min(...holds.map(([a]) => a), mark));
  const until = Math.max(...holds.map(([, b]) => b));
  return holds.length ? [from, Math.max(from, Math.min(mark + REVIEW_AFTER_MS, until - keep))] : [mark - REVIEW_BEFORE_MS, mark + REVIEW_AFTER_MS];
}

/** Where a page goes on whose picture ran out by itself (`stood`: the moment on screen), once cameras on it record (`recording`: those
 *  that do). `anew`: a new recording has begun since. As if the page were opened now, but not before the first picture of it that all of
 *  them have: the line cameras rest between two games, and a page opened right after START of the next one played the last seconds of the
 *  old game and stayed there (review of 31 December 2026). Else what comes next was only late: on from the picture on screen. A camera
 *  that records all day is no sign of a new game: null, the picture stays. */
export function goesOnAt(
  recording: CameraConfig[],
  info: Record<string, { ranges: WallRange[] } | undefined>,
  leadSec: number,
  stood: number,
): { at: number; anew: boolean } | null {
  if (recording.some((c) => info[c.path]?.ranges.some(([a, b]) => a <= stood + 1000 && b >= stood + 2000))) return { at: stood + 100, anew: false };
  const later = recording.map((c) => info[c.path]?.ranges.at(-1)).filter((r) => !!r && r[0] > stood) as WallRange[];
  if (!later.length) return null;
  const until = Math.min(...later.map(([, b]) => b));
  return { at: Math.min(Math.max(until - leadSec * 1000, ...later.map(([a]) => a)), until), anew: true };
}

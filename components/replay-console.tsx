"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState, useSyncExternalStore } from "react";
import {
  ArrowLeftRight,
  BookmarkPlus,
  ChartGantt,
  Box, Clock3, Crosshair, Eye, Grid3x2, Activity,
  Check,
  ChevronDown,
  LayoutGrid,
  ChevronLeft,
  ChevronRight,
  Flag,
  Info,
  Maximize2,
  Minimize2,
  Link2,
  Pause,
  Pencil,
  Play,
  Repeat,
  RotateCcw,
  Square,
  StepBack,
  StepForward,
  TriangleAlert,
  VideoOff,
  X,
  Loader2,
} from "lucide-react";
import type { CameraConfig, CourtConfig, CourtMarks, OverlayAvailability, SerializedClip } from "@/lib/types";
import {
  contactFor,
  LEAD_MS,
  nextPoint,
  pointAt,
  PointsStrip,
  prevPoint,
  sideLabel,
  verdictText,
  verdictAt,
  type CourtCall,
  type CourtPoint,
} from "./points-strip";
import { fmtClock } from "@/lib/time";
import { teamName } from "@/lib/team-name";
import { useLang, useT } from "@/lib/i18n/client";
import type { Key } from "@/lib/i18n/dictionary";
import { afterColon, camLabel, translateKnown, whyFailed, type TFn, type Vars } from "@/lib/i18n/translate";
import { copyText } from "@/lib/copy-text";
import { ReadAhead } from "@/lib/replay-ahead";
import { AHEAD, BEHIND, CameraPlayer, pickEngine, type Engine, type WallRange } from "@/lib/replay-player";
// where the page opens and which camera leads: shared with the server, which preloads that camera's first segment
import {
  CLIP_MAX_MS, expiredMoment, holeBetween, inStretch, isHere, leapt, leftBehind, LIVE_LAG_SEC, longAgo, neverRecorded, nextClock, noPictureSince, OPEN_LEAD_SEC, openingFromQuery, openingLeader,
  goesOnAt, openingMoment, REVIEW_AFTER_MS, REVIEW_BEFORE_MS, reviewSpan, saysBehind, saysLive, shownIn, type Stretch,
} from "@/lib/replay-opening";
export { openingFromQuery, openingLeader } from "@/lib/replay-opening";
import { ZoomPan } from "./zoom-pan";
import { Scrubber } from "./scrubber";
import { SaveSheet, type ClipLength } from "./save-sheet";
import { QrSheet, type ClipShare } from "./qr-sheet";
import { ClipMissing } from "./clip-missing";
import { useCourtSite, useSiteMode } from "./site-mode";
import { CameraButton, CameraName, CameraSheet, useCameraChoice } from "./camera-choice";
import { SlowLine } from "./slow-line";
import { ON_ITS_SIDE, useBackCloses, useMedia, useMomentInAddress } from "./page-hooks";
import { SIGNED_OUT } from "./session-watch";
import { CannotShow } from "./cannot-show";
import { cannotShow } from "@/lib/video-format";
import { StandStill } from "@/lib/stand-still";
import { gameHere, HIS, keptWith, type Kept } from "@/lib/kept";
import { endAfter, gameAt } from "@/lib/easy-keys";
import { glassNames, showsNothing, smallName, spotsOf } from "@/lib/glass";
import { useStayAwake } from "@/lib/stay-awake";
import { DrawnPanel } from "./drawn-panel";
import { OverlayCanvas } from "./overlay-canvas";
import { HiFpsLayer, type HiFpsStatus } from "./hifps-layer";

import { AnalysisPane, drawnOn, Flight, FlightWait, GoToTime, Ink, isMoment, MatchRail, momentOf, useCallReview, useGrowing, type Target } from "./review-desk";
import "./review-desk.css";
import "./upright-replay.css";
import { useScoreSheet } from "./court-score";
import { agoWords, EasyDeck, usePhone, useRallies } from "./easy-deck";
import { plainScore, pointScore, rallyAgain, rallyName, type Rally } from "@/lib/touched-points";
import { CourtSwitch } from "./court-switch";
import { layOnItsSide, TurnHint } from "./turn-hint";
import { KeepSheet } from "./keep-sheet";

const SPEEDS = [1, 0.5, 0.25, 0.1, 2] as const;
/** How far before its end a picture is opened again that stood at the end of a recording, once another one follows it (refreshInfo). */
const BEFORE_END_MS = 100;
/** The picture stands still this long before the court computer is told that somebody has stopped there. */
const SOON_AFTER_MS = 350;
/** A playing picture is looked at this often: the seconds it comes to are asked for before it is there. */
const FOLLOW_MS = 250;
/** Nobody has touched the page for so long: it plays by itself, and nothing is made for it any more (Drawings and the 3D go on). */
const TOUCHED_MS = 120_000;
/** So often it is looked whether there is something to fetch before it is asked for. */
const AHEAD_LOOK_MS = 250;
const STATE_EVERY_MS = 5000;
/** A new copy of the page, for a camera it does not know yet, at most this often. */
const ASK_PAGE_MS = 10_000;
/** So long after START nobody is told that the cameras are silent: their first pictures are on their way. */
const JUST_BEGAN_MS = 60_000;
const TICK_MS = 100;
/** A tile shows its spinner only after waiting this long (no flicker on
 *  seeks inside downloaded video). */
const SPINNER_AFTER_MS = 300;
/** A follower that fell behind jumps ahead of the leader by about the time
 *  its download takes, and at most this often (no seek-chase on a slow line). */
const CATCH_UP_EVERY_MS = 1500;
/** That lead: the camera's own segment download time of late, within these bounds (the fixed 0.8 s was tuned for
 *  two cameras; with six on 20 Mbit/s a segment takes 2-2.4 s, so the follower landed behind again and re-seeked
 *  every 1.5 s, readers 2026-12-10), 0.8 s before its first segment is timed. */
const CATCH_UP_LEAD_SEC = { min: 0.3, max: 3, unknown: 0.8 } as const;
/** A jump (and the opening): the cameras waiting for the leading one's segment start anyway after this long, so a
 *  leading camera that never delivers cannot hold the others. */
const HOLD_MAX_MS = 4000;
/** A playing replay waits on a jump's picture until every shown camera shows it -- they then start together
 *  instead of the others chasing the leading one -- but at most this long after the leading camera shows it. */
const GATE_MS = 1500;
/** The jump's "first pictures first" phase (lookahead AHEAD.first) ends after this long whatever happens. */
const JUMP_MAX_MS = 8000;
/** Frame steps, ±1 s, dragging inside downloaded video and Rock's walk back with three or more cameras shown:
 *  the leading camera moves at once; the others that have the moment downloaded move with it on the first press
 *  and then at most every FOLLOW_EVERY_MS while presses repeat, and all of them land on the exact frame this long
 *  after the input settles (Rock: the others at most this often). Every seek decodes from the previous keyframe --
 *  ~210 Mpx for six cameras, 0.3-0.5 s on an iPad, readers 2026-12-10 -- so a held-down arrow must not seek six
 *  cameras 30 times a second; one or two cameras step together as before (16 ms measured). */
const SETTLE_MS = 250;
const LAZY_FROM_CAMERAS = 3;
/** See SETTLE_MS. Until 2026-12-12 the others waited SETTLE_MS after every press, even a single one, though the
 *  frame was downloaded on them: a frame step took 0.36-0.55 s to reach every camera (measured that night). */
const FOLLOW_EVERY_MS = 100;
/** Paused, a camera the clock does not follow loads only the segment holding its frame (AHEAD.pausedFollower);
 *  once frame steps bring it this close to that segment's end it fetches the next one, so stepping on across the
 *  keyframe does not wait for a download (2026-12-12 plan, #4). */
const STEP_PREFETCH_SEC = 0.3;
/** A paused opening at a moment not recorded yet moves there once it is, for this long after the page opened
 *  (`openExact`). */
const OPEN_EXACT_MS = 15_000;
/** With no camera on screen recording any more (noPictureSince), the page says since when while it stands this near to
 *  the newest picture there is: as far back as "last 60 s" goes. */
const AT_THE_END_MS = 70_000;
/** `seekWall` keeps every move at least this far before the newest moment the cameras on screen recorded. The paused
 *  opening's catch-up (`openExact`) therefore waits until a camera on screen has recorded this far past its moment:
 *  sooner, that limit held the move a few frames short and the catch-up was over (review 2026-12-12). And this far after
 *  the oldest: the browser rounds the time it is sent to, and a hair before the playlist's first segment hls.js fetches
 *  the newest one instead, so the picture never came. */
const EDGE_KEEP_MS = 300;
/** The recorder deletes a video a little before or after its hours are over: up to here "older than 4 h" is said. */
const DELETED_EARLY_MS = 120_000;
/** "44 s without a picture" stands over the pictures this long. */
const HOLE_SHOWN_MS = 6000;
/** The note about a saved clip goes by itself after this. */
const SAVED_SHOWN_MS = 8000;
/** "Last rally again" where nobody says when a point was given: this much before the newest picture. */
const AGAIN_MS = 15_000;
/** What a clip saved with one touch keeps: a rally and a little after it, else the seconds round the picture. */
const RALLY_AFTER_MS = 3000;
const ROUND: ClipLength = { before: 12_000, after: 6000 };
/** The whole deck instead of the six keys, as somebody left it on his own phone. */
const DECK_KEY = "var.deck";
const noSubscribe = () => () => {};
/** A frame step from a camera whose picture is behind the clock (`step`) finds that camera's frame at the clock's
 *  moment on the grid through the frame it shows (frames 1/fps apart: the copies' times are whole milliseconds of
 *  a fixed rate, the club cameras' 40 ms) when that frame is this close; farther, a restart of the stream can lie
 *  between the two, and the moment plus whole frames is used as it is (it lands in the same frame). */
const STEP_GRID_SEC = 3;
/** The server's state rendered with the page is used to open on only when younger than this (the browser's back
 *  button can restore an old render). */
const INITIAL_FRESH_MS = 10_000;
/** The live edge growing alone (a new segment of some camera) redraws the console at most this often. */
const EDGE_REDRAW_MS = 1000;
/** Which cameras have the court PC's drawings (lib/overlay.ts): asked this often. */
const OVERLAY_EVERY_MS = 10_000;

/** The 120 fps view of a maximized detector camera: on unless the viewer turned it off (components/hifps-layer.tsx). */
const HIFPS_PREF_KEY = "var.hifps";
/** The timeline switch (filmstrip, bar, range chips) as the viewer left it on this device. */
const TIMELINE_KEY = "var.timeline";
/** A tablet on its side with little height: the timeline starts off there. Up to 850 px, so an iPad Pro 11 (834)
 *  too: with the timeline, the point strip and an incident its second deck row fell off the screen. */
const SHORT_TOUCH = "(pointer: coarse) and (min-width: 640px) and (min-height: 600px) and (max-height: 850px) and (orientation: landscape)";
/** Incidents marked on this court, kept in this browser so a reload (or the page reopened from the live
 *  page) does not lose a judge's marks; the ones older than the buffer drop out by themselves. */
const MARKS_KEY = (court: string) => `var.marks.${court}`;

type CamInfo = {
  epoch: string;
  ranges: WallRange[];
  from: number | null;
  until: number | null;
  segments: number;
  /** The camera stopped streaming; its playlist is closed. */
  ended: boolean;
  /** Clock correction for this camera (lib/offsets.ts); spans above include it. */
  offsetMs?: number;
  /** Its real frame rate, measured from its recordings (lib/recordings.ts); null = not known yet. */
  fps?: number | null;
};

/** A tile's keyframe preview: the thumbnail URL, `id` = the preview's run (a new run is a new <img>: one URL after
 *  another within a run swaps on the same image, which keeps the old picture until the new one is in), `ahead` =
 *  how far (s, tenths) the keyframe is before the moment it stands for. */
type TilePreview = { url: string; id: number; ahead: number };

/** What `showStinger` takes: the stinger's title as a dictionary key, its second line (a clock, a team and score)
 *  as it is or as a key with its placeholders, and the title's own placeholders. */
type Stinger = (title: Key, sub?: string | { key: Key; vars?: Vars }, titleVars?: Vars) => void;

/** `msg` is a dictionary key (`rc.tile.*`): the tile says it in the visitor's language when it is drawn. */
type Tile = { kind: "none" | "loading" | "ok" | "gap" | "error"; msg?: Key; /** its last picture (court clock) */ last?: number; waiting?: boolean; preview?: TilePreview };

/** Per camera, the moment a tile's preview stands for (court clock) and why: "jump" -- a jump, the opening, a
 *  camera shown again --, kept until that camera shows its own picture; "drag" -- the moment under a finger
 *  dragging the bar --, kept while the drag lasts. `id`: TilePreview.id. */
type Preview = { wall: number; kind: "jump" | "drag"; id: number };

type Ui = {
  wall: number | null;
  playing: boolean;
  /** Somebody stopped it (or opened it so): not the moment a playing picture waits for a jump, nor while a finger drags it. */
  stands: boolean;
  /** It plays, and stands still for its next drawings or the 3D of this moment (drawHold). */
  waits: boolean;
  from: number | null;
  until: number | null;
  ranges: WallRange[];
  buffered: WallRange[];
  tiles: Record<string, Tile>;
  /** As near to the newest moment as "Live" is (saysLive), playing or not; and how far behind it, as it is said (ms, saysBehind). */
  live: boolean;
  behind: number | null;
  /** No camera on screen sends any more: so much later than the newest moment is it now (ms, in steps of ten seconds). Else 0. */
  late: number;
  /** More than about a minute ago (longAgo): the score of now is not the score of this moment. */
  old: boolean;
};

const EMPTY_UI: Ui = { wall: null, playing: false, stands: false, waits: false, from: null, until: null, ranges: [], buffered: [], tiles: {}, live: false, behind: null, late: 0, old: false };

/** A running VAR review of one incident. "loop" plays the window again and
 *  again; "rock" plays it forward, then walks it backwards frame by frame
 *  (browsers cannot play video in reverse), then forward again. */
type Review = { mark: number; mode: "loop" | "rock"; phase: "fwd" | "back"; target: number };

/** Whether the cameras the clock does not follow move now when the picture moves to a moment they have
 *  downloaded (`seekWall`): on a jump, and with one or two cameras shown, always; on a small move with three or
 *  more shown ("settle": a frame step, ±1 s, a drag inside downloaded video) on the first press and then at most
 *  every FOLLOW_EVERY_MS while the presses repeat; on Rock's walk back ("throttle") never (the tick moves them
 *  every SETTLE_MS). `lastFollow`: when they last moved this way (performance.now()). */
export function followsNow(lazy: "settle" | "throttle" | undefined, shown: number, now: number, lastFollow: number): boolean {
  if (lazy === undefined || shown < LAZY_FROM_CAMERAS) return true;
  return lazy === "settle" && now - lastFollow >= FOLLOW_EVERY_MS;
}

/** "−0:42" behind the newest moment. */
function fmtBehind(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, "0");
  return h ? `−${h}:${String(m).padStart(2, "0")}:${ss}` : `−${m}:${ss}`;
}

/** "44 s", "2 min 11 s", "1 h 20 min". */
function lengthOf(ms: number, T: TFn): string {
  const s = Math.round(ms / 1000);
  const m = Math.floor(s / 60);
  const [a, b] = m >= 60 ? [[Math.floor(m / 60), T("c.hourUnit")], [m % 60, T("rc.minUnit")]] : [[m, T("rc.minUnit")], [s % 60, T("u.s")]];
  return [a, b].filter(([n]) => n).map(([n, unit]) => `${n} ${unit}`).join(" ");
}

/** Everything these cameras recorded. */
function spansOf(cams: CameraConfig[], info: Record<string, CamInfo> | undefined): WallRange[] {
  return cams.flatMap((c) => info?.[c.path]?.ranges ?? []);
}

/** The cameras the page opens on: the one the link names (?camera=, when it recorded anything), else all of them. */
function openedOn(cams: CameraConfig[], info: Record<string, CamInfo> | undefined): CameraConfig[] {
  const camera = new URLSearchParams(window.location.search).get("camera");
  const one = cams.filter((c) => c.path === camera && (info?.[c.path]?.segments ?? 0) > 0);
  return one.length ? one : cams;
}

function centis(ms: number): string {
  return String(Math.floor((ms % 1000) / 10)).padStart(2, "0");
}

/** Grid for n tiles: side by side in landscape, stacked in portrait, and a
 *  2 x 2 / 3 x 2 grid once there are more than two. Past six (a court with
 *  security cameras along its sides and its line cameras): up to 4 x 3 (two
 *  columns for ten on a very upright screen, as the court's own is), and rows
 *  for whatever else there is. */
function gridFor(n: number): string {
  if (n <= 1) return "grid-cols-1 grid-rows-1";
  // (two on a low phone: beside each other they are larger than one above the other)
  if (n === 2) return "portrait:grid-rows-2 portrait:grid-cols-1 landscape:grid-cols-2 landscape:grid-rows-1 [@media(max-width:650px)_and_(max-height:600px)]:grid-cols-2! [@media(max-width:650px)_and_(max-height:600px)]:grid-rows-1!";
  if (n <= 4) return "grid-cols-2 grid-rows-2";
  if (n <= 6) return "portrait:grid-cols-2 portrait:grid-rows-3 landscape:grid-cols-3 landscape:grid-rows-2";
  if (n <= 8) return "portrait:grid-cols-2 portrait:grid-rows-4 landscape:grid-cols-4 landscape:grid-rows-2";
  const slim = n <= 10 ? " [@media(max-aspect-ratio:3/5)]:grid-cols-2! [@media(max-aspect-ratio:3/5)]:grid-rows-5!" : "";
  if (n === 9) return `grid-cols-3 grid-rows-3${slim}`;
  if (n <= 12) return `portrait:grid-cols-3 portrait:grid-rows-4 landscape:grid-cols-4 landscape:grid-rows-3${slim}`;
  return "portrait:grid-cols-3 landscape:grid-cols-4 auto-rows-fr";
}

function mergeRanges(lists: WallRange[][]): WallRange[] {
  const all = lists.flat().sort((a, b) => a[0] - b[0]);
  const out: WallRange[] = [];
  for (const [a, b] of all) {
    const last = out[out.length - 1];
    if (last && a <= last[1] + 1000) last[1] = Math.max(last[1], b);
    else out.push([a, b]);
  }
  return out;
}

function sameRanges(a: WallRange[], b: WallRange[]): boolean {
  return a === b || (a.length === b.length && a.every((r, i) => r[0] === b[i][0] && r[1] === b[i][1]));
}

function samePreview(a: TilePreview | undefined, b: TilePreview | undefined): boolean {
  return a === b || (!!a && !!b && a.url === b.url && a.id === b.id && a.ahead === b.ahead);
}

function sameTiles(a: Record<string, Tile>, b: Record<string, Tile>): boolean {
  const ka = Object.keys(a);
  if (ka.length !== Object.keys(b).length) return false;
  return ka.every(
    (k) =>
      b[k] &&
      a[k].kind === b[k].kind &&
      a[k].msg === b[k].msg &&
      a[k].last === b[k].last &&
      !!a[k].waiting === !!b[k].waiting &&
      samePreview(a[k].preview, b[k].preview),
  );
}

/** The clock on screen shows hundredths: a move under 10 ms is no change. */
function sameWall(a: number | null, b: number | null): boolean {
  return a === b || (a !== null && b !== null && Math.floor(a / 10) === Math.floor(b / 10));
}

/** Where follower `p` shows the court-clock moment `wall` (video time). At the newest moment its last segment can
 *  end up to a segment earlier than the leader's: it waits at its edge then, not "no recording". Null when it
 *  recorded nothing at that moment (or its playlist is not in yet). */
function followerTime(p: CameraPlayer, wall: number): number | null {
  const edge = p.liveEdge();
  return p.timeAt(wall) ?? (edge !== null && wall > edge && wall - edge < 4000 ? p.timeAt(edge - 50) : null);
}

function catchUpLead(p: CameraPlayer): number {
  return Math.min(CATCH_UP_LEAD_SEC.max, Math.max(CATCH_UP_LEAD_SEC.min, p.loadSec() ?? CATCH_UP_LEAD_SEC.unknown));
}

/** How far ahead (s of video) follower `p` is sent to meet the playing camera the clock follows, so that it is there
 *  when its own picture is: a decode when it has video time `t` downloaded, else its own download time of late. */
function meetLead(p: CameraPlayer, t: number): number {
  return p.isBuffered(t) ? 0.05 : catchUpLead(p);
}

/** Where a camera waiting for the camera the clock follows (`held`) is let go once that one shows its picture at
 *  court-clock moment `mw`: there while the picture stands still; while it plays (`running`, at `rate`), where it
 *  will be by the time this camera's picture is there (meetLead). That is a camera shown again (leaving full screen,
 *  All after one camera): sent to where the other is now, it would be behind again at once and seek a second time.
 *  Sent its whole download time ahead although it still had the moment downloaded (a quick round trip), it either
 *  skipped past what it had and fetched a segment, its old picture showing meanwhile, or landed up to a second ahead
 *  and was seeked back (review 2026-12-12). */
export function releaseAt(p: CameraPlayer, mw: number, running: boolean, rate: number): number {
  const here = running ? followerTime(p, mw) : null;
  return here === null ? mw : mw + meetLead(p, here) * rate * 1000;
}

/** Whether the paused opening's catch-up (`openExact`) can move to court-clock moment `target` now: a camera on
 *  screen has recorded EDGE_KEEP_MS past it (`edges`: their newest moments), so seekWall's limit cannot hold the move
 *  short of it. Any camera on screen counts, not only the one the clock follows: that one may have stopped
 *  streaming, and its playlist never grows. */
export function exactReachable(edges: (number | null)[], target: number): boolean {
  let newest = -Infinity;
  for (const e of edges) if (e !== null && e > newest) newest = e;
  return newest - EDGE_KEEP_MS >= target;
}

/** The line under the top strip that says what the moment on screen is when it is not the one asked for, or not live
 *  (`bad`: something is wrong with the cameras). `then`: a second sentence, whose place is kept while it is not known
 *  yet. The clocks in them stand in the console's numbers, like the clock above. */
function MomentNote({ text, then, known = true, bad = false, onClose }: { text: string; then?: string; known?: boolean; bad?: boolean; onClose?: () => void }) {
  const T = useT();
  const words = (s: string) => s.split(/(\d\d:\d\d:\d\d)/).map((w, i) => (i % 2 ? <b key={i}>{w}</b> : w));
  return (
    <div className={`rd-note${bad ? " is-bad" : ""}`} role={bad ? "status" : "note"}>
      {bad ? <VideoOff aria-hidden /> : <Info aria-hidden />}
      <p>
        {words(text)} {then && <span className={known ? undefined : "invisible"}>{words(then)}</span>}
      </p>
      {onClose && (
        <button className="shrink-0 grid place-items-center h-11 w-11" aria-label={T("rc.closeNote")} onClick={onClose}>
          <X className="icon" aria-hidden />
        </button>
      )}
    </div>
  );
}

/** The courtside VAR screen. Each camera plays its whole replay buffer as
 *  one HLS timeline (lib/replay-player.ts over lib/recordings.ts), so the
 *  bar covers the full recording like a YouTube video: drag anywhere, play
 *  from anywhere, roll back as far as the buffer goes. Cameras follow the
 *  first visible camera's clock.
 *
 *  Layout: fills the viewport. Cameras stack in portrait and sit side by
 *  side in landscape; a phone can focus one camera (the other stops
 *  downloading). Every control lives in the bottom bar within thumb reach.
 *
 *  `initialState`: the body of /api/replay/state rendered with the page (app/(dashboard)/courts/[slug]/page.tsx),
 *  so the players start at hydration instead of after a first poll; null when the server could not make it. */
/** The width of the black bar beside the picture of camera `path` (its video is object-contain in its tile), while
 *  `path` is given: the verdict of the call on screen goes there, never over the picture (UX C044). 0 = no bar. */
function useSideBar(
  path: string | undefined,
  tiles: React.RefObject<Record<string, HTMLDivElement | null>>,
  videos: React.RefObject<Record<string, HTMLVideoElement | null>>,
): number {
  const [bar, setBar] = useState<{ path: string; w: number } | null>(null);
  useEffect(() => {
    const tile = path ? tiles.current[path] : null;
    const video = path ? videos.current[path] : null;
    if (!path || !tile || !video) return;
    const measure = () => {
      const r = tile.getBoundingClientRect();
      const ar = video.videoWidth && video.videoHeight ? video.videoWidth / video.videoHeight : 16 / 9;
      setBar({ path, w: Math.floor((r.width - Math.min(r.width, r.height * ar)) / 2) });
    };
    // (the observer reports once on observe, then on every resize)
    const ro = new ResizeObserver(measure);
    ro.observe(tile);
    video.addEventListener("resize", measure);
    return () => {
      ro.disconnect();
      video.removeEventListener("resize", measure);
    };
  }, [path, tiles, videos]);
  return path && bar?.path === path ? bar.w : 0;
}
/** The verdict card needs this much black bar beside the picture to sit in it. */
const SIDE_CARD_MIN_PX = 132;

export function ReplayConsole({
  court,
  initialState = null,
  marksExpected = false,
  choice,
}: {
  court: CourtConfig;
  initialState?: { now?: number; cameras: Record<string, unknown> } | null;
  /** The court PC sent calls or points inside the buffer: the point strip's place is kept while they load. */
  marksExpected?: boolean;
  /** Only for a visitor outside the club (lib/chosen-cameras.ts): every camera he may choose from. `court` then has
   *  the one or two he chose, and nothing here plays any other. */
  choice?: CameraConfig[];
}) {
  // the visitor's language (lib/i18n): `T("key", { vars })`; `lang` for the server's own messages
  const T = useT();
  const lang = useLang();
  // the court's own touch screen (no way to other pages, a QR code after a save), who may align, what links start with
  const { club, screen, shareBase, wifiOnly, align: mayAlign } = useSiteMode();
  const courtSite = useCourtSite();
  // opened from the live page (its Replay, its rewinds: ?ago= / ?back=): back goes there, else to the courts
  const query = useSearchParams();
  const fromLive = query.has("ago") || query.has("back");
  // (a player on a court's own computer has no live page, proxy.ts: the game's page sent him, and has him back; that is
  //  the court website's, a plain link as in the menu)
  const { staff, home, courts } = useSiteMode();
  const toGame = fromLive && club && !screen && !staff;
  const WayBack = toGame ? "a" : Link;
  // (a new copy of the page brings a new list each time: another one only when it says something else, or every player below looks at it again)
  const [cams, setCams] = useState(court.cameras);
  if (cams !== court.cameras && JSON.stringify(cams) !== JSON.stringify(court.cameras)) setCams(court.cameras);
  /** No line cameras, no calls: then none of the buttons that need them (they led nowhere, or said the court computer
   *  was unavailable). */
  const hasCalls = court.calls !== false;
  const [engine, setEngine] = useState<Engine | null | undefined>(undefined);
  const initialCams = (initialState?.cameras ?? {}) as Record<string, CamInfo>;
  const [info, setInfo] = useState<Record<string, CamInfo>>(initialCams);
  // the 120 fps view of the maximized detector camera (components/hifps-layer.tsx): its state, and the viewer's switch
  const [hifps, setHifps] = useState<{ path: string; status: HiFpsStatus } | null>(null);
  const [hifpsOn, setHifpsOn] = useState(true);
  // (the same for the clock's tick, which must not be rebuilt each time it changes)
  const hifpsRef = useRef<{ path: string; status: HiFpsStatus } | null>(null);
  useEffect(() => {
    hifpsRef.current = hifps;
  }, [hifps]);
  // the rate the camera really records at (a detector camera sent at 120 fps steps 1/120 s), else its setting;
  // while the 120 fps view shows, that camera steps one of ITS frames. Two copies: `fpsOf` reads the latest
  // through refs for the tick and the actions, and keeps one identity (it changed with every 5 s state poll, which
  // tore the tick's interval down and built it again); `shownFps` reads state, for what the tiles say.
  const infoRef = useRef<Record<string, CamInfo>>(initialCams);
  const fpsOf = useCallback(
    (path: string) => {
      const h = hifpsRef.current;
      return (
        (h?.path === path && h.status.mode === "showing" ? h.status.fps : 0) ||
        infoRef.current[path]?.fps ||
        cams.find((c) => c.path === path)?.fps ||
        25
      );
    },
    [cams],
  );
  const shownFps = (path: string) =>
    (hifps?.path === path && hifps.status.mode === "showing" ? hifps.status.fps : 0) ||
    info[path]?.fps ||
    cams.find((c) => c.path === path)?.fps ||
    25;
  // one picture full screen: the browser's own full screen where it has it (desktops, iPads), else the
  // picture over the whole page (iPhones)
  const tileRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const [fullCam, setFullCam] = useState<string | null>(null);
  // full screen covers the WHOLE console (one camera + every control), not the tile alone (2026-12-07: the
  // owner and the judges need -10 / +10, 10s / 30s / 60s, the slow speeds, Mark and the bar on a maximized camera)
  const consoleRef = useRef<HTMLDivElement | null>(null);
  // maximizing focuses that camera (the others stop downloading); leaving puts the earlier view back
  const focusBeforeFull = useRef<string | null>(null);
  const leaveFullRef = useRef<() => void>(() => {});
  /** The "why is nothing drawn" line under the top strip, closed by the viewer (until a switch changes). */
  const [noteClosed, setNoteClosed] = useState<string | null>(null);
  const [infoError, setInfoError] = useState<string | null>(null);
  const [gen, setGen] = useState(0);
  // (opened standing: the players' keys are the ones for that from the first look on, components/easy-deck.tsx)
  const [firstUi] = useState<Ui>(() => ({ ...EMPTY_UI, stands: query.get("paused") === "1" }));
  const [ui, setUi] = useState<Ui>(firstUi);
  const [rate, setRateState] = useState(1);
  const [focus, setFocusState] = useState<string>("all");
  // the drawn replay of the detector cameras (components/drawn-panel.tsx) in place of the pictures
  const [drawnOpen, setDrawnOpen] = useState(false);
  // the court PC's drawings and analytics over the pictures (components/overlay-canvas.tsx): which
  // cameras have some, and the viewer's two switches (off until they turn them on; remembered here)
  const [overlayAvail, setOverlayAvail] = useState<Record<string, OverlayAvailability>>({});
  const [overlays, setOverlays] = useState<{ drawings: boolean; analytics: boolean }>({ drawings: false, analytics: false });
  /** The court PC's line calls and points, per game (lib/marks.ts), on each mark's camera clock. */
  const [markGames, setMarkGames] = useState<CourtMarks[]>([]);
  /** A line camera goes by the glass it stands at (lib/glass.ts). The page's own list may not know it yet: the game's calls say it, and they
   *  begin some seconds after the camera. */
  const glass = useMemo(() => glassNames(markGames), [markGames]);
  const called = <C extends { path: string; label: string }>(c: C): C => (glass.has(c.path) ? { ...c, label: glass.get(c.path) as string } : c);
  const nameOf = (c: { path: string; label: string }) => camLabel(lang, called(c).label);
  /** The rate beside a camera's name; on a line camera in full screen its own button says it (HiFpsPill). */
  const rateOf = (c: CameraConfig, full: boolean) => (shownFps(c.path) > 30 && !(full && c.group === "detector") ? ` · ${shownFps(c.path)} fps` : "");
  const [courtMarksIn, setCourtMarksIn] = useState(false);
  const tracker = useCallReview(!!screen);
  /** which cameras have a whole game's drawings (drawnAlready), asked once a minute at most */
  const drawnList = useRef<{ has: Record<string, OverlayAvailability> | null; until: number } | null>(null);
  const [listed, setListed] = useState(0);
  /** when somebody last touched the page (performance.now) */
  const lastTouch = useRef(0);
  const [modelOpen,setModelOpen] = useState(false);
  const [detail,setDetail] = useState(false);
  const [writing,setWriting] = useState(false);
  const [stats,setStats] = useState(false);
  const [callList,setCallList] = useState(false);
  /** The two security cameras side by side, once chosen (a court with more than two). */
  const [comparePick,setComparePick] = useState<string[]>([]);
  const [scrubVisible, setScrubVisible] = useState(true);
  /** Where the marks and the switches are kept; on the court's touch screen that is known once the court computer has
   *  said which game is on (null until then). */
  const [kept, setKept] = useState<Kept | null>(screen ? null : HIS);
  useEffect(() => {
    if (!screen) return;
    let live = true;
    void gameHere(court.slug, window.location.search).then((game) => live && setKept(keptWith(game)));
    return () => {
      live = false;
    };
  }, [screen, court.slug]);
  const sideways = useMedia(ON_ITS_SIDE);
  /** Only here can the strip with the small pictures be put away, and only here has it a key for that: elsewhere one touch on "Timeline" took away what
   *  one goes back with, and nobody knew what had happened (2 January 2027, the founder: "we had before, now I can't see it"). The bar over the whole
   *  recording is always there. */
  const low = useMedia(SHORT_TOUCH);
  /** Outside the club: which cameras are chosen (other ones came: both of them show), and whether the pictures wait
   *  for the club's internet line. */
  const outside = !!choice;
  const choosing = !!choice && choice.length > 1; // (a court with one camera: nothing to choose)
  const pick = useCameraChoice(court.slug, cams.map((c) => c.path), outside ? () => setFocusState("all") : undefined);
  useStayAwake();
  const [slow, setSlow] = useState(false);
  const still = useRef(new StandStill());
  const [save, setSave] = useState<{
    status: "idle" | "saving" | "done" | "error";
    msg?: string;
    clip?: SerializedClip;
    /** On the court's own touch screen: the link as a QR code (components/qr-sheet.tsx). */
    share?: ClipShare;
  }>({ status: "idle" });
  /** "Save the moment" sheet: the moment it was opened on (wall ms), and the stretch it offers first. */
  const [sheet, setSheet] = useState<{ center: number; incident: boolean; stretch: Stretch | null } | null>(null);
  /** What the link that opened this page is about: a rally (`?at=&to=`), or the last seconds (`?back=`, `openBack`: how
   *  many; from the first picture shown to the newest one there was then). */
  const stretch = useRef<Stretch | null>(null);
  const openBack = useRef<number | null>(null);
  /** The players' six keys (components/easy-deck.tsx) in place of the whole deck: on a court's own screen and on phones. On a phone "More" leads to the
   *  whole deck, and the phone remembers that. A court's own screen has one replay page and no other behind it (2 January 2027, the founder: "why is
   *  there like 3 different replay pages"): no "More", and nothing leads to the live page. */
  const phone = usePhone();
  const easyHere = !!screen || phone;
  const awake = useSyncExternalStore(noSubscribe, () => true, () => false);
  const wantsAll = useSyncExternalStore(noSubscribe, () => HIS.get(DECK_KEY) === "all", () => false);
  const [tools, setTools] = useState<boolean | null>(null);
  const easy = !!screen || (phone && !(tools ?? wantsAll));
  /** What this replay was opened on, for "again": `exact` = on that moment, not simply on "now". */
  const [opened, setOpened] = useState<{ from: number; to: number; exact: boolean } | null>(null);
  const openedExact = useRef(false);
  /** The earlier point somebody chose there. */
  const [rally, setRally] = useState<Rally | null>(null);
  /** "Closer" is on and nobody has touched the picture yet; and the view before it. */
  const [aiming, setAiming] = useState(false);
  /** The 3D stands beside ONE camera: the one that the page itself has put there, and what was on the page before it (null: the camera stays when the 3D goes). */
  const before3d = useRef<{ shows: string; was: string | null } | null>(null);
  /** What this sheet asked the server, for which choice. */
  const asked = useRef<{ choice: string; body: string } | null>(null);
  const [copied, setCopied] = useState(false);
  /** Incidents marked on the timeline this session (wall ms, sorted), and
   *  the one selected; a review runs on the selected one. */
  const [marks, setMarks] = useState<number[]>([]);
  const [activeMark, setActiveMark] = useState<number | null>(null);
  const review = useRef<Review | null>(null);
  const [reviewUi, setReviewUi] = useState<{ mode: Review["mode"]; mark: number } | null>(null);
  const reviewMode = reviewUi?.mode ?? null;
  /** Broadcast-style banner over the pictures ("Replay", "VAR review"). */
  const [stinger, setStinger] = useState<{ key: number; title: Key; titleVars?: Vars; sub?: string | { key: Key; vars?: Vars } } | null>(null);
  const stingerTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [flashKey, setFlashKey] = useState(0);
  const openLead = useRef(OPEN_LEAD_SEC);
  /** 0.25× set by going to a contact: live, an instant replay or a point puts 1× back (UX C140). */
  const autoSlow = useRef(false);
  /** `?ago=` waiting for a server clock (no state came with the page): the first state poll's clock resolves it. */
  const pendingAgo = useRef<number | null>(null);
  /** `?at=` with no state with the page: whether it is still kept is judged on the first state poll. */
  const pendingAt = useRef<number | null>(null);
  /** A moment asked for, or left on screen, that is not there: the page shows another one (or, opened on it, live) and a
   *  line says so, until the next jump or until it is closed. `why`: "old" = older than the court keeps (4 h), "gone" =
   *  deleted before that because the disk needed the room, "none" = no camera recorded it (neverRecorded). */
  const [missed, setMissed] = useState<{ at: number; why: "old" | "gone" | "none"; live?: boolean } | null>(null);
  /** The picture has just run over a stretch nobody recorded, `ms` long: said for some seconds. */
  const [hole, setHole] = useState<{ ms: number } | null>(null);
  const keptMs = court.retentionHours * 3600_000;
  /** A paused opening at an exact moment (?at=, ?ago=) the recordings may not reach yet: the live page's Replay asks
   *  for the frame it showed, ~3 s behind live, while the newest recorded segment trails arrival by 2-5 s, so the
   *  players open on the newest frame they have. Once the playlist reaches the moment (within `until`), the tick
   *  moves there; any move of the user's drops it. */
  const openExact = useRef<{ wall: number; until: number } | null>(null);
  /** The browser refused to start the video without a tap (an iPad in Low Power Mode): "Tap to play" shows. */
  const [blocked, setBlocked] = useState(false);
  /** The latest action functions, for the interval tick, the players' callbacks and mount effects
   *  (their closures would otherwise keep the first render's copies). */
  const act = useRef<{
    seekWall: (ms: number, play?: boolean, lazy?: "settle" | "throttle") => void;
    setFocus: (f: string) => void;
    showStinger: Stinger;
    onFragLoaded: (p: CameraPlayer, start: number, end: number) => void;
    onFrame: (p: CameraPlayer, mediaTime: number) => void;
    leaveContactSpeed: () => void;
  }>({
    seekWall: () => {},
    setFocus: () => {},
    showStinger: () => {},
    onFragLoaded: () => {},
    onFrame: () => {},
    leaveContactSpeed: () => {},
  });
  /** Align panel: which camera is being lined up, its unsaved offset, status. */
  const [align, setAlign] = useState<{ open: boolean; camera: string; msg?: string; busy?: boolean }>({
    open: false,
    camera: "",
  });
  /** Unsaved offsets from the Align panel; the 5 s state poll leaves these alone. */
  const drafts = useRef<Record<string, number>>({});
  const [draftTick, setDraftTick] = useState(0);

  const videoRefs = useRef<Record<string, HTMLVideoElement | null>>({});
  const players = useRef<Record<string, CameraPlayer>>({});
  const failures = useRef<Record<string, string>>({});
  const restarts = useRef<Record<string, number>>({});
  /** The replay site does not answer (the last state poll failed). */
  const away = useRef(false);
  const master = useRef<string | null>(null);
  /** What the user asked for; the tick makes the videos follow it. */
  const wantPlay = useRef(true);
  /** The picture ran out by itself (its camera stopped), and nobody has touched it since: when the cameras record again it goes on with
   *  them. Whatever somebody does with the picture ends this: then he is looking at it, and it stays. */
  const ranOut = useRef(false);
  /** Set below: does the picture at this moment wait for its next drawings? And whether it does now. */
  const drawHold = useRef<((wall: number) => boolean) | null>(null);
  const waitsForDrawings = useRef(false);
  const rateRef = useRef(1);
  const focusRef = useRef("all");
  /** The cameras' state can be opened on: the server's (fresh) or a poll's. Players wait for it. */
  const infoReady = useRef(false);
  /** The last polled JSON texts: an unchanged answer sets no state (no re-render). */
  const infoText = useRef<string | null>(null);
  // the line cameras begin with a game. A page opened right after START knew the security cameras only, and showed
  // nothing of the game until somebody left it and came back (the founder's test game, 31 December 2026): the state
  // names every camera of the court, so one the page does not have is fetched with a new copy of the page
  const router = useRouter();
  const onPage = useRef<Set<string>>(new Set());
  const fetchedAt = useRef(-Infinity);
  const newsAsked = useRef("");
  useEffect(() => {
    onPage.current = new Set([...(choice ?? []), ...cams].map((c) => c.path));
  }, [choice, cams]);
  const waitingSince = useRef<Record<string, number>>({});
  const gaps = useRef<Record<string, boolean>>({});
  /** Followers told to wait while the leading camera downloads a jump. */
  const held = useRef<Record<string, boolean>>({});
  const lastCatchUp = useRef<Record<string, number>>({});
  /** Cameras that have shown a first frame since their player started. */
  const shownFrame = useRef<Record<string, CameraPlayer>>({});
  const scrub = useRef<{ wasPlaying: boolean; timer: ReturnType<typeof setTimeout> | null } | null>(null);
  const lastWall = useRef<number | null>(null);
  /** The moment the last tick saw on screen, after a jump the one it goes to: what tells the tick that the moment was deleted
   *  under it (leftBehind) or that the picture ran over a hole (holeBetween). null while a finger drags the bar. */
  const seen = useRef<number | null>(null);
  /** What the page said last, "Live" or not (saysLive) and how far behind (saysBehind); null = a move decides anew. */
  const saidLive = useRef<boolean | null>(null);
  const saidBehind = useRef<number | null>(null);
  /** The server's clock less this device's (ms), from its last answer; null = it has not said yet. */
  const clockAhead = useRef<number | null>(null);
  /** A jump (or the opening) in progress, `wall` its moment: until every shown camera shows its picture there,
   *  each fetches only the segment holding it (AHEAD.first), and a playing replay waits on that picture
   *  (GATE_MS) so the cameras start together instead of chasing the leading one (readers 2026-12-10). */
  const jump = useRef<{ wall: number; since: number; leaderAt: number | null } | null>(null);
  /** After a small move with three or more cameras shown (frame step, ±1 s, a drag in downloaded video, Rock's
   *  walk back), when the others land on the leading camera's exact frame (performance.now()); null when nothing
   *  waits. */
  const followAt = useRef<number | null>(null);
  /** When the others last moved with a small move (followsNow, FOLLOW_EVERY_MS). */
  const lastFollow = useRef(-Infinity);
  /** Frame steps (or ±1 s) under way since the last jump or play: a paused camera near the end of its segment
   *  then fetches the next one (STEP_PREFETCH_SEC). */
  const stepping = useRef(false);
  /** The keyframe previews over the tiles (Preview): per camera; the tick turns them into URLs, and they never
   *  show during frame steps or moves inside downloaded video (a referee judges the real frame, never a
   *  keyframe up to 2 s away from it). */
  const previews = useRef<Record<string, Preview>>({});
  const previewSeq = useRef(0);
  /** The preview run whose thumbnail has loaded, per camera: until then the <img> is see-through (no black tile
   *  while the ~20 KB thumbnail comes, and nothing at all when there is none). */
  const [thumbOn, setThumbOn] = useState<Record<string, number>>({});
  /** Thumbnails that failed in a row per camera (404: none made, or a server without the route): after three, none
   *  is asked for that camera for a minute (a drag would otherwise ask for one every tenth of a second). */
  const thumbFail = useRef<Record<string, { n: number; until: number }>>({});
  /** The view half of the clock's tick (the moment shown, the bar, the tiles), also run at once when a frame
   *  replaces a preview (onFrame). */
  const viewRef = useRef<(() => void) | null>(null);
  /** What the screen shows (the `ui` state): the tick publishes only what changed. */
  const uiRef = useRef<Ui>(firstUi);
  const publishedAt = useRef(0);
  const rangesMemo = useRef<{ inputs: WallRange[][]; out: WallRange[] } | null>(null);
  /** Outside the club: the cameras the players were made for last. */
  const hadCams = useRef<string[] | null>(null);

  const visiblePaths = useCallback(
    () => cams.filter((c) => shownIn(focusRef.current, c) && isHere(c, infoRef.current)).map((c) => c.path),
    [cams],
  );
  const masterPlayer = useCallback((): CameraPlayer | null => {
    const m = master.current ? players.current[master.current] : undefined;
    const vis = visiblePaths();
    if (m && vis.includes(m.camera)) return m;
    const inf = infoRef.current;
    const ps = vis.map((path) => players.current[path]).filter((p) => p !== undefined);
    const edges = ps.map((p) => {
      const edge = p.liveEdge();
      // (one that was stopped a while keeps the playlist of then: refreshStale)
      return edge === null ? null : Math.max(edge, inf[p.camera]?.until ?? edge);
    });
    // one that played here and lost its player comes back by itself, unless it fails again and again although the site
    // answers
    const coming = vis.some(
      (path) =>
        !players.current[path] &&
        shownFrame.current[path] !== undefined &&
        (inf[path]?.segments ?? 0) > 0 &&
        (away.current || (restarts.current[path] ?? 0) <= 3),
    );
    const i = nextClock(edges, lastWall.current, coming);
    return i === null ? null : ps[i];
  }, [visiblePaths]);

  // ---- engine and recorder state ----
  const linked = useRef(false);
  useEffect(() => {
    let live = true;
    void pickEngine().then((e) => {
      if (!live) return;
      // A disputed moment opened from a single live camera stays on that
      // angle. Only it downloads video. All other playlists stay available
      // for Compare / All, and a missing recording falls back to the grid.
      const camera = new URLSearchParams(window.location.search).get("camera");
      // (once: when the list of cameras changes later, the viewer may be on another one)
      if (camera && !linked.current && infoRef.current[camera]?.segments > 0 && cams.some(c => c.path === camera)) {
        linked.current = true;
        focusRef.current = camera;
        setFocusState(camera);
      }
      setEngine(e);
    });
    return () => {
      live = false;
    };
  }, [cams]);

  // the state rendered with the page, kept as it came (a later render's props must not restart the polls), and the
  // cameras it opens with (outside the club others may be chosen later)
  const initialRef = useRef(initialState);
  const openCams = useRef(cams);
  // where it opens (openingFromQuery): at a moment (?at=<epoch ms>, the court website's point page), that long
  // before the server's clock when the page was rendered (?ago=<s>, the live page's Replay: the frame it showed),
  // or that far back from the newest moment (?back=10, the live page's instant replay) instead of OPEN_LEAD_SEC,
  // with the replay banner; &paused=1 opens paused on that frame. (Before the players exist: they start there.)
  useEffect(() => {
    const init = initialRef.current;
    if (typeof init?.now === "number") clockAhead.current ??= init.now - Date.now();
    const o = openingFromQuery(
      window.location.search,
      typeof init?.now === "number" ? init.now : null,
      Date.now(),
      // a development build: any moment, for old test recordings
      process.env.NODE_ENV !== "production",
    );
    // a moment no longer kept: open live and say so, never show another moment as if it were that one
    const gone =
      o.tooOld ??
      (o.at !== null && typeof init?.now === "number" &&
      expiredMoment(o.at, init.now, keptMs, init.cameras as Record<string, CamInfo>)
        ? o.at
        : undefined);
    if (gone !== undefined) {
      openLead.current = LIVE_LAG_SEC;
      saidLive.current = true;
      const t = setTimeout(() => setMissed({ at: gone, why: "old", live: true }), 0);
      return () => clearTimeout(t);
    }
    if (o.paused) wantPlay.current = false;
    openedExact.current = o.at !== null || o.ago !== null;
    if (o.at !== null) {
      const at = o.at;
      if (!init && o.ago === null) pendingAt.current = at;
      lastWall.current = at;
      if (o.to !== undefined) stretch.current = { from: at, to: o.to };
      if (o.paused) openExact.current = { wall: at, until: performance.now() + OPEN_EXACT_MS };
      const had = init?.cameras as Record<string, CamInfo> | undefined;
      const nothing = neverRecorded(at, spansOf(openedOn(openCams.current, had), had));
      const t = setTimeout(() => (nothing ? setMissed({ at, why: "none" }) : act.current.showStinger("rc.stReplay", fmtClock(at))), 0);
      return () => clearTimeout(t);
    }
    if (o.ago !== null) {
      // no state came with the page: the first poll's clock places it (the players wait for that poll anyway)
      pendingAgo.current = o.ago;
      return;
    }
    if (o.back === null) return;
    const back = o.back;
    openLead.current = openBack.current = back;
    const t = setTimeout(() => act.current.showStinger("rc.stReplay", { key: "rc.stLast", vars: { n: back } }), 0);
    return () => clearTimeout(t);
  }, [keptMs]);

  const serverNow = useCallback(() => Date.now() + (clockAhead.current ?? 0), []);
  const refreshInfo = useCallback(async () => {
    try {
      const res = await fetch(`/api/replay/state?court=${encodeURIComponent(court.slug)}`, { cache: "no-store" });
      if (res.status === 401) window.dispatchEvent(new Event(SIGNED_OUT));
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as { now?: number; cameras: Record<string, CamInfo> };
      if (typeof data.now === "number") {
        // (kept while it says the same: every answer is some hundredths longer or shorter on its way)
        const ahead = data.now - Date.now();
        if (clockAhead.current === null || Math.abs(ahead - clockAhead.current) > 1000) clockAhead.current = ahead;
      }
      // ?ago= without a state rendered with the page: this answer's clock is the server's (lib/replay-state.ts)
      const asked =
        pendingAgo.current !== null && typeof data.now === "number"
          ? data.now - pendingAgo.current * 1000
          : pendingAt.current;
      if (asked !== null && typeof data.now === "number") {
        const ago = pendingAgo.current !== null;
        pendingAgo.current = null;
        pendingAt.current = null;
        if (Object.keys(players.current).length === 0) {
          if (expiredMoment(asked, data.now, keptMs, data.cameras)) {
            lastWall.current = null;
            openExact.current = null;
            openLead.current = LIVE_LAG_SEC;
            wantPlay.current = true;
            saidLive.current = true;
            setMissed({ at: asked, why: "old", live: true });
          } else {
            const nothing = neverRecorded(asked, spansOf(openedOn(openCams.current, data.cameras), data.cameras));
            if (nothing) setMissed({ at: asked, why: "none" });
            if (ago) {
              lastWall.current = asked;
              if (!wantPlay.current) openExact.current = { wall: asked, until: performance.now() + OPEN_EXACT_MS };
              if (!nothing) act.current.showStinger("rc.stReplay", fmtClock(asked));
            }
          }
        }
      }
      // a camera that stopped streaming has a closed playlist; when it records
      // again its player starts over at the moment on screen
      let restart = false;
      for (const [path, ci] of Object.entries(data.cameras)) {
        const p = players.current[path];
        const edge = p?.liveEdge() ?? null;
        if (p && p.ended() && !ci.ended && ci.until !== null && edge !== null && ci.until > edge + 3000) {
          // (a picture that stands at the very end: a little before it, or the new player shows the first one of what follows)
          if (lastWall.current !== null && Math.abs(lastWall.current - edge) < BEFORE_END_MS) lastWall.current = edge - BEFORE_END_MS;
          p.destroy();
          delete players.current[path];
          restart = true;
        }
      }
      // saved clock corrections (another viewer's Align, or ours): unsaved
      // drafts in this page's Align panel win until saved or reset
      for (const [path, ci] of Object.entries(data.cameras)) {
        const p = players.current[path];
        if (p && drafts.current[path] === undefined) p.setOffset(ci.offsetMs ?? 0);
        p?.setOldest(ci.from);
      }
      // (at once for one more camera, else every ASK_PAGE_MS: the second line camera can begin some seconds after the first)
      const news = Object.entries(data.cameras).filter(([path, ci]) => ci.segments > 0 && !onPage.current.has(path)).map(([path]) => path).join();
      if (news && (news !== newsAsked.current || performance.now() - fetchedAt.current > ASK_PAGE_MS)) {
        newsAsked.current = news;
        fetchedAt.current = performance.now();
        router.refresh();
      }
      infoRef.current = data.cameras;
      // the site is back: what failed meanwhile was no camera's fault
      if (away.current) restarts.current = {};
      away.current = false;
      // the same answer again (nothing recording, nothing aligned) re-renders nothing
      const text = JSON.stringify(data.cameras);
      if (text !== infoText.current || !infoReady.current || restart) {
        infoText.current = text;
        infoReady.current = true;
        setInfo(data.cameras);
      }
      setInfoError(null);
    } catch (e) {
      const why = (e as Error).message, first = !away.current;
      // (the page says that nobody answers; the browser's words and the code are for whoever looks into it, once each time)
      if (first) console.warn("replay state:", why);
      away.current = true;
      // one question without an answer is a short hole in the line, and the pictures wait it out (lib/replay-player.ts)
      if (!first || !infoReady.current || why === "HTTP 401") setInfoError(why);
    }
  }, [court.slug, keptMs, router]);

  useEffect(() => {
    // the server's state starts the players at hydration, one round trip and the state's work earlier (readers
    // 2026-12-10); one the browser's history kept (the back button restoring an old page) is too old to open on,
    // so the first poll goes out at once instead
    const init = initialRef.current;
    const fresh = !!init && typeof init.now === "number" && Math.abs(Date.now() - init.now) < INITIAL_FRESH_MS;
    if (fresh && init) {
      infoReady.current = true;
      infoText.current = JSON.stringify(init.cameras);
    }
    const first = fresh ? null : setTimeout(() => void refreshInfo(), 0);
    // a background tab asks nothing (it shows nothing); coming back asks at once (the visibility handler)
    const every = setInterval(() => !document.hidden && void refreshInfo(), STATE_EVERY_MS);
    return () => {
      if (first) clearTimeout(first);
      clearInterval(every);
    };
  }, [refreshInfo]);

  // ---- incidents kept in this browser ----
  useEffect(() => {
    if (!kept) return;
    const t = setTimeout(() => {
      try {
        const saved = JSON.parse(kept.get(MARKS_KEY(court.slug)) ?? "[]") as unknown;
        if (Array.isArray(saved)) {
          const ms = saved.filter((x): x is number => typeof x === "number" && Number.isFinite(x)).sort((a, b) => a - b);
          if (ms.length) setMarks((cur) => [...new Set([...ms, ...cur])].sort((a, b) => a - b).slice(-30));
        }
      } catch {
        // not ours, or broken: marks live for this visit only
      }
    }, 0);
    return () => clearTimeout(t);
  }, [court.slug, kept]);
  const marksLoaded = useRef(false);
  useEffect(() => {
    // the first run is the empty start, before the saved marks are read
    if (!kept) return;
    if (!marksLoaded.current) {
      marksLoaded.current = true;
      return;
    }
    kept.set(MARKS_KEY(court.slug), JSON.stringify(marks));
  }, [marks, court.slug, kept]);

  // ---- the court PC's drawings: which cameras have them, and the viewer's switches ----
  // ---- the court PC's calls and points (lib/marks.ts): the points strip and the marks on the bar ----
  useEffect(() => {
    let live = true;
    // an unchanged answer keeps the marks as they are: a new array rebuilt every mark of the bar and the points
    // strip and re-rendered the console every 10 s (the route answers 304 to the last ETag)
    let last: string | null = null;
    let etag: string | null = null;
    const ask = async () => {
      if (document.hidden) return;
      try {
        const res = await fetch(`/api/overlay/marks?court=${encodeURIComponent(court.slug)}`, {
          cache: "no-store",
          headers: etag ? { "If-None-Match": etag } : undefined,
        });
        if (res.status === 304 || !res.ok) return;
        etag = res.headers.get("ETag");
        const text = await res.text();
        if (!live || text === last) return;
        last = text;
        const data = JSON.parse(text) as { games?: CourtMarks[] };
        setMarkGames(data.games ?? []);
        setCourtMarksIn(true);
      } catch {
        // offline for a moment: keep what we had
      }
    };
    const first = setTimeout(() => void ask(), 0);
    const every = setInterval(() => void ask(), OVERLAY_EVERY_MS);
    return () => {
      live = false;
      clearTimeout(first);
      clearInterval(every);
    };
  }, [court.slug]);
  useEffect(() => {
    if (!overlays.drawings && !overlays.analytics) return;
    let live = true;
    let last: string | null = null;
    let etag: string | null = null;
    const ask = async () => {
      if (document.hidden) return;
      try {
        const res = await fetch(`/api/overlay/available?court=${encodeURIComponent(court.slug)}`, {
          cache: "no-store",
          headers: etag ? { "If-None-Match": etag } : undefined,
        });
        if (res.status === 304 || !res.ok) return;
        etag = res.headers.get("ETag");
        const text = await res.text();
        if (!live || text === last) return;
        last = text;
        const data = JSON.parse(text) as { cameras: Record<string, OverlayAvailability> };
        setOverlayAvail(data.cameras ?? {});
      } catch {
        // offline for a moment: keep what we had
      }
    };
    const first = setTimeout(() => void ask(), 0);
    const every = setInterval(() => void ask(), OVERLAY_EVERY_MS);
    return () => {
      live = false;
      clearTimeout(first);
      clearInterval(every);
    };
  }, [court.slug,overlays.drawings,overlays.analytics]);
  useEffect(() => {
    const t = setTimeout(() => {
      if (kept?.get(HIFPS_PREF_KEY) === "off") setHifpsOn(false);
    }, 0);
    return () => clearTimeout(t);
  }, [kept]);
  const toggleHifps = () => {
    setHifpsOn((on) => {
      kept?.set(HIFPS_PREF_KEY, on ? "off" : "on");
      if (on) setHifps(null);
      return !on;
    });
  };
  // the filmstrip, the bar and the range chips: the viewer's switch, remembered on this device; off at first on a
  // short touch screen (a tablet on its side), where they left the pictures a quarter of the screen (UX C041)
  useEffect(() => {
    if (!kept) return;
    const t = setTimeout(() => {
      const saved = kept.get(TIMELINE_KEY);
      if (saved === "off" || (saved === null && window.matchMedia(SHORT_TOUCH).matches)) setScrubVisible(false);
    }, 0);
    return () => clearTimeout(t);
  }, [kept]);
  const toggleTimeline = () => {
    const next = !scrubVisible;
    setScrubVisible(next);
    kept?.set(TIMELINE_KEY, next ? "on" : "off");
  };
  const toggleOverlay = (which: "drawings" | "analytics") => {
    setOverlays(o=>({...o,[which]:!o[which]}));
  };

  /** How far each camera downloads ahead and keeps behind (lib/replay-player.ts AHEAD, BEHIND), from what it is
   *  doing: nobody prefetches while a jump's first pictures are still coming; paused, about a second for the
   *  camera the clock follows (a maximized camera is that camera) and only the segment holding the frame for the
   *  others -- unless frame steps brought one near that segment's end (STEP_PREFETCH_SEC); playing, the camera the
   *  clock follows 10 s and -- with more than two shown -- the others 4 s (six full-rate cameras share a line that
   *  barely carries them at 1x). Cheap: run on every tick and every move. */
  const applyBudgets = useCallback(() => {
    const crowded = visiblePaths().length > 2;
    const m = masterPlayer();
    for (const p of Object.values(players.current)) {
      const lead = p === m || !crowded;
      let ahead: number;
      if (jump.current) ahead = AHEAD.first;
      else if (wantPlay.current) ahead = lead ? AHEAD.playing : AHEAD.follower;
      else if (p === m) ahead = AHEAD.paused;
      else {
        const t = stepping.current ? p.target() : null;
        const left = t !== null ? p.segmentLeft(t) : null;
        ahead = left !== null && left < STEP_PREFETCH_SEC ? AHEAD.paused : AHEAD.pausedFollower;
      }
      p.setBudget(ahead, lead ? BEHIND.leader : BEHIND.follower);
    }
  }, [masterPlayer, visiblePaths]);

  /** Puts a preview on camera `path`'s tile: the keyframe of moment `wall` (court clock), turned into a URL by the
   *  tick once the camera's playlist names that segment. A preview already there keeps its run, so its picture
   *  changes without going blank. Never for a frame step or a move inside downloaded video (seekWall, step). */
  const setPreview = useCallback((path: string, wall: number, kind: Preview["kind"]) => {
    const cur = previews.current[path];
    previews.current[path] = { wall, kind, id: cur?.id ?? ++previewSeq.current };
  }, []);

  // ---- one player per camera that has recordings ----
  useEffect(() => {
    if (!engine || !infoReady.current) return;
    // outside the club other cameras were chosen (components/camera-choice.tsx): the player of one that is gone goes
    // too, one that stays plays on, and a new one opens (below) at the moment on screen
    if (outside) {
      const has = cams.map((c) => c.path);
      const had = hadCams.current;
      hadCams.current = has;
      if (had && had.join() !== has.join()) {
        ranOut.current = false;
        focusRef.current = "all";
        still.current.again();
        for (const path of had.filter((p) => !has.includes(p))) {
          players.current[path]?.destroy();
          for (const byCamera of [players, held, gaps, waitingSince, previews, shownFrame, failures]) delete byCamera.current[path];
        }
      }
    }
    // somebody had opened one camera alone, and it has no place any more (isHere: it recorded nothing, others did). All of them are
    // drawn then (`focusNow`), so all of them play: the players made below were parked, each waiting to be shown
    const placed = cams.filter((c) => isHere(c, info));
    if (placed.length && !placed.some((c) => shownIn(focusRef.current, c))) {
      focusBeforeFull.current = null;
      const ran = ranOut.current;
      if (Object.keys(players.current).length) act.current.setFocus("all");
      else focusRef.current = "all";
      ranOut.current = ran; // (nobody chose this)
      setTimeout(() => { setFullCam(null); setFocusState("all"); }, 0);
    }
    // the line cameras rest between two games: the picture ran out at the end of the game before, and now they record again. On with
    // the new game, as if the page had been opened now (it stood still on the old one until somebody pressed Live). Not under a
    // review, nor beside a 3D somebody opened
    if (ranOut.current && !openedExact.current && !review.current && !before3d.current) {
      const now = cams.filter((c) => shownIn(focusRef.current, c) && (info[c.path]?.segments ?? 0) > 0 && !info[c.path].ended);
      const on = goesOnAt(now, info, LIVE_LAG_SEC, lastWall.current ?? 0);
      // (one that has its player already waits at the old moment: it is moved as soon as its own list has the new one)
      const had = now.map((c) => players.current[c.path]).filter((p) => !!p);
      const has = on !== null && had.some((p) => p.timeAt(on.at) !== null);
      if (on !== null && (has || !had.length)) {
        ranOut.current = false;
        wantPlay.current = true;
        seen.current = null;
        if (on.anew) stretch.current = null;
        lastWall.current = on.at;
        master.current = openingLeader(now.map((c) => c.path), info, on.at);
        setTimeout(() => {
          if (on.anew) {
            // (nor the slow speed of a ball of the old game, nor the point of it that was chosen)
            act.current.leaveContactSpeed();
            setRally(null);
            setOpened({ from: on.at, to: on.at + LIVE_LAG_SEC * 1000, exact: false });
          }
          if (has) act.current.seekWall(on.at, true);
        }, 0);
      }
    }
    // the opening (no player yet): every camera opens at ONE moment of the court clock (?at= and ?back= go the
    // same way); the camera the clock follows downloads first and the others once its segment is in
    // (onFragLoaded), each fetching only the segment holding that moment until all show it (`jump`)
    const opening = Object.keys(players.current).length === 0;
    if (opening && lastWall.current === null) {
      lastWall.current = openingMoment(
        cams.filter((c) => shownIn(focusRef.current, c) && isHere(c, info)),
        info,
        openLead.current,
      );
      const [from, back] = [lastWall.current, openBack.current];
      if (from !== null && back !== null) stretch.current = { from, to: from + back * 1000, back };
    }
    const startWall = lastWall.current;
    let leader: string | null = null;
    if (opening && startWall !== null) {
      const exact = openedExact.current;
      const to = stretch.current?.to ?? startWall + (exact ? AGAIN_MS + 5000 : openLead.current * 1000);
      const from = exact || openBack.current !== null ? startWall : to - AGAIN_MS;
      setTimeout(() => setOpened((o) => o ?? { from, to, exact }), 0);
      // (the moment can lie past every camera's recordings: a paused ?ago / ?at opening then moves there once a
      // camera has it, openExact)
      leader = openingLeader(
        cams.filter((c) => shownIn(focusRef.current, c)).map((c) => c.path),
        info,
        startWall,
      );
      if (leader) master.current = leader;
    }
    let created = false;
    for (const cam of cams) {
      const inf = info[cam.path];
      const have = players.current[cam.path];
      const video = videoRefs.current[cam.path];
      if (!inf || inf.segments === 0 || !video) {
        if (have && (!inf || inf.segments === 0)) {
          have.destroy();
          delete players.current[cam.path];
        }
        continue;
      }
      if (have && have.epoch === inf.epoch) continue;
      // new camera, or the server restarted (new epoch): start at the moment
      // the other camera shows, or at the opening moment on first open
      have?.destroy();
      delete failures.current[cam.path];
      const p = new CameraPlayer(cam.path, inf.epoch, video, engine, {
        onUpdate: () => {},
        onFatal: (why, epoch) => {
          if (players.current[cam.path] !== p) return;
          p.destroy();
          delete players.current[cam.path];
          failures.current[cam.path] = why;
          if (!epoch) console.warn(`replay player ${cam.path}:`, why);
          if (epoch) {
            // the server restarted and named its new index epoch (a 410): start again at once on the new
            // numbering, no back-off (it is no fault of the camera's) and no state poll first
            const ci = infoRef.current[cam.path];
            if (ci && ci.epoch !== epoch) {
              infoRef.current = { ...infoRef.current, [cam.path]: { ...ci, epoch } };
              setInfo(infoRef.current);
            }
            setGen((g) => g + 1);
            return;
          }
          const n = (restarts.current[cam.path] ?? 0) + 1;
          restarts.current[cam.path] = n;
          setTimeout(() => {
            void refreshInfo().then(() => setGen((g) => g + 1));
          }, Math.min(30_000, 1000 * 2 ** Math.min(n, 5)));
        },
        onFragLoaded: (start, end) => act.current.onFragLoaded(p, start, end),
        onFrame: (mediaTime) => act.current.onFrame(p, mediaTime),
      });
      players.current[cam.path] = p;
      p.setOffset(drafts.current[cam.path] ?? inf.offsetMs ?? 0);
      p.setOldest(inf.from);
      p.video.muted = true;
      p.video.playbackRate = rateRef.current;
      // a hidden camera never downloads, but keeps its playlist current (it starts when shown, at the moment on
      // screen); at the opening the others wait for the leading camera's segment
      const shown = shownIn(focusRef.current, cam);
      const wait = shown && leader !== null && cam.path !== leader;
      held.current[cam.path] = wait;
      if (!shown) p.park();
      else if (wait) p.setLoading(false);
      // its keyframe at the moment it opens on, as soon as its playlist names it (the tick): a picture of the
      // right second within a round trip or two, then the sharp frame
      if (shown && startWall !== null) setPreview(cam.path, startWall, "jump");
      void p.start(startWall, openLead.current);
      created = true;
    }
    if (opening && created && startWall !== null) jump.current = { wall: startWall, since: performance.now(), leaderAt: null };
    // (before hls.js exists the player keeps these for its first config)
    if (created) applyBudgets();
  }, [engine, info, cams, outside, gen, refreshInfo, applyBudgets, setPreview]);

  useEffect(() => {
    const ps = players.current;
    // browser tests (and ?debug on any build) can read the players' timelines,
    // and which camera leads / which followers are held back (__replayState;
    // `jump` = a jump's first pictures still coming, `followAt` = the others
    // following the leading camera after a small move, `previews` = the
    // keyframe previews waiting for their camera's real frame)
    if (process.env.NODE_ENV !== "production" || new URLSearchParams(window.location.search).has("debug")) {
      (window as unknown as { __replay: unknown }).__replay = ps;
      (window as unknown as { __replayState: unknown }).__replayState = { held, master, focus: focusRef, gaps, jump, followAt, previews };
    }
    return () => {
      for (const k of Object.keys(ps)) {
        ps[k].destroy();
        delete ps[k];
      }
    };
  }, []);

  /** A camera stopped for a while (hidden, or waiting for the leading one) keeps the playlist it had when it
   *  stopped: hls.js does not reload a live playlist while loading is stopped. When the moment on screen lies past
   *  that playlist's end and the camera recorded on, a fresh player starts there (the player effect, at lastWall),
   *  instead of the old one reading "no recording at this moment" for ever or pulling the clock back to its old
   *  end. True when it did so. */
  const refreshStale = useCallback((p: CameraPlayer, wall: number): boolean => {
    if (p.isLoading() || p.engine === "native") return false;
    const edge = p.liveEdge();
    const until = infoRef.current[p.camera]?.until ?? null;
    if (edge === null || until === null || wall <= edge + 4000 || until <= edge + 4000) return false;
    p.destroy();
    delete players.current[p.camera];
    held.current[p.camera] = false;
    setGen((g) => g + 1);
    return true;
  }, []);

  /** Position before resuming. Otherwise hls.js requests the frame the camera
   *  showed when it was hidden, only to abort it on the first seek. */
  const releaseFollower = useCallback((p: CameraPlayer, at: number) => {
    if (refreshStale(p, at)) return;
    const path = p.camera;
    const st = followerTime(p, at);
    gaps.current[path] = st === null && p.liveEdge() !== null;
    if (st === null) return;
    const inBuffer = p.isBuffered(st);
    held.current[path] = false;
    p.seek(st, false);
    p.setLoading(true, st);
    const pv = previews.current[path];
    if (pv) pv.wall = p.wallAt(st) ?? at;
    else if (!inBuffer) setPreview(path, p.wallAt(st) ?? at, "jump");
  }, [refreshStale, setPreview]);

  /** Shows `next` unless nothing visible changed: the clock (to the hundredth it shows), play / pause, the
   *  downloaded stretch, the tiles -- and the recorded span alone (a camera's new segment at the live edge) at
   *  most once a second. A paused, idle console now renders nothing; it re-rendered all of itself 10 times a
   *  second, next to hls.js on the same thread (readers 2026-12-10). */
  const publish = useCallback((next: Ui) => {
    const u = uiRef.current;
    const now = performance.now();
    const same =
      sameWall(u.wall, next.wall) &&
      u.playing === next.playing &&
      u.stands === next.stands &&
      u.waits === next.waits &&
      u.live === next.live &&
      u.behind === next.behind &&
      u.late === next.late &&
      u.old === next.old &&
      sameRanges(u.buffered, next.buffered) &&
      sameTiles(u.tiles, next.tiles);
    const sameSpan = u.from === next.from && u.until === next.until && sameRanges(u.ranges, next.ranges);
    if (same && (sameSpan || now - publishedAt.current < EDGE_REDRAW_MS)) return;
    // (unchanged arrays keep their identity, so the bar does not redraw them)
    const ui: Ui = {
      ...next,
      ranges: sameRanges(u.ranges, next.ranges) ? u.ranges : next.ranges,
      buffered: sameRanges(u.buffered, next.buffered) ? u.buffered : next.buffered,
    };
    uiRef.current = ui;
    publishedAt.current = now;
    setUi(ui);
  }, []);

  // ---- the clock: keep videos on the user's intent and on one another ----
  useEffect(() => {
    const spansShown = () => visiblePaths().flatMap((path) => players.current[path]?.ranges() ?? []);
    const tick = () => {
      const vis = visiblePaths();
      const m = masterPlayer();
      if (m) {
        master.current = m.camera;
        // it shows its own picture. (It may have followed another camera until now, at a moment it had nothing of, and "no recording at this
        // moment" stood over its picture for good: 29 December 2026, the 3D opened on one camera of two)
        gaps.current[m.camera] = false;
      }
      const now = performance.now();

      const was = seen.current;
      if (m && was !== null && !document.hidden && !scrub.current) {
        // the moment on screen was deleted while the page stood there or played it: to the oldest there is, and a word.
        // (Left to itself the picture runs on for what is downloaded, then hls.js puts it at the newest moment.) Another
        // camera on screen can still have it: then the clock follows that one
        if (leftBehind(was, m.ranges())) {
          seen.current = null;
          review.current = null;
          setReviewUi(null);
          act.current.seekWall(was);
          if (!vis.some((path) => (players.current[path]?.timeAt(was) ?? null) !== null)) {
            setMissed({ at: was, why: was < serverNow() - keptMs + DELETED_EARLY_MS ? "old" : "gone" });
          }
          return;
        }
        // the camera the clock follows ran over a hole of its own while another one on screen recorded: on with that one
        const to = wantPlay.current && !m.video.seeking ? m.wallNow() : null;
        const on = to !== null && to - was > 1000 ? leapt(was, to, m.ranges(), spansShown()) : null;
        if (on !== null) {
          act.current.seekWall(on);
          const ms = holeBetween(was, lastWall.current ?? was, spansShown());
          if (ms) setHole({ ms });
          return;
        }
      }

      if (m && !document.hidden) {
        const mv = m.video;
        // the camera the clock follows can itself be one that waited (it took over from a camera hidden or
        // restarted): it goes first, at the moment on screen (a stale one starts afresh: next tick)
        if (held.current[m.camera] && lastWall.current !== null) {
          if (refreshStale(m, lastWall.current)) return;
          const t = m.timeAt(lastWall.current, true);
          if (t !== null) {
            held.current[m.camera] = false;
            m.seek(t, false);
            m.setLoading(true, t);
          }
        }
        // the end of a camera that stopped streaming: stay there. (play() on
        // an ended video restarts it from the oldest recorded moment.)
        if (mv.ended) {
          // another camera on screen has what comes next (a security camera records on after the game; one of two is gone): on with that
          // one. (a second of it at least: two that stopped together would play their last pictures for ever)
          const next = (m.liveEdge() ?? 0) + 100;
          if (wantPlay.current && !scrub.current && vis.some((p) => p !== m.camera && (players.current[p]?.timeAt(next + 1000) ?? null) !== null)) {
            act.current.seekWall(next);
            return;
          }
          if (wantPlay.current && !scrub.current && !review.current) ranOut.current = true;
          wantPlay.current = false;
        }

        // a jump's first pictures: over once every shown camera shows the moment; a playing replay waits on it
        // (at most GATE_MS after the leading camera shows it) so the cameras start together
        const j = jump.current;
        if (j) {
          if (j.leaderAt === null && !held.current[m.camera] && !mv.seeking && mv.readyState >= 2 && m.wallNow() !== null) {
            j.leaderAt = now;
          }
          const waiting = vis.some((path) => {
            const p = players.current[path];
            if (!p || p === m || gaps.current[path]) return false;
            return held.current[path] || p.video.seeking || p.video.readyState < 2 || p.wallNow() === null;
          });
          if (
            (j.leaderAt !== null && !waiting) ||
            (j.leaderAt !== null && wantPlay.current && now - j.leaderAt > GATE_MS) ||
            now - j.since > JUMP_MAX_MS
          ) {
            jump.current = null;
          }
        }
        const gating = jump.current !== null;

        // (its next drawings, or the 3D of this moment, are still being made: all the pictures wait for them together, drawHold)
        waitsForDrawings.current = wantPlay.current && !scrub.current && !gating && !mv.seeking && lastWall.current !== null && !!drawHold.current?.(lastWall.current);
        if (wantPlay.current && !scrub.current && !gating && !waitsForDrawings.current) {
          if (mv.paused && mv.readyState >= 1) {
            void mv.play().catch((e: Error) => {
              // autoplay refused (an iPad in Low Power Mode): it sat paused with nothing saying why; now "Tap to
              // play" shows (the tap plays every camera from inside the tap, which the browser allows)
              if (e.name !== "NotAllowedError") return;
              wantPlay.current = false;
              setBlocked(true);
            });
          }
        } else if (!mv.paused) mv.pause();
        if (mv.playbackRate !== rateRef.current) mv.playbackRate = rateRef.current;

        // followers: hard seek when far off or paused, gentle speed change
        // otherwise (a seek per drift used to stall the second camera)
        const mw = m.wallNow();
        const running = !mv.paused && !mv.seeking && mv.readyState >= 3;
        // after a small move the others follow once the input settled (Rock's walk back: every SETTLE_MS)
        const settling = followAt.current !== null && now < followAt.current;
        const settled = followAt.current !== null && !settling;
        if (settled) followAt.current = null;
        for (const path of vis) {
          const p = players.current[path];
          if (!p || p === m) continue;
          const v = p.video;
          if (held.current[path]) {
            // after a jump the leading camera downloads first: two cameras splitting the line both showed their
            // picture late. Its segment arriving normally lets this one go (onFragLoaded); here once the leading
            // camera shows the moment (a camera shown again while it plays on: ahead of it, releaseAt), or when
            // the wait is too long
            const jw = jump.current;
            const ready = mw !== null && !mv.seeking && mv.readyState >= 2;
            const at = ready ? releaseAt(p, mw, running, rateRef.current) : jw !== null && now - jw.since > HOLD_MAX_MS ? jw.wall : null;
            if (at !== null) releaseFollower(p, at);
            continue;
          }
          if (mw === null) continue;
          const st = followerTime(p, mw);
          gaps.current[path] = st === null && p.liveEdge() !== null;
          if (st === null) {
            if (!v.paused) v.pause();
            continue;
          }
          // its first picture is still coming (it opened on this moment too): left alone; a seek now dropped that
          // download for another one (readers 2026-12-10)
          if (shownFrame.current[path] !== p && v.readyState < 2) continue;
          if (settling || v.seeking) continue;
          const drift = v.currentTime - st;
          const fps = fpsOf(path);
          if (settled && Math.abs(drift) > 0.4 / fps) {
            // the input settled: straight onto the leading camera's frame (a small move left out only the
            // cameras that had the moment downloaded)
            v.playbackRate = rateRef.current;
            p.seek(st);
            if (running && v.paused && !v.ended) void v.play().catch(() => {});
            continue;
          }
          if (!running) {
            if (!v.paused) v.pause();
            v.playbackRate = rateRef.current;
            if (Math.abs(drift) > 0.4 / fps) p.seek(st, false);
          } else {
            if (Math.abs(drift) > 0.5) {
              const last = lastCatchUp.current[path] ?? 0;
              if (now - last > CATCH_UP_EVERY_MS || Math.abs(drift) > 5) {
                lastCatchUp.current[path] = now;
                p.seek(st + meetLead(p, st) * rateRef.current, false);
              }
            } else {
              const k = Math.abs(drift) < 0.03 ? 1 : Math.min(1.25, Math.max(0.8, 1 - drift * 0.8));
              const r = rateRef.current * k;
              if (Math.abs(v.playbackRate - r) > 0.005) v.playbackRate = r;
            }
            if (v.paused && !v.ended) void v.play().catch(() => {});
          }
        }
      }

      const wall = shownWall(m);
      if (wall !== null) lastWall.current = wall;
      if (scrub.current) seen.current = null;
      else if (wall !== null && !m?.video.seeking) {
        if (seen.current !== null && Math.abs(wall - seen.current) > 1000) {
          const ms = holeBetween(seen.current, wall, spansShown());
          if (ms) setHole({ ms });
        }
        seen.current = wall;
      }

      // a paused opening at a moment the recordings had not reached yet: there once a camera on screen has
      // recorded it (openExact, exactReachable)
      const ox = openExact.current;
      if (ox && m && !document.hidden) {
        const frame = 1000 / fpsOf(m.camera);
        if (now > ox.until || wantPlay.current || (wall !== null && Math.abs(wall - ox.wall) <= frame)) openExact.current = null;
        else if (
          !jump.current &&
          !scrub.current &&
          !m.video.seeking &&
          wall !== null &&
          wall < ox.wall - frame &&
          exactReachable(
            vis.map((path) => players.current[path]?.liveEdge() ?? null),
            ox.wall,
          )
        ) {
          act.current.seekWall(ox.wall);
        }
      }

      // a VAR review drives the clock itself: back to the start of the
      // window at its end (loop), or walk back over it at the chosen speed
      // (rock), never while the user drags the bar or a jump is loading
      const rv = review.current;
      if (rv && m && wall !== null && !scrub.current && !m.video.seeking && !document.hidden) {
        const [a, b] = reviewSpan(rv.mark, spansShown(), 2 * TICK_MS * rateRef.current);
        if (rv.phase === "fwd") {
          if (wall >= b || m.video.ended) {
            if (rv.mode === "loop") act.current.seekWall(a, true);
            else {
              rv.phase = "back";
              rv.target = Math.min(wall, b);
              act.current.seekWall(rv.target, false);
            }
          }
        } else {
          rv.target -= rateRef.current * TICK_MS;
          if (rv.target <= a) {
            rv.phase = "fwd";
            act.current.seekWall(a, true);
          }
          // the walk back: the leading camera every tick, the others at most every SETTLE_MS (and all of them
          // exactly at the turns, above)
          else act.current.seekWall(rv.target, false, "throttle");
        }
      }

      view();
    };

    /** What the screen shows: paused, the time of the frame actually on screen (a pause can stop between two
     *  frames). */
    const shownWall = (m: CameraPlayer | null): number | null => {
      let wall = m?.wallNow() ?? null;
      if (m && m.video.paused && !m.video.seeking && m.frameTime !== null && Math.abs(m.frameTime - m.video.currentTime) < 1 / fpsOf(m.camera)) {
        wall = m.wallAt(m.frameTime) ?? wall;
      }
      return wall;
    };

    /** The view half: the moment shown, the bar, the tiles (and their previews), the fetch budgets. Every tick,
     *  and at once when a camera's real frame replaces its preview (onFrame). */
    const view = () => {
      const vis = visiblePaths();
      const m = masterPlayer();
      const now = performance.now();
      const wall = shownWall(m);
      if (wall !== null) lastWall.current = wall;
      const inf = infoRef.current;
      const camRanges = cams.map((c) => {
        const p = players.current[c.path];
        const r = p?.ranges();
        return r && r.length ? r : (inf[c.path]?.ranges ?? []);
      });
      // merged again only when a camera's spans changed (each player keeps its own until its playlist changes)
      const memo = rangesMemo.current;
      let ranges: WallRange[];
      if (memo && memo.inputs.length === camRanges.length && memo.inputs.every((r, i) => r === camRanges[i])) {
        ranges = memo.out;
      } else {
        ranges = mergeRanges(camRanges);
        rangesMemo.current = { inputs: camRanges, out: ranges };
      }
      const edges = cams
        .map((c) => players.current[c.path]?.liveEdge() ?? inf[c.path]?.until ?? null)
        .filter((x): x is number => x !== null);
      /** A tile's keyframe preview (Preview): a "jump" one until the camera shows its own picture -- it waits no
       *  more: not held for the leading camera, not seeking, a frame in, placed --, a "drag" one while the finger
       *  drags the bar (or until the camera shows the moment under it); its URL once the camera's playlist names
       *  that segment. */
      const previewOf = (c: CameraConfig, p: CameraPlayer | undefined): TilePreview | undefined => {
        const pv = previews.current[c.path];
        if (!pv) return undefined;
        if (!p || !vis.includes(c.path) || gaps.current[c.path]) {
          delete previews.current[c.path];
          return undefined;
        }
        const v = p.video;
        const at = !held.current[c.path] && !v.seeking && v.readyState >= 2 ? p.wallNow() : null;
        const done = pv.kind === "jump" ? at !== null : !scrub.current || (at !== null && Math.abs(at - pv.wall) <= 500 / fpsOf(c.path));
        if (done) {
          delete previews.current[c.path];
          return undefined;
        }
        const f = thumbFail.current[c.path];
        if (f && f.n >= 3 && now < f.until) return undefined;
        const th = p.thumbAt(pv.wall);
        return th ? { url: th.url, id: pv.id, ahead: Math.round(Math.max(0, pv.wall - th.wall) / 100) / 10 } : undefined;
      };
      const tiles: Record<string, Tile> = {};
      for (const c of cams) {
        const p = players.current[c.path];
        const ci = inf[c.path];
        let t: Tile;
        if (!ci) t = { kind: "loading" };
        else if (ci.segments === 0) t = { kind: "none", msg: "rc.tile.none" };
        else if (cannotShow(c.path)) t = { kind: "error", msg: vis.every(cannotShow) ? undefined : "lg.noPicture" };
        else if (failures.current[c.path] && !p) t = { kind: "error", msg: "rc.tile.reconnect" };
        else if (!p) t = { kind: "loading" };
        // (before "Loading": a camera that has nothing of this moment has nothing to load, also when the page was opened on it)
        else if (gaps.current[c.path] && vis.includes(c.path)) {
          // (it stopped before this moment, for good as far as anybody knows: "no recording at this moment" let people look for the fault here)
          const over = ci.ended && ci.until !== null && lastWall.current !== null && lastWall.current > ci.until;
          t = over ? { kind: "gap", msg: "rc.tile.stopped", last: ci.until! } : { kind: "gap", msg: "rc.tile.gap" };
        }
        else if (shownFrame.current[c.path] !== p && p.video.readyState < 2) t = { kind: "loading" };
        else {
          const v = p.video;
          if (v.readyState >= 2 && shownFrame.current[c.path] !== p) {
            shownFrame.current[c.path] = p;
            // it plays again: a later failure starts from the shortest wait (the back-off only ever grew, so late
            // in a session every failure meant 30 s of "reconnecting…")
            delete restarts.current[c.path];
          }
          // after the first frame a wait is a spinner over the last picture (or over its preview)
          const waitingNow = held.current[c.path] || v.seeking || v.readyState < 2 || (!v.paused && v.readyState < 3);
          if (waitingNow) waitingSince.current[c.path] ??= now;
          else delete waitingSince.current[c.path];
          const since = waitingSince.current[c.path];
          t = { kind: "ok", waiting: since !== undefined && now - since > SPINNER_AFTER_MS };
        }
        const preview = previewOf(c, p);
        if (preview && (t.kind === "ok" || t.kind === "loading")) t.preview = preview;
        tiles[c.path] = t;
      }
      if (outside) {
        // a picture on screen that waits for its data (not one a finger drags over the bar)
        const waits = !document.hidden && !scrub.current && vis.some((path) => players.current[path] &&
          (tiles[path].kind === "loading" || (tiles[path].kind === "ok" && waitingSince.current[path] !== undefined)));
        if (still.current.look(waits, now, jump.current?.since)) setSlow(still.current.slow);
      }
      const until = edges.length ? Math.max(...edges) : null;
      // the camera the clock follows with no picture yet (one started while hidden and now shown, a restarted
      // one) is loading the moment on screen: the clock and the controls stay on it meanwhile (they went blank
      // and disabled until its first segment, 1-2.5 s on 4G; review 2026-12-11). The review above waits for
      // the picture.
      const at = wall ?? (m ? lastWall.current : null);
      // (measured from the cameras on screen, as the jumps are; a pause ends it, and Play decides anew)
      const newest = Math.max(...vis.map((path) => players.current[path]?.liveEdge() ?? -Infinity));
      if (at !== null && Number.isFinite(newest)) {
        const on = wantPlay.current && !scrub.current;
        // (while it said "Live" it said no number: the first one after that is the true one)
        saidBehind.current = saysBehind(on && !saidLive.current ? saidBehind.current : null, newest - at);
        saidLive.current = saysLive(on ? saidLive.current : null, newest - at);
      }
      publish({
        wall: at,
        playing: !!m && (!m.video.paused || waitsForDrawings.current),
        stands: !wantPlay.current,
        waits: waitsForDrawings.current,
        from: ranges.length ? ranges[0][0] : null,
        until,
        ranges,
        buffered: m ? m.buffered() : [],
        tiles,
        live: saidLive.current === true,
        behind: saidBehind.current,
        late: until === null || clockAhead.current === null || noPictureSince(vis.map((path) => inf[path])) === null ? 0 : Math.max(0, Math.floor((serverNow() - until) / 10_000) * 10_000),
        old: at !== null && until !== null && longAgo(at, Math.max(until, clockAhead.current === null ? until : serverNow())),
      });
      applyBudgets();
    };
    viewRef.current = view;
    const id = setInterval(tick, TICK_MS);
    return () => {
      clearInterval(id);
      if (viewRef.current === view) viewRef.current = null;
    };
  }, [cams, outside, keptMs, serverNow, fpsOf, masterPlayer, visiblePaths, publish, applyBudgets, refreshStale, releaseFollower]);

  // ---- moving around ----
  const limits = () => {
    const ps = visiblePaths()
      .map((p) => players.current[p])
      .filter((p): p is CameraPlayer => !!p);
    const edges = ps.map((p) => p.liveEdge()).filter((x): x is number => x !== null);
    const starts = ps.map((p) => p.ranges()[0]?.[0]).filter((x): x is number => x !== undefined);
    return { ps, from: starts.length ? Math.min(...starts) : null, until: edges.length ? Math.max(...edges) : null };
  };

  /** Show wall-clock moment `ms` on every visible camera. `play` sets the
   *  play state; leaving it out keeps whatever the user had. `lazy`, a small
   *  move ("settle": frame step, ±1 s, a drag inside downloaded video;
   *  "throttle": Rock's walk back): with three or more cameras shown the
   *  leading camera seeks now, the others that have the moment downloaded on
   *  the first press and then at most every FOLLOW_EVERY_MS (followsNow; Rock:
   *  from the tick, every SETTLE_MS), and all of them land on the exact frame
   *  once the input settles. A jump (no `lazy`) puts a keyframe preview on
   *  every camera that must download the moment; a small move takes every
   *  preview away (a referee steps through real frames only). A jump to a
   *  moment that is not there says so, and takes away what the one before
   *  said (`missed`); a drag of the bar only where the finger lets go. */
  const seekWall = (ms: number, play?: boolean, lazy?: "settle" | "throttle") => {
    const { ps, from, until } = limits();
    // (while the site does not answer, only line cameras whose game is over may be left to count: the bar and the keys
    // then led to the end of that game, and the page stood there paused once the site was back)
    if (!ps.length || from === null || until === null || !masterPlayer()) return;
    saidBehind.current = null;
    if (lazy === undefined) {
      seen.current = null;
      saidLive.current = null;
      setHole(null);
      if (!scrub.current) {
        const none = neverRecorded(ms, ps.flatMap((p) => p.ranges()));
        setMissed(none ? { at: ms, why: expiredMoment(ms, serverNow(), keptMs, infoRef.current) ? "old" : "none" } : null);
      }
    }
    ms = Math.min(Math.max(ms, from + EDGE_KEEP_MS), until - EDGE_KEEP_MS);
    const now = performance.now();
    const later = lazy !== undefined && ps.length >= LAZY_FROM_CAMERAS;
    const followNow = followsNow(lazy, ps.length, now, lastFollow.current);
    // (a drag keeps its previews: onScrub puts them on the cameras whose picture does not follow the finger, and
    // clearing them here would start a new <img> on every pointer move)
    if (lazy !== undefined && !scrub.current) previews.current = {};
    if (lazy === undefined) stepping.current = false;
    // (a move of the user's, or the opening's own catch-up: nothing left to catch up with)
    openExact.current = null;
    // the clock follows the first camera that recorded that moment -- on a small move with the others following
    // later, the camera it follows now (a frame step picks the fastest camera, whose frame the step is)
    let m =
      (later ? ps.find((p) => p.camera === master.current && p.timeAt(ms) !== null) : undefined) ??
      ps.find((p) => p.timeAt(ms) !== null);
    if (!m) {
      // nobody recorded it: go to the next moment someone did
      const next = ps
        .map((p) => {
          const t = p.timeAt(ms, true);
          return t === null ? null : p.wallAt(t);
        })
        .filter((x): x is number => x !== null && x >= ms)
        .sort((a, b) => a - b)[0];
      if (next === undefined) return;
      ms = next;
      m = ps.find((p) => p.timeAt(ms) !== null) ?? ps[0];
    }
    master.current = m.camera;
    // A committed jump on a measured fast link can overlap the requests.
    // Keep the leader's head start for cold starts, drags and constrained
    // links. No additional video is fetched to make this decision.
    const parallel = !scrub.current && lazy === undefined && ps.length <= 6 && m.canOverlap();
    // some camera must download the moment: a jump (`jump`)
    let download = false;
    for (const p of ps) {
      // (a camera stopped long enough for its playlist to end before the moment starts afresh there; the new
      // player brings its own preview)
      if (p !== m && refreshStale(p, ms)) continue;
      const t = p.timeAt(ms, true);
      if (t === null) {
        delete previews.current[p.camera];
        continue;
      }
      const inBuffer = p.isBuffered(t);
      // a jump: until its own picture of the moment is in, a camera shows its keyframe there instead of the
      // moment before the jump under a spinner (2026-12-12 plan, #2); one that has it downloaded shows the real
      // frame within a decode, no preview
      if (lazy === undefined) {
        if (inBuffer) delete previews.current[p.camera];
        else setPreview(p.camera, p.wallAt(t) ?? ms, "jump");
      }
      if (p === m || inBuffer || (parallel && p.timeAt(ms) !== null)) {
        if (!inBuffer) download = true;
        if (held.current[p.camera]) {
          held.current[p.camera] = false;
          p.seek(t, false);
          p.setLoading(true, t);
        } else if (p === m || followNow) {
          // already fetching the segment holding the moment (the drag's last rest, a second press): retarget
          // without dropping that download (dropping it fetched the same segment again). Only a seek under way
          // counts: before its first picture hls.js puts the element back on its own start position.
          const to = p.seekingTo();
          p.seek(t, !(to !== null && p.sameSegment(to, t)));
        }
        // (else it lands on the leading camera's frame from the tick once the input settles)
      } else if (held.current[p.camera]) {
        // already waiting for the leader: it will be aligned from the tick
        download = true;
      } else {
        // (a camera still bringing its first picture is not seeking yet: where it is heading counts too)
        const to = p.seekingTo() ?? (shownFrame.current[p.camera] !== p && p.isLoading() ? p.target() : null);
        if (to !== null && Math.abs(to - t) < 1.5) {
          // already downloading that stretch (frame steps, small nudges):
          // retarget without dropping the download
          p.seek(t, false);
        } else {
          // a real jump: this follower stops downloading until the leading
          // camera's segment is in (onFragLoaded) or it shows the moment (the tick)
          held.current[p.camera] = true;
          p.setLoading(false);
          p.video.pause();
          download = true;
        }
      }
    }
    if (download) {
      // every shown camera fetches only the segment holding the moment until all show it, and a playing replay
      // waits on that picture so they start together (the tick ends it)
      jump.current = { wall: ms, since: now, leaderAt: null };
      for (const p of ps) if (!p.video.paused) p.video.pause();
    } else jump.current = null;
    if (later && followNow) lastFollow.current = now;
    // all of them on the exact frame once the input settles ("settle": each input pushes it back), or the others
    // at most every SETTLE_MS ("throttle": Rock walking back)
    if (later) {
      if (lazy === "settle" || followAt.current === null) followAt.current = now + SETTLE_MS;
    } else followAt.current = null;
    ranOut.current = false;
    if (play !== undefined) {
      wantPlay.current = play;
      if (!play) for (const p of ps) p.video.pause();
    }
    applyBudgets();
    lastWall.current = ms;
    // (a jump to the very last picture before a hole can show the first one after it, as the browser rounds: that is seen)
    if (lazy === undefined && !scrub.current) seen.current = ms;
    // (while a finger drags the bar the tick shows the clock: a render per pointer move was 60-120 a second)
    if (!scrub.current) {
      publish({ ...uiRef.current, wall: ms, behind: null });
      // Ask for this jump's keyframes now, before the next 100 ms clock tick.
      if (download && lazy === undefined) viewRef.current?.();
    }
  };

  /** The leading camera's segment holding a jump's moment arrived: the cameras waiting for it start their own
   *  download now -- the line is theirs -- instead of on the tick after the leading camera decoded it (~0.3-0.6 s
   *  per jump, readers 2026-12-10). Called by the players (through `act`). */
  const onFragLoaded = (p: CameraPlayer, start: number, end: number) => {
    const j = jump.current;
    if (!j || master.current !== p.camera || players.current[p.camera] !== p || held.current[p.camera]) return;
    const t = p.timeAt(j.wall, true);
    if (t === null || t < start - 0.05 || t > end + 0.05) return;
    for (const path of visiblePaths()) {
      const f = players.current[path];
      if (!f || f === p || !held.current[path]) continue;
      releaseFollower(f, j.wall);
    }
  };

  /** A camera presented a frame (requestVideoFrameCallback): when it is the frame of the moment its preview stands
   *  for (the frame holding it, at most a frame before), the preview goes at once instead of on the next tick, so
   *  the real picture is never hidden under its keyframe. Cheap when no preview waits: every frame of every camera
   *  comes here. Called by the players (through `act`). */
  const onFrame = (p: CameraPlayer, mediaTime: number) => {
    const pv = previews.current[p.camera];
    if (!pv || players.current[p.camera] !== p || held.current[p.camera]) return;
    const w = p.wallAt(mediaTime);
    const fps = fpsOf(p.camera);
    if (w === null || w > pv.wall + 500 / fps || w < pv.wall - 1500 / fps) return;
    delete previews.current[p.camera];
    viewRef.current?.();
  };

  /** Keyframe thumbnails: a loaded one shows its run's <img> (see `thumbOn`) and clears the camera's failures; a
   *  failed one (404) counts, and three in a row stop the thumbnails of that camera for a minute. */
  const thumbLoaded = (path: string, id: number) => {
    delete thumbFail.current[path];
    setThumbOn((s) => (s[path] === id ? s : { ...s, [path]: id }));
  };
  const countThumbFailure = (path: string) => {
    const f = (thumbFail.current[path] ??= { n: 0, until: 0 });
    f.n += 1;
    if (f.n >= 3) f.until = performance.now() + 60_000;
  };
  const thumbFailed = (path: string) => {
    countThumbFailure(path);
    setThumbOn((s) => {
      if (!(path in s)) return s;
      const next = { ...s };
      delete next[path];
      return next;
    });
  };
  /** The bar's time bubble: the keyframe thumbnail of the moment under the finger (or the mouse) on the camera the
   *  clock follows, with the keyframe's own moment (the bubble marks how far before the finger's moment it is), or
   *  null. */
  const thumbForBar = (ms: number): { url: string; wall: number } | null => {
    const m = masterPlayer();
    if (!m) return null;
    const f = thumbFail.current[m.camera];
    if (f && f.n >= 3 && performance.now() < f.until) return null;
    return m.thumbAt(ms);
  };
  const barThumbFailed = (url: string) => {
    const cam = /\/api\/replay\/([^/]+)\/thumb\//.exec(url)?.[1];
    if (cam) countThumbFailure(decodeURIComponent(cam));
  };

  const currentWall = () => masterPlayer()?.wallNow() ?? lastWall.current;

  const play = () => {
    const m = masterPlayer();
    const until = limits().until;
    wantPlay.current = true;
    stepping.current = false;
    if (blocked) {
      // the browser wanted a tap before any video plays (an iPad in Low Power Mode): this is the tap. Every shown
      // camera starts inside it -- an element started in a tap may play from then on -- and the tick holds them
      // on one clock as always
      setBlocked(false);
      for (const path of visiblePaths()) void players.current[path]?.video.play().catch(() => {});
    }
    applyBudgets();
    // pressing play at the newest moment: start a few seconds back
    const w = currentWall();
    if (m && until !== null && w !== null && until - w < 1500) seekWall(until - LIVE_LAG_SEC * 1000);
  };
  const pause = () => {
    wantPlay.current = ranOut.current = false;
    // (paused by choice: "Tap to play" has nothing left to ask)
    if (blocked) setBlocked(false);
    for (const p of Object.values(players.current)) {
      const played = !p.video.paused;
      p.video.pause();
      if (played) p.rest();
    }
    applyBudgets();
  };
  const togglePlay = () => {
    // during a review the button stops it (the review plays and pauses itself)
    if (review.current) {
      endReview();
      pause();
      return;
    }
    if (wantPlay.current && (waitsForDrawings.current || !masterPlayer()?.video.paused)) pause();
    else play();
  };

  const nudge = (sec: number) => {
    endReview();
    const w = currentWall();
    // ±1 s is a small move (seekWall `lazy`, and like a frame step it lets a camera near the end of its segment
    // fetch the next one), ±10 s a jump
    const small = Math.abs(sec) < 2;
    if (small) stepping.current = true;
    if (w === null) return;
    const asked = w + sec * 1000;
    // back into a stretch nobody recorded: that many seconds of what was recorded, on the other side of it (the next
    // recorded moment, where every other jump goes, was where one stood: ten seconds back never got past a hole).
    // (snapped: the browser rounds, and a hair before the first picture after a hole counts as in it)
    const { ps } = limits();
    const m = masterPlayer();
    const t = m && sec < 0 && !ps.some((p) => p.timeAt(asked) !== null) ? m.timeAt(w, true) : null;
    const over = m && t !== null ? m.wallAt(t + sec) : null;
    seekWall(over ?? asked, undefined, small ? "settle" : undefined);
    if (over !== null && !small && holeBetween(over, asked, ps.flatMap((p) => p.ranges()))) setMissed({ at: asked, why: "none" });
  };

  /** One frame forward or back (paused), from the frame actually on screen.
   *  The fastest camera on screen that recorded this moment sets the step (a
   *  60 fps detector camera steps 1/60 s; the 25 fps cameras hold their frame
   *  until their next one is due). The step starts from the moment the clock
   *  shows, which that camera's picture may not be on yet (below). */
  const step = (n: 1 | -1) => {
    // (read first: the others have not followed the last small move yet)
    const following = followAt.current !== null;
    endReview();
    const w0 = currentWall();
    const lead = masterPlayer();
    const cands = visiblePaths()
      .map((p) => players.current[p])
      .filter((p): p is CameraPlayer => !!p && (w0 === null || p.timeAt(w0) !== null))
      .sort((a, b) => fpsOf(b.camera) - fpsOf(a.camera));
    const m = cands[0] ?? lead;
    if (!m) return;
    master.current = m.camera;
    const fps = fpsOf(m.camera);
    // (a camera stepped near the end of its segment fetches the next one: applyBudgets)
    stepping.current = true;
    pause();
    const v = m.video;
    // A camera the clock does not follow can still show an older frame than the clock: with three or more cameras
    // shown it follows a ±1 s, a drag or Rock's walk back only once the input settles (`followAt`), a camera
    // waiting for a jump's leading camera shows the moment before the jump, a playing one runs a little off.
    // Stepping from its own frame undid the move -- Shift+→ then → within 0.3 s went back to before the +1 s, a
    // step during Rock's walk back landed 4-19 frames from the picture, a step right after −10 went back 10 s
    // (review and a model of this code, 2026-12-11) -- so the step goes from its frame at the clock's moment. (The
    // camera the clock follows is on that moment: it steps from its own frame, as always.)
    const tw = w0 !== null && m !== lead ? m.timeAt(w0) : null;
    const f = m.frameTime;
    const away = tw !== null && (following || Math.abs(v.currentTime - tw) > 1 / fps);
    const shows = !away && !v.seeking && f !== null && Math.abs(f - v.currentTime) < 1 / fps;
    const from = away ? tw : shows ? f : v.currentTime;
    // The recording knows its pictures (CameraPlayer.besides). Counted at the camera's rate only where it does not: a
    // stretch that is not downloaded, and the 120 fps view, which has pictures of its own between them.
    const t =
      (m.hifpsWall === null ? m.besides(from, n) : null) ??
      (away && f !== null && Math.abs(tw - f) < STEP_GRID_SEC
        ? f + (Math.floor((tw - f) * fps + 1e-6) + n + 0.5) / fps
        : from + (shows ? n + 0.5 : n) / fps);
    const w = m.wallAt(t);
    if (w !== null) seekWall(w, false, "settle");
  };

  const lastPress = useRef<{ sec: number; n: number; at: number } | null>(null);
  const replayLast = (sec: number) => {
    endReview();
    leaveContactSpeed();
    const until = limits().until;
    if (until === null) return;
    // (the last minute, pressed again at once: the minute before it. It stood at one minute, and people waited for two)
    const again = sec >= 60 && lastPress.current?.sec === sec && Date.now() - lastPress.current.at < 6000 ? lastPress.current.n + 1 : 1;
    const at = Math.max(limits().from ?? -Infinity, until - sec * again * 1000);
    lastPress.current = { sec, n: again, at: Date.now() };
    seekWall(at, true);
    showStinger("rc.stReplay", { key: "rc.stLast", vars: { n: sec * again } });
  };
  const goLive = () => {
    endReview();
    leaveContactSpeed();
    const until = limits().until;
    if (until === null) return;
    seekWall(until - LIVE_LAG_SEC * 1000, true);
    saidLive.current = true;
    // (from here on "the last rally" is the newest one: neither the one chosen before nor the one the page was opened on)
    setRally(null);
    setOpened({ from: until - AGAIN_MS, to: until, exact: false });
  };

  // ---- broadcast touches ----
  const showStinger: Stinger = (title, sub, titleVars) => {
    if (stingerTimer.current) clearTimeout(stingerTimer.current);
    setStinger({ key: Date.now(), title, titleVars, sub });
    stingerTimer.current = setTimeout(() => setStinger(null), 1000);
  };

  // ---- incidents and the VAR review ----
  const endReview = () => {
    if (!review.current) return;
    review.current = null;
    setReviewUi(null);
  };
  /** Mark the moment on screen as an incident (M). */
  const markNow = () => {
    const w = currentWall();
    if (w === null) return;
    setMarks((ms) => [...ms.filter((x) => Math.abs(x - w) > 400), w].sort((a, b) => a - b).slice(-30));
    setActiveMark(w);
    showStinger("rc.stIncident", fmtClock(w));
  };
  const goToMark = (w: number) => {
    endReview();
    setActiveMark(w);
    seekWall(w, false);
  };
  const shiftMark = (dir: -1 | 1) => {
    if (!marks.length) return;
    const i = activeMark === null ? -1 : marks.indexOf(activeMark);
    const j = Math.min(marks.length - 1, Math.max(0, i + dir));
    goToMark(marks[j]);
  };
  const removeMark = () => {
    if (activeMark === null) return;
    endReview();
    const rest = marks.filter((x) => x !== activeMark);
    setMarks(rest);
    setActiveMark(rest.length ? rest[rest.length - 1] : null);
  };
  // ---- the court PC's points (components/points-strip.tsx) ----
  const labelOf = (path: string) => {
    const c = (choice ?? cams).find((x) => x.path === path);
    return c ? nameOf(c) : path;
  };
  /** A point from LEAD_MS before its deciding contact, playing at the speed chosen. */
  const goToPoint = (p: CourtPoint) => {
    endReview();
    leaveContactSpeed();
    seekWall(p.start, true);
    showStinger("rc.stPoint", `${teamName(p.team_name, p.team, T)} · ${pointScore(p, T)}`, { n: p.n });
  };
  /** Stop on a call's contact frame; paused there, its verdict shows (verdictNow). At 1× the speed goes to 0.25×,
   *  so Play goes on slowly past the contact; a speed the referee chose stays (UX C140). */
  const goToContact = (c: CourtCall) => {
    endReview();
    slowAtContact();
    seekWall(c.at, false);
  };
  const slowAtContact = () => {
    if (rateRef.current !== 1) return;
    changeRate(0.25);
    autoSlow.current = true;
  };
  const leaveContactSpeed = () => {
    if (autoSlow.current) changeRate(1);
  };
  /** Loop or rock the selected incident (marking the moment on screen if
   *  none is); the same button again stops it. Starts in slow motion. */
  const toggleReview = (mode: Review["mode"]) => {
    if (review.current?.mode === mode) {
      endReview();
      pause();
      return;
    }
    let mark = activeMark;
    if (mark === null) {
      mark = currentWall();
      if (mark === null) return;
      const w = mark;
      setMarks((ms) => [...ms.filter((x) => Math.abs(x - w) > 400), w].sort((a, b) => a - b).slice(-30));
      setActiveMark(w);
    }
    if (rateRef.current === 1) changeRate(0.5);
    review.current = { mark, mode, phase: "fwd", target: mark };
    setReviewUi({ mode, mark });
    seekWall(mark - REVIEW_BEFORE_MS, true);
    showStinger("rc.stReview", { key: mode === "rock" ? "rc.stBack" : "rc.stLoop" });
  };

  const changeRate = (r: number) => {
    autoSlow.current = false;
    rateRef.current = r;
    setRateState(r);
    for (const p of Object.values(players.current)) p.video.playbackRate = r;
  };

  const setFocus = (f: string) => {
    ranOut.current = false;
    const before = masterPlayer();
    // Read the outgoing camera before changing the visible set. Otherwise
    // currentWall() reads the parked camera's old frame and undoes the seek.
    const w = jump.current?.wall ?? currentWall();
    focusRef.current = f;
    setFocusState(f);
    for (const cam of cams) {
      const p = players.current[cam.path];
      if (!p) continue;
      const shown = shownIn(f, cam);
      if (!shown) {
        // a hidden camera stops downloading and decoding, but keeps its playlist current (park): shown again it
        // needs the one segment it shows, never a rebuild
        held.current[cam.path] = false;
        delete previews.current[cam.path];
        p.park();
        p.video.pause();
      } else if (!p.isLoading()) {
        // back in view: aligned to the moment on screen before it downloads
        // again (resuming first would fetch where it stopped). Its old picture is of the moment it was hidden
        // at, possibly minutes ago: its keyframe at the moment on screen shows meanwhile
        held.current[cam.path] = true;
        if (w !== null) {
          const t = p.timeAt(w);
          if (t !== null && !p.isBuffered(t)) setPreview(cam.path, w, "jump");
        }
      }
    }
    if (cams.some((c) => c.path === f)) master.current = f;
    // the camera the clock follows stays on screen with its picture (leaving full screen, All after one camera):
    // nothing to jump to. It plays on and the cameras shown again join immediately. The jump this used to be
    // paused every picture until they had theirs, up to 1.5 s, on every exit from full screen
    const m = masterPlayer();
    const keeps = m !== null && m === before && !held.current[m.camera] && !m.video.seeking && m.wallNow() !== null;
    if (w !== null && !keeps) seekWall(w);
    else if (w !== null && keeps && !jump.current) {
      for (const path of visiblePaths()) {
        const p = players.current[path];
        if (p && held.current[path]) releaseFollower(p, releaseAt(p, w, !m.video.paused, rateRef.current));
      }
      viewRef.current?.();
    }
  };

  // ---- Align: line one camera up with the others ----
  const alignPlayer = () => (align.camera ? players.current[align.camera] : undefined);
  const savedOffset = (path: string) => infoRef.current[path]?.offsetMs ?? 0;
  const currentOffset = (path: string) => drafts.current[path] ?? savedOffset(path);
  /** Move the camera under alignment by `ms` against the others: the others
   *  stay on the moment shown, this camera's picture moves. */
  const shiftAlign = (ms: number) => {
    const path = align.camera;
    const p = alignPlayer();
    const w = currentWall();
    if (!path || !p || w === null) return;
    // the reference clock must be another camera, or the shift moves everything
    const ref = visiblePaths().find((c) => c !== path && players.current[c]);
    if (ref) master.current = ref;
    const next = currentOffset(path) + ms;
    drafts.current[path] = next;
    p.setOffset(next);
    setDraftTick((x) => x + 1);
    pause();
    seekWall(w, false);
  };
  const saveAlign = async () => {
    const path = align.camera;
    if (!path) return;
    setAlign((a) => ({ ...a, busy: true, msg: undefined }));
    try {
      const res = await fetch("/api/replay/offset", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ court: court.slug, camera: path, offsetMs: currentOffset(path) }),
      });
      const data = (await res.json()) as { offsetMs?: number; error?: string };
      if (!res.ok) throw new Error(data.error ?? res.statusText);
      delete drafts.current[path];
      await refreshInfo();
      setAlign((a) => ({ ...a, busy: false, msg: T("rc.alignSaved", { n: ((data.offsetMs ?? 0) / 1000).toFixed(3) }) }));
    } catch (e) {
      setAlign((a) => ({ ...a, busy: false, msg: T("rc.alignNotSaved", { msg: afterColon(lang, whyFailed(e)) }) }));
    }
  };
  const resetAlign = () => {
    const path = align.camera;
    const p = alignPlayer();
    if (!path || !p) return;
    delete drafts.current[path];
    p.setOffset(savedOffset(path));
    setDraftTick((x) => x + 1);
    const w = currentWall();
    if (w !== null) seekWall(w, false);
  };
  const openAlign = () => {
    pause();
    const first =
      here.find((c) => (c.group ?? "var") === "detector" && players.current[c.path]) ?? here[1] ?? here[0];
    setAlign({ open: true, camera: first?.path ?? "" });
  };

  // ---- the bar ----
  const onScrubStart = () => {
    endReview();
    stepping.current = ranOut.current = false;
    scrub.current = { wasPlaying: wantPlay.current, timer: null };
    for (const p of Object.values(players.current)) p.video.pause();
  };
  const onScrub = (ms: number) => {
    const s = scrub.current;
    if (!s) return;
    if (s.timer) clearTimeout(s.timer);
    const m = masterPlayer();
    const t = m?.timeAt(ms);
    const follows = !!m && t !== null && t !== undefined && m.isBuffered(t);
    if (follows) {
      seekWall(ms, undefined, "settle"); // already downloaded: the picture follows the finger
    } else {
      // not downloaded yet: fetch where the finger rests, not every pixel
      s.timer = setTimeout(() => seekWall(ms), 200);
    }
    // every tile whose own picture does not follow the finger shows its keyframe of the moment under it (the
    // tick changes them at most every tenth of a second; ~20 KB each, kept by the browser); the pictures that
    // follow it -- the moment downloaded on them, the camera the clock follows too -- show their real frames
    for (const path of visiblePaths()) {
      const p = players.current[path];
      if (!p) continue;
      const tp = p.timeAt(ms);
      if (follows && tp !== null && p.isBuffered(tp)) delete previews.current[path];
      else setPreview(path, ms, "drag");
    }
  };
  const onCommit = (ms: number, pauseOnRelease = false) => {
    const s = scrub.current;
    if (s?.timer) clearTimeout(s.timer);
    scrub.current = null;
    seekWall(ms, pauseOnRelease ? false : (s?.wasPlaying ?? wantPlay.current));
    // (the finger had rested there: no second has changed since, and nobody would ask for the 3D or the drawings of this place)
    setListed((n) => n + 1);
  };

  // keyboard: space / K play-pause, J / L ten seconds, arrows one frame
  // (Shift: one second), Home oldest, End newest
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || document.querySelector("dialog[open]") || sheet) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const k = e.key.toLowerCase();
      if (k === "m") markNow();
      else if (k === "o") toggleReview("loop");
      else if (k === "r") toggleReview("rock");
      else if (k === "s") {
        // or the key lands in the label field that just opened
        e.preventDefault();
        openSave();
      }
      else if (k === "p" || k === "n") {
        const q = (k === "p" ? prevPoint : nextPoint)(barPoints, currentWall());
        if (q) goToPoint(q);
      } else if (k === "c") {
        const w = currentWall();
        const c = contactFor(barCalls, barPoints[pointAt(barPoints, w)] ?? null, w);
        if (c) goToContact(c);
      }
      else if (k === "[") shiftMark(-1);
      else if (k === "]") shiftMark(1);
      else if (k === "f") {
        // full screen: the focused camera, else the first one on screen
        const target = fullCam ?? (cams.some((c) => c.path === focusRef.current) ? focusRef.current : visiblePaths()[0]);
        if (target) toggleFull(target);
      } else if (fullCam !== null && (k === "," || k === ".")) switchFull(k === "," ? -1 : 1);
      else if (e.key === "Escape" && callList) {
        setCallList(false);
      } else if (e.key === "Escape" && review.current) {
        endReview();
        pause();
      } else if (e.key === "Escape" && fullCam !== null) {
        leaveFull();
      } else if (e.code === "Space" || k === "k") {
        e.preventDefault();
        togglePlay();
      } else if (k === "j") nudge(-10);
      else if (k === "l") nudge(10);
      else if (e.key === "ArrowLeft") {
        e.preventDefault();
        if (e.shiftKey) nudge(-1);
        else step(-1);
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        if (e.shiftKey) nudge(1);
        else step(1);
      } else if (e.key === "Home") {
        const f = limits().from;
        if (f !== null) seekWall(f);
      } else if (e.key === "End") goLive();
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  });

  // a background tab stops downloading, its playlists too; coming back resumes where it was (a camera waiting
  // for the leading one stays stopped: the tick lets it go at the moment on screen, resuming it here fetched its
  // old position; a hidden camera goes back to reloading its playlist only) and asks for the state at once (the
  // poll skips background tabs)
  useEffect(() => {
    const h = () => {
      for (const cam of cams) {
        const p = players.current[cam.path];
        if (!p) continue;
        if (document.hidden) {
          p.setLoading(false);
          p.video.pause();
        } else if (!shownIn(focusRef.current, cam)) p.park();
        else if (!held.current[cam.path]) p.setLoading(true);
      }
      if (document.hidden) return;
      void refreshInfo();
      setListed((n) => n + 1); // (what this place needs was not asked for while nobody saw it)
    };
    document.addEventListener("visibilitychange", h);
    return () => document.removeEventListener("visibilitychange", h);
  }, [cams, refreshInfo]);

  // ---- save the moment ----
  /** Opens the save sheet on the selected incident, or on the moment on
   *  screen; that moment is kept while the sheet is open. */
  const openSave = () => {
    const w = activeMark ?? currentWall();
    if (w === null || save.status === "saving") return;
    if (save.status === "error") setSave({ status: "idle" });
    asked.current = null;
    // (an incident somebody marked is what he means; and a link can name more seconds than one may save here)
    const s = stretch.current;
    const offered = s && activeMark === null && inStretch(s, w) && s.to - s.from <= CLIP_MAX_MS ? s : null;
    setSheet({ center: w, incident: activeMark !== null, stretch: offered });
  };
  /** One sheet is one clip: an answer can be lost on the way, and then the browser sends the question again, or the person
   *  does. The same choice is the same question, word for word, with the same number in it, and the server answers with
   *  the clip it has made already (lib/clips.ts saveOnce). */
  const questionOf = (label: string, len: ClipLength, w: number) => {
    const choice = JSON.stringify([label, len, w]);
    if (asked.current?.choice === choice) return asked.current.body;
    const until = limits().until ?? w + len.after;
    const startMs = w - len.before;
    const durationSec = Math.max(2, Math.min((len.before + len.after) / 1000, (until - startMs) / 1000));
    // (not randomUUID: it is there on https only, and in the club the page is plain http)
    const number = Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, "0")).join("");
    const body = JSON.stringify({ courtSlug: court.slug, start: new Date(startMs).toISOString(), durationSec, label, at: new Date(w).toISOString(), save: number });
    asked.current = { choice, body };
    return body;
  };
  const saveMoment = async (label: string, len: ClipLength, center = sheet?.center) => {
    if (center === undefined || save.status === "saving") return;
    const body = questionOf(label, len, center);
    setSave({ status: "saving" });
    setCopied(false);
    try {
      // (a line that is there and says nothing: half a minute, and he may press again)
      const res = await fetch("/api/clips", { method: "POST", headers: { "Content-Type": "application/json" }, body, signal: AbortSignal.timeout?.(30_000) });
      const data = (await res.json()) as { clip?: SerializedClip; share?: ClipShare; error?: string };
      if (!res.ok || !data.clip) throw new Error(data.error ?? res.statusText);
      setSave({ status: "done", clip: data.clip, share: data.share });
      setSheet(null);
      setFlashKey((k) => k + 1);
    } catch (e) {
      setSave({ status: "error", msg: whyFailed(e) });
    }
  };
  useEffect(() => {
    if (!hole) return;
    const t = setTimeout(() => setHole(null), HOLE_SHOWN_MS);
    return () => clearTimeout(t);
  }, [hole]);

  // the note about a saved clip goes by itself (it lay over the picture until somebody closed it), not under a finger that has just copied the link
  const savedNote = save.status === "done" && !save.share && !easy;
  useEffect(() => {
    if (!savedNote) return;
    const t = setTimeout(() => setSave((s) => (s.status === "done" ? { status: "idle" } : s)), SAVED_SHOWN_MS);
    return () => clearTimeout(t);
  }, [savedNote, copied]);

  const copyShare = async () => {
    if (!save.clip) return;
    const url = `${shareBase ?? window.location.origin}/share/${save.clip.shareToken}`;
    if (await copyText(url)) setCopied(true);
    else window.prompt(T("clip.copyPrompt"), url);
  };

  // the interval tick, the players' callbacks and the mount effects call the latest actions
  useEffect(() => {
    act.current = { seekWall, setFocus, showStinger, onFragLoaded, onFrame, leaveContactSpeed };
  });

  type FsDoc = Document & { webkitFullscreenElement?: Element | null; webkitExitFullscreen?: () => Promise<void> | void };
  type FsEl = HTMLElement & { webkitRequestFullscreen?: () => Promise<void> | void };
  const leaveFull = () => {
    const doc = document as FsDoc;
    if (!screen && (doc.fullscreenElement ?? doc.webkitFullscreenElement)) void (doc.exitFullscreen ?? doc.webkitExitFullscreen)?.call(doc);
    setFullCam(null);
    const back = focusBeforeFull.current;
    focusBeforeFull.current = null;
    if (back !== null && focusRef.current !== back) setFocus(back);
  };
  leaveFullRef.current = leaveFull;
  /** One camera over the whole console, every control kept. The camera is focused too, so the hidden ones
   *  stop downloading while it is maximized (the bandwidth goes to the picture being judged). */
  const toggleFull = (path: string) => {
    const doc = document as FsDoc;
    // (on the court's touch screen the whole page is in the browser's full screen, screen-bar.tsx: no camera is by that)
    const inFs = screen ? null : (doc.fullscreenElement ?? doc.webkitFullscreenElement ?? null);
    if (fullCam !== null || inFs) {
      leaveFull();
      return;
    }
    // (the court's touch screen keeps its bar with the way back to the game: the camera fills the page under it)
    const el = screen ? null : (consoleRef.current as FsEl | null);
    focusBeforeFull.current = focusRef.current;
    setFullCam(path);
    if (focusRef.current !== path) setFocus(path);
    const req = el?.requestFullscreen ?? el?.webkitRequestFullscreen;
    if (el && req) {
      try {
        const full = Promise.resolve(req.call(el));
        layOnItsSide(full);
        void full.catch(() => {});
      } catch {
        // no element full screen here (an iPhone): the console covers the page instead
      }
    }
  };
  /** In full screen: the next / previous camera, on the same moment. */
  const switchFull = (dir: -1 | 1) => {
    const list = cams.filter((c) => isHere(c, infoRef.current)).map((c) => c.path);
    if (fullCam === null || list.length < 2) return;
    const i = list.indexOf(fullCam);
    const next = list[(i + dir + list.length) % list.length];
    setFullCam(next);
    setFocus(next);
  };
  // leaving the browser's full screen (Esc, the system gesture) leaves ours too
  useEffect(() => {
    const h = () => {
      const doc = document as FsDoc;
      if (!(doc.fullscreenElement ?? doc.webkitFullscreenElement)) leaveFullRef.current();
    };
    document.addEventListener("fullscreenchange", h);
    document.addEventListener("webkitfullscreenchange", h);
    return () => {
      document.removeEventListener("fullscreenchange", h);
      document.removeEventListener("webkitfullscreenchange", h);
    };
  }, []);

  const closeSheet = () => {
    setSheet(null);
    if (save.status === "error") setSave({ status: "idle" });
  };
  const closeModel = () => {
    setModelOpen(false);
    if (!overlays.drawings) tracker.clear();
    // (the players' keys have no list of cameras: closed, it is as it was before)
    const b = before3d.current;
    before3d.current = null;
    if (!b?.was) return;
    if (fullCam !== null) focusBeforeFull.current = b.was; // (one picture is in full: when it is small again)
    else if (focusNow === b.shows) setFocus(b.was);
  };
  /** Out of the 3D by another button: what is still being made is wanted no more, unless Drawings is on. */
  const leaveModel = () => {
    before3d.current = null;
    setModelOpen(false);
    if (modelOpen && (tracker.busy || tracker.message) && !overlays.drawings) tracker.clear();
  };
  // the score of the game that is on, with its sheet, and the "Go to time" window: here and not where their buttons stand, which change their place or
  // go away when the phone is turned
  const score = useScoreSheet({ court: court.slug, variant: "replay", moment: ui.wall, old: ui.old });
  const [justBegan, setJustBegan] = useState(false);
  // (whether a game has just begun is heard a moment after the page is there: no alarm before that)
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setSettled(true), 2000);
    return () => clearTimeout(t);
  }, []);
  useEffect(() => {
    // (a game without line cameras brings no pictures of its own)
    const left = score.began === null || score.plain ? 0 : score.began + JUST_BEGAN_MS - serverNow();
    const ids = [setTimeout(() => setJustBegan(left > 0), 0), ...(left > 0 ? [setTimeout(() => setJustBegan(false), left)] : [])];
    return () => ids.forEach(clearTimeout);
  }, [score.began, score.plain, serverNow]);
  const [goingTo, setGoingTo] = useState(false);
  /** When (on the court clock) somebody drew on the picture: a clip saved round it is without the drawing, and says so. */
  const [inkedAt, setInkedAt] = useState<number | null>(null);
  // the phone's Back: out of what lies over the pictures (the calls, the list of cameras, the score, the save sheet, the code of the
  // saved clip), out of full screen and out of 3D, and only then out of the page
  useBackCloses([
    { open: modelOpen, close: closeModel },
    { open: fullCam !== null, close: leaveFull },
    { open: callList, close: () => setCallList(false) },
    { open: pick.open && fullCam === null, close: pick.close },
    { open: score.open, close: score.close },
    { open: goingTo, close: () => setGoingTo(false) },
    { open: sheet !== null, close: closeSheet },
    { open: save.status === "done" && (!!save.share || easy), close: () => setSave({ status: "idle" }) },
  ], cams.map((c) => c.path).join());
  // (from what was published last, not from this render's `ui`: the address asks once a second)
  useMomentInAddress(() => (uiRef.current.wall === null ? null : { wall: uiRef.current.wall, playing: uiRef.current.playing, live: uiRef.current.live && darkSince === null }));

  const wall = ui.wall;
  const ready = wall !== null;
  const anyRecording = Object.values(info).some((c) => c.segments > 0);
  // incidents that fell out of the four-hour buffer are dropped from view
  const shownMarks = ui.from !== null ? marks.filter((x) => x >= (ui.from as number)) : marks;
  const markIndex = activeMark !== null ? shownMarks.indexOf(activeMark) : -1;
  // the court PC's calls and points on the court clock (each mark's camera + its Align offset), those inside
  // the buffer for the bar and the points strip
  const { barCalls, barPoints, barEvents } = useMemo(() => {
    const off = (cam: string) => drafts.current[cam] ?? info[cam]?.offsetMs ?? 0;
    const calls: CourtCall[] = [];
    const points: CourtPoint[] = [];
    for (const g of markGames) {
      const callAt = new Map<string, number>();
      for (const m of g.marks) {
        if (m.type !== "call") continue;
        const at = m.t + off(m.cam);
        callAt.set(m.key, at);
        calls.push({ ...m, at, run:g.run, sideName: sideLabel(g, m.side, T) });
      }
      for (const m of g.marks) {
        if (m.type !== "point") continue;
        const at = m.t + off(m.cam);
        const contact = m.key ? (callAt.get(m.key) ?? null) : null;
        points.push({ ...m, at, contact, start: (contact ?? at - 6000) - LEAD_MS, sideName: sideLabel(g, m.side, T), run: g.run });
      }
    }
    const inBuf = (t: number) => ui.from === null || ui.until === null || (t >= ui.from && t <= ui.until);
    const bc = calls.filter((c) => inBuf(c.at)).sort((a, b) => a.at - b.at);
    const bp = points.filter((p) => inBuf(p.at)).sort((a, b) => a.at - b.at);
    const ev: { t: number; kind: "in" | "out" | "point" }[] = [
      ...bc.map((c) => ({ t: c.at, kind: c.call === "IN" ? ("in" as const) : ("out" as const) })),
      ...bp.map((p) => ({ t: p.at, kind: "point" as const })),
    ];
    return { barCalls: bc, barPoints: bp, barEvents: ev };
    // drafts is a ref: draftTick is its change signal
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [markGames, info, draftTick, ui.from, ui.until, T]);
  const verdictNow = verdictAt(barCalls, wall);
  const reviewWindow: [number, number] | null = reviewUi
    ? [reviewUi.mark - REVIEW_BEFORE_MS, reviewUi.mark + REVIEW_AFTER_MS]
    : null;

  const here = cams.filter((c) => isHere(c, info));
  const groups = [...new Set(here.map((c) => c.group ?? "var"))];
  const detectorHere = here.filter((c) => (c.group ?? "var") === "detector");
  // a camera with the court PC's drawings: a fixed layer, or minutes of moving ones
  const overlayOf = (path: string) => {
    const a = overlayAvail[path];
    return a && (a.static || a.first !== null) ? a : undefined;
  };
  const overlayHere = (choice ?? here).some((c) => overlayOf(c.path));
  // a focused camera that is no longer in the buffer: show everything instead
  const focusNow = here.some((c) => shownIn(focus, c)) ? focus : "all";
  const shownCams = here.filter((c) => shownIn(focusNow, c));
  const darkSince = noPictureSince(shownCams.map((c) => info[c.path]));
  const atLive = darkSince === null && ui.playing && wall !== null && ui.live;
  const badge = reviewMode ? T("rc.badgeReview") : atLive ? T("c.live") : T("c.replay");
  const fullShown = fullCam !== null && shownCams.some((c) => c.path === fullCam);
  const gridClass = gridFor(fullShown ? 1 : shownCams.length);
  // (the players' keys: the two that show the court as large as they can be, the line cameras small on them; easy-deck.css [data-inset])
  // (not while neither of the two has a picture: then the line cameras are all there is of the game)
  const courtGone = shownCams.filter((c) => c.group !== "detector").every((c) => showsNothing(ui.tiles[c.path], info[c.path]?.ranges, wall));
  const spots = easy && !modelOpen && !fullShown && !courtGone ? spotsOf(shownCams, markGames) : null;

  // ---- why nothing is drawn: a line under the top strip while a switch is on and the moment on screen has
  // nothing to draw (2026-12-07: "I clicked and nothing happened"), with the one tap that fixes it ----
  type Note = { key: string; text: string; action?: { label: string; run: () => void } };
  const overlayNote = ((): Note | null => {
    if (!overlays.drawings && !overlays.analytics) return null;
    const withOv = here.filter((c) => overlayOf(c.path));
    if (!withOv.length) {
      // outside the club: they can be on a camera that is not one of the two chosen
      const other = choice?.filter((c) => overlayOf(c.path)) ?? [];
      const det = other.find((c) => c.group === "detector");
      if (det) return { key: "focus", text: T("rc.note.focusDet"), action: { label: T("rc.note.showDet"), run: () => pickCamera(det.path) } };
      return other.length ? { key: "focus", text: T("rc.note.focusNone") } : null;
    }
    const shownOv = shownCams.filter((c) => overlayOf(c.path));
    if (!shownOv.length) {
      const det = withOv.some((c) => (c.group ?? "var") === "detector");
      return {
        key: "focus",
        text: det ? T("rc.note.focusDet") : T("rc.note.focusNone"),
        action: {
          label: det ? T("rc.note.showDet") : T("rc.note.showAll"),
          run: () => setFocus(det && groups.length > 1 ? "group:detector" : "all"),
        },
      };
    }
    if (wall === null) return null;
    // the stretches with the ball, the calls, the people or the card, on the court clock
    const spans = shownOv
      .flatMap((c) => {
        const off = info[c.path]?.offsetMs ?? 0;
        return (overlayOf(c.path)?.spans ?? []).map(([a, b]) => [a + off, b + off] as [number, number]);
      })
      .sort((a, b) => a[0] - b[0]);
    const staticOnScreen = shownOv.some((c) => overlayOf(c.path)?.static);
    const analyticsOnly = overlays.analytics && !overlays.drawings;
    const inSpan = spans.some(([a, b]) => wall >= a - 2000 && wall <= b + 2000);
    if (inSpan) {
      // the high-speed cameras' analytics is the last call: before the first call of a stretch it is empty
      if (analyticsOnly && shownOv.every((c) => overlayOf(c.path)?.kind === "detector")) {
        return {
          key: "detector-analytics",
          text: T("rc.note.detAnalytics"),
          action: { label: T("rc.note.turnOn"), run: () => toggleOverlay("drawings") },
        };
      }
      return null;
    }
    if (!spans.length) {
      if (!analyticsOnly && staticOnScreen) return null; // the wall and the box are drawn: something to see
      return { key: "none", text: T("rc.note.none") };
    }
    const next = spans.find(([a]) => a > wall) ?? spans[spans.length - 1];
    const where =
      spans.length === 1
        ? T("rc.note.whereOne", { a: fmtClock(spans[0][0]), b: fmtClock(spans[0][1]) })
        : T("rc.note.whereMany", { n: spans.length, a: fmtClock(spans[0][0]), b: fmtClock(spans[spans.length - 1][1]) });
    return {
      key: `away|${spans.length}`,
      text: `${!analyticsOnly && staticOnScreen ? T("rc.note.onlyStatic") : T("rc.note.nothingNow")} ${where}`,
      action: { label: T("rc.note.goTo", { clock: fmtClock(next[0]) }), run: () => seekWall(Math.max(next[0] - 1000, ui.from ?? next[0]), true) },
    };
  })();
  // (draftTick changes with every Align nudge, so these numbers re-render)
  const alignFps = shownFps(align.camera);
  const alignOff = align.camera && draftTick >= 0 ? currentOffset(align.camera) : 0;
  const alignUnsaved = align.camera ? drafts.current[align.camera] !== undefined : false;
  const nearestCall = barCalls.reduce<CourtCall|undefined>((best,c)=>
    wall!==null && (!best || Math.abs(c.at-wall)<Math.abs(best.at-wall)) ? c : best, undefined);
  const currentCall = nearestCall && wall!==null && wall>=nearestCall.at-4000 && wall<=nearestCall.at+1500 ? nearestCall : undefined;
  const activeGame = markGames.map(g=>({g,start:g.start ? g.start.t+currentOffset(g.start.cam) : g.marks[0]?.t}))
    .filter(x=>x.start!=null && wall!==null && x.start<=wall+300).sort((a,b)=>b.start-a.start)[0];
  const gameStart = activeGame?.g.start ? Math.max(ui.from??0,activeGame.start) : ui.from;
  const gamePoints = activeGame ? barPoints.filter(p=>p.run===activeGame.g.run) : barPoints;
  const single = shownCams.length===1;
  // paused on a contact: the verdict in the black bar beside the one picture, else in the point strip -- never over
  // the video where the ball landed (UX C044)
  const verdictPaused = !!verdictNow && !ui.playing && !modelOpen;
  const barCam = verdictPaused && !overlays.drawings && single && !detail ? shownCams[0]?.path : undefined;
  const sideBar = useSideBar(barCam, tileRefs, videoRefs);
  const verdictWords = verdictNow ? verdictText(verdictNow, labelOf, T) : null;
  const verdictBody = verdictNow && verdictWords && (
    <>
      <span className="verdict-label">{T("rc.verdict")}</span>
      <span className="verdict-row">
        <span className={`verdict-call display ${verdictNow.call === "IN" ? "is-in" : "is-out"}`}>{verdictNow.call}</span>
        <span className="verdict-text">
          <b>{verdictWords.head.slice(verdictNow.call.length + 3)}</b>
          <span>{verdictWords.how}</span>
        </span>
      </span>
    </>
  );
  const colorSeen = shownCams.some(c=>c.group!=="detector" && info[c.path]?.segments);
  const view = tracker.review;
  const flightTime = view && wall!=null ? Number(view.call.key.split(":").at(-1))+(wall-view.call.at)/1000 : null;
  const visibleFlight = view && flightTime!=null && flightTime>=view.scene.t0 && flightTime<=view.scene.t1;
  const choose = (f:string,zoom=false) => {
    if(fullShown)leaveFull();
    leaveModel(); setStats(false); setDetail(zoom);setCallList(false);setDrawnOpen(false);
    setFocus(f);
  };
  /** One camera, one picture: "all of them", "one of them" and a list to choose from say nothing then. */
  const many = here.length > 1;
  // the moment on screen as a 3D target (no call needed): on the court's club camera's recording clock
  // (the one the court computer's 3D takes its time from, once it has said which that is: the other one's pictures can come to us seconds late)
  const steady = view?.scene.clock ?? tracker.clocks[court.slug];
  const clubCams = (choice??here).filter(c=>c.group!=="detector");
  const clubCam = clubCams.find(c=>!!steady && drawnOn(c.path)===steady) ?? clubCams[0];
  const momentNow = () => wall!==null && clubCam ? momentOf(court.slug,wall,currentOffset(clubCam.path)) : undefined;
  // the 3D is on the page (full screen shows the picture alone, and the 3D again after it)
  const paneOn = modelOpen && !fullShown;
  useGrowing(view, paneOn || overlays.drawings, tracker.grew);
  /** A whole analysed game's drawings are on this camera at the moment on screen. */
  const gameDrawnOn = (path: string) => wall !== null && (overlayOf(path)?.spans ?? []).some(([a, b]) => {
    const t = wall - (info[path]?.offsetMs ?? 0);
    return t >= a - 2000 && t <= b + 2000;
  });
  const gameDrawn = shownCams.some((c) => gameDrawnOn(c.path));
  /** The camera beside the 3D: the one whose time the 3D has, else the first. (One that has this moment: beside the 3D it leads, and one with a hole here took the
   *  page to its next picture, 21 s later.) */
  const beside = () => {
    const all = [...(clubCam ? [clubCam] : []),...here].filter(c=>c.group!=="detector" && here.includes(c) && info[c.path]?.segments);
    const has = (c:CameraConfig) => { const p = players.current[c.path]; return !!p && wall!==null && followerTime(p,wall)!==null; };
    return all.find(has)??all[0]??shownCams.find(c=>info[c.path]?.segments)??shownCams[0];
  };
  /** 3D was tapped (`anew`: what stands on the page is none, or another one). What plays waits for its first seconds, and then both play on from there; what
   *  stands stays at its moment. */
  const open3d = (c:Target|undefined=currentCall??(visibleFlight && isMoment(view.call) ? view.call : momentNow()),anew=!modelOpen) => {
    if(!c){setCallList(true);setStats(false);return;}
    if(anew || !isMoment(c))tracker.tapped(court.slug);
    if(fullShown)leaveFull();
    const plays = wantPlay.current;
    endReview();if(!plays)pause();setCallList(false);setDrawnOpen(false);setStats(false);
    setDetail(false);setAiming(false);setModelOpen(true);
    // (in the whole deck one camera alone is somebody's own choice, and it stays)
    const cam = easy || !many || shownCams.length!==1 ? beside() : undefined;
    if(cam){
      if(!modelOpen)before3d.current={shows:cam.path,was:easy ? "all" : null};
      setFocus(cam.path);
    }
    if(!isMoment(c)){void tracker.request(c,true);return;}
    const now = momentNow();
    if(now)tracker.follow(now,{playing:plays,rate,wanted:true,again:true});
  };
  // (whose time it is, is known with the court computer's first answer: the picture that the page chose itself gives way to that camera's)
  const turnToSteady = useEffectEvent(() => {
    const b = before3d.current, cam = b && focusNow===b.shows ? beside() : undefined;
    if(!b || !cam || cam.path===b.shows)return;
    b.shows = cam.path;
    setFocus(cam.path);
  });
  useEffect(() => { if(paneOn && steady)turnToSteady(); },[paneOn,steady]);
  const drawings = () => {
    if(overlays.drawings){
      setOverlays({drawings:false,analytics:false});
      if(!modelOpen)tracker.clear();
      return;
    }
    setOverlays({drawings:true,analytics:true});
    setNoteClosed(null);
    if(!colorSeen || visibleFlight || tracker.busy || paneOn)return;
    if(currentCall && !runs){void tracker.request(currentCall,false);return;}
    const now = momentNow();
    if(now && drawnAlready(now.at)===false)tracker.follow(now,{playing:runs,rate,wanted:true,again:true});
  };
  /** A moment without a call, on cameras that have no whole game's drawings there (a court without line cameras never has):
   *  the court computer draws the seconds round it from the club cameras, the same as for the 3D (2026-12-25, the founder:
   *  "I don't see the drawings"). Whether there are any (null: the list is on its way; asked again every minute). */
  const drawnAlready = (at: number): boolean | null => {
    const list = drawnList.current;
    if (!list || list.until < Date.now()) {
      drawnList.current = { has: list?.has ?? null, until: Date.now() + 60000 };
      void fetch(`/api/overlay/available?court=${encodeURIComponent(court.slug)}`, { cache: "no-store" })
        .then(async (res) => (res.ok ? ((await res.json()) as { cameras?: Record<string, OverlayAvailability> }).cameras : null) ?? {})
        .catch(() => ({}))      // (asking the court computer says what is wrong)
        .then((has: Record<string, OverlayAvailability>) => { drawnList.current = { has, until: Date.now() + 60000 }; setListed((n) => n + 1); });
    }
    const has = drawnList.current?.has;
    return has ? shownCams.some(c => (has[c.path]?.spans ?? []).some(([a,b]) => {
      const t = at - (info[c.path]?.offsetMs ?? 0);
      return t >= a-2000 && t <= b+2000;
    })) : null;
  };
  // The 3D and the drawings follow the picture (2026-12-29, the founder: "it should start drawing without stopping and loading again"): with one
  // of them on, what shows this moment is on the picture and the next seconds are asked for before it gets there; with neither, the court
  // computer makes them when it has room, in case somebody taps. (A call's own 3D stays as long as the picture is inside it: useCallReview.)
  const drawWanted = paneOn || (overlays.drawings && !gameDrawn);
  const follows = (colorSeen || paneOn) && wall !== null && (drawWanted || !(currentCall || overlays.drawings));
  // (also while it stands still for a moment, for a jump or for its 3D: it is a picture that plays)
  const runs = !ui.stands;
  const followFrom = !follows ? null : runs ? -Math.floor(wall / FOLLOW_MS) : Math.round(wall / 100);
  const followNow = useEffectEvent(() => {
    const now = momentNow();
    if (!now || document.hidden || scrub.current) return;
    if (!drawWanted && performance.now() - lastTouch.current > TOUCHED_MS) return;
    // (a game's own drawings answer a tap on Drawings, not one on 3D: where nobody has tapped yet the seconds are asked for beside them too)
    const drawn = drawnAlready(now.at);
    if (paneOn || !drawWanted || drawn === false) tracker.follow(now, { playing: wantPlay.current, rate, wanted: drawWanted }); // (as it is now: let go of the line it stands, and the page says so a moment later)
  });
  useEffect(() => {
    if (followFrom === null) return;
    if (followFrom < 0) { followNow(); return; }
    const t = window.setTimeout(followNow, SOON_AFTER_MS);
    return () => window.clearTimeout(t);
  }, [followFrom, drawWanted, rate, listed]);
  // (the 3D itself is made ready wherever one may be tapped, also where nobody asks for other seconds: at a call, or with a game's own drawings on)
  const makeReady = useEffectEvent(() => tracker.soon()), may3d = wall !== null && !!clubCam;
  useEffect(() => { if (may3d) makeReady(); }, [may3d]);
  useEffect(() => {
    drawHold.current = (at) => drawWanted && !!clubCam && tracker.holds(momentOf(court.slug, at, currentOffset(clubCam.path)), rate, paneOn);
  });
  useEffect(() => {
    const touch = () => { lastTouch.current = performance.now(); };
    touch();
    for (const k of ["pointerdown", "keydown"]) window.addEventListener(k, touch, { capture: true, passive: true });
    return () => { for (const k of ["pointerdown", "keydown"]) window.removeEventListener(k, touch, { capture: true }); };
  }, []);
  /** What the drawings of a moment have to say: that they end here (with the one tap that goes on), that the ball was not
   *  found, that one camera only estimates it. */
  const momentNote = ((): Note | null => {
    if(!overlays.drawings || paneOn || gameDrawn || tracker.busy || !view || flightTime===null || !isMoment(view.call))return null;
    const sc = view.scene;
    // (a court's third security camera and up: the court computer draws on the two at the ends)
    if(visibleFlight && !shownCams.some(c=>drawnOn(c.path)))return {
      key: "focus", text: T("rc.note.focusNone"),
      action: here.some(c=>drawnOn(c.path)) ? { label: T("rc.note.showAll"), run: () => setFocus("all") } : undefined,
    };
    // (a playing picture goes on into the next seconds by itself; where it stands, one tap)
    if(!visibleFlight)return tracker.message || runs ? null : {
      key: "drawn-end",
      text: flightTime>sc.t1 ? T("rd.drawnEnd") : T("rd.drawnBefore"),
      action: { label: flightTime>sc.t1 ? T("rd.loadNext") : T("rd.drawHere"), run: () => { const now=momentNow(); if(now)tracker.follow(now,{playing:false,rate,wanted:true,again:true}); } },
    };
    if(!sc.more && !sc.projections?.A?.length && !sc.projections?.B?.length)return { key: "no-ball", text: T("rd.noBall") };
    return sc.club_cams?.length===1 ? { key: "one-cam", text: T("rd.oneCam") } : null;
  })();
  const note = momentNote ?? (overlayHere && !tracker.busy && !visibleFlight ? overlayNote : null);
  // The players' page has no "Draw here" to tap: a picture that stands where nothing is drawn asks for it by itself. (Said there is only what the drawings wait for.)
  const making = overlays.drawings && ((colorSeen && !gameDrawn) || tracker.busy) ? tracker.message || (momentNote?.key === "no-ball" ? momentNote.text : "") : "";
  const drawHere = useEffectEvent(() => momentNote?.action?.run());
  const undrawn = easy && momentNote?.key === "drawn-end" && wall !== null ? Math.round(wall / 100) : null;
  useEffect(() => {
    if (undrawn === null) return;
    const t = window.setTimeout(drawHere, 2 * SOON_AFTER_MS);
    return () => window.clearTimeout(t);
  }, [undrawn]);
  /** Outside the club, a tap in the list of cameras: the pictures come back to the plain view, with the ones chosen. */
  const pickCamera = (path: string) => {
    if(fullShown)leaveFull();
    leaveModel();setDetail(false);setAiming(false);setDrawnOpen(false);setCallList(false);
    setAlign(a=>({...a,open:false}));
    pick.tap(path);
  };
  const changeEnd = () => {
    if(here.length)setFocus(here[(here.findIndex(c=>c.path===focusNow)+1)%here.length].path);
  };
  const watchContact = (call:{at:number}) => { endReview();slowAtContact();seekWall(call.at,false);setCallList(false); };
  // the list's first pair: the two ends; with more than two security cameras, the two last chosen on the pictures
  const varHere = here.filter(c=>c.group!=="detector");
  const chosen = comparePick.map(p=>varHere.find(c=>c.path===p)).filter(c=>c!==undefined);
  const varPair = varHere.length>2 ? (chosen.length===2 ? chosen : varHere.slice(0,2)) : varHere;
  const pairs = [varPair,...detectorHere.filter((_,n)=>n%2===0).map((_,n)=>detectorHere.slice(2*n,2*n+2))].filter(a=>a.length>=2);
  const pairKey=(n:number)=>"pair:"+pairs[n].slice(0,2).map(c=>c.path).join(",");
  // while a call is current, "Closer" takes the camera that made it (its tile says so): whoever checks a call looks at
  // the picture the call came from (UX C040). `by` is null when the call has no one deciding camera
  const calledBy = currentCall?.by && here.some(c=>c.path===currentCall.by) ? currentCall.by : null;
  const focusCam = () => calledBy ?? shownCams[0]?.path ?? "all";
  // each half of that pair chooses among all the security cameras, and keeps its side (`half`: 0 / 1, else -1); the
  // other half's camera chosen here = the two change places
  const comparing = varHere.length>2 && !modelOpen && !fullShown && focusNow==="pair:"+varPair.map(c=>c.path).join(",");
  const half = (path:string) => comparing ? varPair.findIndex(c=>c.path===path) : -1;
  const chooseHalf = (at:number,path:string) => {
    const two = varPair.map(c=>c.path);
    if(two[1-at]===path) two[1-at]=two[at];
    two[at]=path;
    setComparePick(two);
    choose("pair:"+two.join(","));
  };
  const modelClock=()=>{const p=masterPlayer();return p?.frameTime!=null?p.wallAt(p.frameTime):p?.wallNow()??null;};
  /** Full screen over the whole page; on the court's touch screen, under its bar. */
  const covers = fullShown && !screen;
  /** The security cameras that recorded nothing: no picture here (isHere), so the list says it, also when it has only one other to offer. */
  const dark = choice || !here.length ? [] : cams.filter((c) => c.group !== "detector" && !here.includes(c));
  /** A phone on its side is turned for the picture: no bar and no strip there (the viewer's own switch stays as he left it),
   *  what stands beside it goes into the top line, and full screen is the picture and the row of buttons. */
  const timeline = !sideways && (scrubVisible || !low);
  const bare = sideways && fullShown;

  // ---- the players' six keys (components/easy-deck.tsx) ----
  const { list: touched, began: gameBegan, over, end: stopped } = useRallies(court.slug, easy, score.played);
  // (a court whose line cameras are here on one day and not on the next: the points of its newest game, and not those of the day before)
  const lastMarked = Math.max(-Infinity, ...markGames.map((g) => (g.start ? g.start.t + currentOffset(g.start.cam) : g.marks[0]?.t) ?? -Infinity));
  const byHand = gameBegan !== null && gameBegan > lastMarked + 60_000;
  const rallies = useMemo<Rally[]>(() => {
    const all = barPoints.length && !byHand ? barPoints.map((p) => ({ key: `${p.run}:${p.n}`, from: p.start, at: p.at, team: p.team, score: plainScore(p.score), ended: p.ended })) : touched;
    return all.filter((r) => (ui.from === null || r.from >= ui.from) && (ui.until === null || r.at <= ui.until + 5000));
  }, [barPoints, byHand, touched, ui.from, ui.until]);
  const againAt = rallyAgain({ chosen: rally, opened, exact: !!opened?.exact, rallies, oldest: ui.from });
  // four points round the one that plays, else the newest four
  const nth = rallies.findIndex((r) => r.key === againAt?.rally?.key);
  const upTo = nth < 0 ? rallies.length : Math.min(rallies.length, Math.max(nth + 2, 4));
  const near = rallies.slice(Math.max(0, upTo - 4), upTo).reverse();
  const playFrom = (from: number, title: Key) => {
    endReview();
    leaveContactSpeed();
    seekWall(from, true);
    showStinger("rc.stReplay", { key: title });
  };
  const again = () => {
    // (at the newest picture "the last rally" is a newer one than the page began with)
    if (atLive && !rally && ui.until !== null && !(rallies.length && !opened?.exact)) {
      const now = { from: ui.until - AGAIN_MS, to: ui.until, exact: false };
      setOpened(now);
      const last = rallies.at(-1);
      return playFrom(last?.from ?? now.from, "ez.again");
    }
    if (againAt) playFrom(againAt.from, rally ? "ez.againThis" : "ez.again");
  };
  // what is likely to be tapped next is fetched while the line is free (lib/replay-ahead.ts)
  const readAhead = useRef<ReadAhead>(null);
  const lookAhead = useEffectEvent(() => {
    const r = (readAhead.current ??= new ReadAhead()), w = currentWall(), m = masterPlayer();
    const shown = [m, ...visiblePaths().map((p) => players.current[p]).filter((p) => p && p !== m)];
    if (jump.current) { const at = jump.current.wall; return r.stop(shown.map((p) => p?.pieceAt(at))); }
    if (!ready || document.hidden || w === null || !m) return;
    const to = [...(againAt ? [againAt.from] : []), w - 10_000, ...(easy ? near.map((x) => x.from) : [])];
    r.next(to.flatMap((at) => shown.flatMap((p) => p?.pieceAt(at) ?? [])), m.loadSec());
  });
  useEffect(() => {
    const t = window.setInterval(lookAhead, AHEAD_LOOK_MS);
    return () => { window.clearInterval(t); readAhead.current?.stop(); };
  }, []);
  const chooseRally = (r: Rally) => {
    setRally(r);
    playFrom(r.from, "ez.againThis");
  };
  /** (Back to all of them: the players' keys cannot choose a camera. After a picture in full, "the whole court" left that one alone on the page for good) */
  const closer = () => {
    setAiming(!detail);
    choose(detail ? "all" : focusCam(), !detail);
  };
  /** One touch: the rally that is on, or the seconds round the picture. */
  const saveNow = () => {
    const w = currentWall();
    if (w === null || save.status === "saving") return;
    if (save.status === "error") setSave({ status: "idle" });
    const r = againAt && w >= againAt.from - 3000 && w <= againAt.to + 12_000 ? againAt : null;
    if (!r) return void saveMoment("", ROUND, w);
    const to = r.to + RALLY_AFTER_MS;
    void saveMoment(rallyName(r.rally, T), { before: r.to - Math.max(r.from, to - CLIP_MAX_MS), after: RALLY_AFTER_MS }, r.to);
  };
  /** The other deck, and what belongs to the one that goes. */
  const deck = (all: boolean) => {
    if (!all) {
      if (review.current) endReview();
      closeModel();
      // (the six keys cannot choose a camera: one that was chosen in the whole deck stayed alone on the page. Nor have they a key for the drawings)
      if (fullCam !== null) focusBeforeFull.current = "all";
      else setFocus("all");
      if (overlays.drawings) { setOverlays({ drawings: false, analytics: false }); tracker.clear(); }
      setWriting(false); setStats(false); setCallList(false); setDrawnOpen(false);
      setAlign((a) => ({ ...a, open: false }));
      if (rateRef.current === 2 || rateRef.current === 0.1) changeRate(1);
    } else if (detail) closer();
    setTools(all);
    if (!screen) HIS.set(DECK_KEY, all ? "all" : "easy");
  };
  /** The pen: one draws on a picture that stands. (It asks for none of the court computer's drawings: until 2 January 2027 it switched them on, and Play
   *  then waited for them.) */
  const pen = () => {
    pause();
    setAiming(false);
    setWriting(!writing);
  };
  /** In the players' row: what makes the picture go or changes what it shows takes the pen away (its layer would keep the next touch on the picture). */
  const unpenned = <A extends unknown[]>(f: (...a: A) => void) => (...a: A) => {
    if (writing) setWriting(false);
    f(...a);
  };
  /** A court whose cameras make calls: only there are "0 calls" a number, the list of them a list, and the statistics something to open. */
  const makesCalls = barCalls.length > 0 || cams.some((c) => c.group === "detector");
  const actions = (
    <div className="rd-actions">
      {/* (in this row and not in one of its own: the picture would pay for it) */}
      {easyHere && !easy && <button className="ez-less" onClick={() => deck(false)} aria-label={T("ez.less")} title={T("ez.less")}><LayoutGrid/><span>{T("ez.simpler")}</span></button>}
      {/* the game's score while the court computer records one on this court, first in the row so a phone shows
          it without scrolling the row (stays on screen beside the 3D pane) */}
      {score.chip}
      {hasCalls && makesCalls && <button aria-pressed={callList} onClick={()=>{setCallList(!callList);setStats(false);setDrawnOpen(false);pick.close();}}><Crosshair/>{T("rc.calls")}</button>}
      {hasCalls && <button aria-pressed={overlays.drawings} onClick={drawings} title={T("rc.drawingsTip")}><Eye/>{T("rc.drawings")}<i/></button>}
      <button aria-pressed={writing} disabled={!ready} onClick={pen}><Pencil/>{writing?T("rc.done"):T("rc.annotate")}</button>
      {colorSeen && overlays.drawings && !visibleFlight && !tracker.busy && barCalls.length>0 &&
        <button onClick={()=>{const c=currentCall??nearestCall;if(c){watchContact(c);void tracker.request(c,modelOpen);}}}>{currentCall?T("rc.trackShot"):T("rc.trackNearest")}</button>}
      {single && here.length>1 && <button className="rd-next" onClick={changeEnd}><ArrowLeftRight/>{T("rc.changeEnd")}</button>}
    </div>
  );

  return (
    <div
      ref={consoleRef}
      // a recording plays: the court's touch screen waits longer before it goes back to the game (components/screen-bar.tsx)
      data-plays={ui.playing && !atLive ? "" : undefined}
      // how many pictures share the page (upright-replay.css: the court's standing screen gives the keys what they leave)
      data-panes={fullShown ? 1 : modelOpen ? "3d" : shownCams.length}
      // (a line camera's picture is higher than a security camera's, 8:5: in full it gets that height, easy-deck.css)
      data-one={fullShown && cams.some((c) => c.path === fullCam && c.group === "detector") ? "line" : undefined}
      // (the players' keys: how many cameras the court has, and whether one of them is looked at closer; easy-deck.css)
      data-cams={here.length}
      data-closer={easy && detail ? "" : undefined}
      data-inset={spots ? "" : undefined}
      // (not known before the scripts run on a phone: the style sheet leaves the deck's place empty until then)
      data-deck={awake || screen ? (easy ? "easy" : "all") : undefined}
      className={`console rd-console ${easy?"rd-easy":""} ${modelOpen?"rd-has-model":""} ${bare?"rd-bare":""} flex flex-col overflow-y-auto select-none ${covers ? "fixed inset-0 z-[60]" : ""}`}
      style={{
        height: covers ? "100dvh" : "calc(100dvh - var(--chrome-top))",
        background: covers ? "var(--bg)" : undefined,
        paddingTop: covers ? "env(safe-area-inset-top)" : undefined,
      }}
    >
      {/* top strip: name, clock and status on one row; on narrow screens the
          camera switch wraps to its own full-width row with equal buttons */}
      <div
        className={`rd-top shrink-0 flex flex-wrap items-center gap-x-2 gap-y-1 px-2 sm:px-3 py-1.5 ${fullShown ? "short:!hidden" : ""}`}
              >
        {/* (a phone needs the room: there the court's name opens the list of the courts) */}
        {!screen && !(phone && courts && courts.length > 1 && !toGame && !fromLive) && <WayBack
          href={toGame ? `${home ?? "/court"}/#/live` : fromLive ? `/courts/${court.slug}/live` : "/courts"}
          className="inline-flex max-sm:flex-col items-center justify-center gap-0.5 max-sm:gap-0 h-11 short:h-9 min-w-11 -ml-1 pr-1.5 max-sm:pr-0 rounded-full text-sm whitespace-nowrap muted hover:!text-[var(--text)]"
          aria-label={toGame ? T("scr.back") : fromLive ? T("rc.backToCameras") : T("c.backToCourts")}
        >
          <ChevronLeft className="icon shrink-0" aria-hidden />
          {/* a phone's header is full (name, clock, camera list): the word goes under the arrow there */}
          <span className="max-sm:text-[10px] max-sm:leading-3">{toGame ? T("nav.game") : fromLive ? T("nav.cameras") : T("nav.courts")}</span>
        </WayBack>}
        <CourtSwitch court={court} page="replay" />
        <span
          data-clock
          className="text-sm sm:text-base font-semibold tabular-nums flex-1 min-w-fit text-right sm:text-left sm:flex-none tracking-tight"
        >
          {wall === null ? "--:--:--" : easy ? fmtClock(wall) : `${fmtClock(wall)}.${centis(wall)}`}
        </span>
        {/* how far behind the newest moment, broadcast style; LIVE at the edge */}
        <span
          className={`pill tabular-nums ${!ui.until ? "pill-bad" : atLive ? "pill-live" : "pill-ok"}`}
          title={ui.until ? T("rc.newest", { clock: fmtClock(ui.until) }) : undefined}
        >
          {ui.until ? (
            atLive ? (
              <>
                <span className="dot live" />
                {T("c.live")}
              </>
            ) : wall !== null ? (
              easy ? agoWords((ui.behind ?? ui.until - wall) + ui.late, T) : fmtBehind((ui.behind ?? ui.until - wall) + ui.late)
            ) : (
              T("rc.until", { clock: fmtClock(ui.until) })
            )
          ) : anyRecording ? (
            T("rc.loadingPill")
          ) : (
            T("rc.noRecording")
          )}
        </span>
        {/* (which cameras, one or two of them: the list beside this. Nearer: on the picture itself. The founder, 29 December 2026.
            Without the 3D there is nothing here that the list has not) */}
        {hasCalls && <div className="rd-tabs" aria-label={T("rc.layout")}>
          {many&&<button aria-pressed={focusNow==="all"&&!modelOpen&&!stats} onClick={()=>choose("all")}><Grid3x2/>{T("rc.allN",{n:here.length})}</button>}
          <button aria-pressed={modelOpen} onClick={()=>{if(modelOpen)closeModel();else open3d();}}><Box/>3D</button>
          {/* (without line cameras it held a heading and a button that did nothing during a game: the score is in the row below,
              the players' figures are on the game's own page. The founder, 29 December 2026) */}
          {makesCalls&&<button aria-pressed={stats} onClick={()=>{leaveModel();setStats(!stats);setCallList(false);}}><Activity/>{T("rc.stats")}</button>}
        </div>}
        {(many || choosing || dark.length > 0) && <div className="rd-extras">
            {choice ? choosing && !fullShown && <CameraButton choice={pick} all={choice.map(called)} onOpen={()=>{setDrawnOpen(false);setCallList(false);}} /> : <select aria-label={T("rc.chooseCamera")} value={many ? focusNow : here[0]?.path} onChange={e=>{choose(e.target.value);e.target.blur();}}>
              {many && <option value="all">{T(here.length>2 ? "rc.allCams" : "rc.bothCams")}</option>}
              {groups.length>1 && groups.map(g=><option key={g} value={"group:"+g}>{g==="var"?T("rc.fullCourt"):T("rc.inOut")}</option>)}
              {/* (two cameras in all: both of them is "All cameras") */}
              {here.length>2 && pairs.map((pair,n)=><option key={pairKey(n)} value={pairKey(n)}>{pair.map(c=>nameOf(c)).join(" + ")}</option>)}
              {here.map(c=><option key={c.path} value={c.path}>{nameOf(c)}</option>)}
              {dark.map(c=><option key={c.path} disabled>{T("rc.camNone", { camera: nameOf(c) })}</option>)}
            </select>}
            {mayAlign && many && <button
              // (under 480 px the header holds the court's name and the labelled back control instead)
              className="seg !text-xs !min-h-8 px-2 whitespace-nowrap max-[479px]:!hidden short:!hidden"
              aria-pressed={align.open}
              onClick={() => (align.open ? setAlign((a) => ({ ...a, open: false })) : openAlign())}
              title={T("rc.alignTip")}
            >
              {T("rc.align")}
            </button>}
          </div>}
        {easy ? score.chip : sideways && actions}
      </div>
      {/* one line at a time: a moment that is not the one asked for, then cameras that give no picture */}
      {missed !== null ? (
        <MomentNote
          text={T(missed.why === "old" ? "rc.tooOld" : missed.why === "gone" ? "rc.gone" : "rc.nothingAt", { clock: fmtClock(missed.at), h: court.retentionHours })}
          then={missed.live && (wall === null || ui.live) ? T("rc.showsLive") : T("rc.thisIs", { clock: fmtClock(wall ?? missed.at) })}
          known={missed.live || (wall !== null && Math.abs(wall - missed.at) >= 1000)} // (until the first picture the clock says the moment asked for)
          onClose={() => setMissed(null)}
        />
      ) : darkSince !== null && wall !== null && darkSince - wall < AT_THE_END_MS ? (
        // (the club's cameras are always on; the line cameras rest between two games. The next game has begun: they are about to come)
        justBegan ? <MomentNote text={T("rc.justBegan")} /> : !settled ? null : shownCams.some((c) => c.group !== "detector") ? <MomentNote bad text={T("rc.camsStopped", { clock: fmtClock(darkSince) })} /> : <MomentNote text={T("rc.noPicture", { clock: fmtClock(darkSince) })} />
      ) : !anyRecording && Object.keys(info).length > 0 && !infoError ? (
        justBegan ? <MomentNote text={T("rc.justBegan")} /> : settled && <MomentNote bad text={T("rc.camsSilent")} />
      ) : null}
      {stats && makesCalls && !bare && <div className="rd-stats">
        <b>{T("rc.matchStats")}</b><span>{T("rc.nPoints",{n:gamePoints.length})}</span>
        <span>{T("rc.nCalls",{n:barCalls.filter(c=>!activeGame||c.run===activeGame.g.run).length})}</span>
        {gamePoints.filter(p=>wall!==null && p.at<=wall).slice(-1).map(p=><span key={p.n}>{T("rc.afterPoint",{n:p.n,score:pointScore(p,T)})}</span>)}
        {screen ? null : activeGame ? <a href={`${courtSite}/#/game/${encodeURIComponent(activeGame.g.run)}`}>{T("rc.report")}</a>:<a href={`${courtSite}/#/games`}>{T("rc.recorded")}</a>}
        <button aria-pressed={overlays.analytics} onClick={()=>toggleOverlay("analytics")}>{T("rc.analytics")}</button>
        {!!detectorHere.length && <button aria-pressed={drawnOpen} onClick={()=>{
          // (it is a video of its own: outside the club the ones under it stand still meanwhile)
          if(outside&&!drawnOpen)pause();
          setDrawnOpen(v=>!v);
        }}>{T("rc.drawnVideo")}</button>}
      </div>}
      {!modelOpen && !easy && tracker.message && <div className="rd-status">
        {tracker.busy ? <FlightWait compact message={tracker.message} step={tracker.said.step}/> : <span role="status">{tracker.message}</span>}
        <button onClick={tracker.clear}>{T("rc.dismiss")}</button>
      </div>}
      {note && !easy && noteClosed !== note.key && !drawnOpen && (
        <div
          className="shrink-0 flex flex-wrap items-center gap-x-2 gap-y-1 px-2 sm:px-3 py-1 text-xs"
          style={{ borderBottom: "1px solid var(--line)", background: "var(--panel)" }}
          role="status"
        >
          <Info className="h-3.5 w-3.5 shrink-0" aria-hidden style={{ color: "var(--accent)" }} />
          {/* (on a phone a long button goes under the words: beside them they were six lines) */}
          <span className="min-w-44 flex-1">{note.text}</span>
          {note.action && (
            <button className="btn-accent !text-xs !min-h-8 px-2 whitespace-nowrap" onClick={note.action.run}>
              {note.action.label}
            </button>
          )}
          <button className="ml-auto !min-h-8 !min-w-8 !px-1.5" aria-label={T("rc.closeNote")} onClick={() => setNoteClosed(note.key)}>
            <X className="icon" aria-hidden />
          </button>
        </div>
      )}

      {/* (signed out: components/session-watch.tsx leads to the sign-in page at once, or says it) */}
      {((infoError && infoError !== "HTTP 401") || engine === null) && (
        <div className="alert shrink-0 text-sm px-3 py-1.5">{T(engine === null ? "rc.noHls" : "rc.recorderDown")}</div>
      )}

      {align.open && (
        <div
          className="shrink-0 flex flex-wrap items-center gap-1.5 px-2 sm:px-3 py-1.5 text-sm"
          style={{ borderBottom: "1px solid var(--line)", background: "var(--panel)" }}
        >
          <span className="text-xs" style={{ color: "var(--muted)" }}>
            {T("rc.alignHelp")}
          </span>
          <select
            aria-label={T("rc.alignCamera")}
            className="!text-xs !min-h-8 px-1 rounded"
            value={align.camera}
            onChange={(e) => {
              const camera = e.target.value;
              setAlign((a) => ({ ...a, camera, msg: undefined }));
              e.target.blur();
            }}
          >
            {here.map((cam) => (
              <option key={cam.path} value={cam.path}>
                {nameOf(cam)}
              </option>
            ))}
          </select>
          {[-1000, -100].map((d) => (
            <button key={d} className="!text-xs !min-h-8 px-2" onClick={() => shiftAlign(d)}>
              {d / 1000} {T("u.s")}
            </button>
          ))}
          <button className="!text-xs !min-h-8 px-2" onClick={() => shiftAlign(-1000 / alignFps)} title={T("rc.frameEarlier")}>
            {T("rc.minusFrame")}
          </button>
          <span className="font-mono text-xs tabular-nums px-1">
            {(alignOff / 1000).toFixed(3)} {T("u.s")}{alignUnsaved ? ` ${T("rc.notSaved")}` : ""}
          </span>
          <button className="!text-xs !min-h-8 px-2" onClick={() => shiftAlign(1000 / alignFps)} title={T("rc.frameLater")}>
            {T("rc.plusFrame")}
          </button>
          {[100, 1000].map((d) => (
            <button key={d} className="!text-xs !min-h-8 px-2" onClick={() => shiftAlign(d)}>
              +{d / 1000} {T("u.s")}
            </button>
          ))}
          <button
            className="btn-brand !text-xs !min-h-8 px-2"
            disabled={!alignUnsaved || align.busy}
            onClick={() => void saveAlign()}
          >
            {align.busy ? T("rc.saving") : T("rc.saveAll")}
          </button>
          <button className="!text-xs !min-h-8 px-2" disabled={!alignUnsaved} onClick={resetAlign}>
            {T("c.undo")}
          </button>
          {align.msg && <span className="text-xs">{align.msg}</span>}
        </div>
      )}

      {/* cameras: grow to fill, but never collapse below a usable height;
          if the controls need more room than the screen has, the page scrolls */}
      {detectorHere.length > 0 && (
        <DrawnPanel
          court={court.slug}
          cams={detectorHere.map(called)}
          open={drawnOpen}
          getWall={currentWall}
          getNewest={() => limits().until}
          onClose={() => setDrawnOpen(false)}
        />
      )}
      <div
        className={`tiles relative flex-1 grid gap-1 p-1 ${modelOpen&&!fullShown?"rd-side":""} ${gridClass} ${drawnOpen && detectorHere.length > 0 ? "hidden" : ""}`}
        style={{ minHeight: "var(--tiles-min)" }}
      >
        {/* broadcast overlays: out of the grid flow (absolute), never in the way of a finger */}
        {stinger && (
          <div key={stinger.key} className="stinger" aria-live="polite">
            <div className="stinger-band stinger-band-2" />
            <div className="stinger-band" />
            <div className="stinger-text">
              <span className="display text-4xl sm:text-6xl">{T(stinger.title, stinger.titleVars)}</span>
              {stinger.sub && (
                <span className="stinger-sub">{typeof stinger.sub === "string" ? stinger.sub : T(stinger.sub.key, stinger.sub.vars)}</span>
              )}
            </div>
          </div>
        )}
        {verdictPaused && !overlays.drawings && (shownMarks.length > 0 || bare) && (
          // the in/out system's call of the contact on screen, while paused there (components/points-strip.tsx): the
          // point strip carries it, docked; this card only where the strip makes way for the incident strip (short
          // screens) or for the picture (full screen on a phone on its side), and the side card (in the tile) only
          // where there is a black bar for it
          <div className="verdict-card verdict-short" role="status" aria-live="polite">
            {verdictBody}
          </div>
        )}
        {flashKey > 0 && <div key={flashKey} className="shutter-flash" aria-hidden />}
        {choice && pick.open && !fullShown && <CameraSheet choice={pick} all={choice.map(called)} at={wall} onTap={pickCamera} />}
        {!pick.open && shownCams.some((c) => cannotShow(c.path)) && <CannotShow all={!modelOpen && shownCams.every((c) => cannotShow(c.path))} />}
        {/* (one sentence at a time: a website that does not answer says so itself, above. At the foot: the note about a saved clip has the
            upper edge until it is closed) */}
        {slow && !infoError && !hole && !pick.open && (
          <SlowLine onKeep={shownCams.length > 1 ? () => pick.only(masterPlayer()?.camera ?? shownCams[0].path) : null} />
        )}
        {hole && (
          <div className="rd-hole" role="status">
            <VideoOff aria-hidden />
            <span>{T("rc.hole", { len: lengthOf(hole.ms, T) }).split(/(\d+)/).map((w, i) => (i % 2 ? <b key={i}>{w}</b> : w))}</span>
          </div>
        )}
        {/* (the picture waits for the drawings of its next seconds. Said over it: a line of its own would make every picture smaller, twice) */}
        {ui.waits && !paneOn && (!tracker.message || (modelOpen && !easy)) && !hole && !slow && !aiming && <div className="rd-hole rd-late" role="status">{T("rd.loadingMore")}</div>}
        {blocked && (
          // the browser will not start the video without a tap (an iPad in Low Power Mode): one tap plays every
          // camera. A button alone, not a cover: the pictures stay visible and zoomable while paused
          <button
            type="button"
            className="btn btn-accent !absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 z-20"
            onClick={play}
          >
            <Play className="icon" aria-hidden fill="currentColor" />
            {T("rc.tapPlay")}
          </button>
        )}
        {fullShown && !screen && <TurnHint />}
        {aiming && detail && easy && <div className="ez-where" role="status">{T("ez.where")}</div>}
        {/* (what the drawings are waiting for, or why there are none: on the picture, so that nothing moves for it. Their own key ends it) */}
        {easy && !aiming && !paneOn && making && !hole && !slow && !(ui.waits && !tracker.message) && <div className="rd-hole rd-late" role="status">{tracker.busy && <Loader2 className="animate-spin" aria-hidden />}{making}</div>}
        {save.status === "done" && save.clip && !save.share && !easy && (
          <div className={`toast glass${(copied && wifiOnly) || save.clip.missing ? " flex-wrap" : ""}`} role="status">
            <span className={club ? "toast-check max-[380px]:hidden!" : "toast-check"}>
              <Check className="h-4 w-4" aria-hidden strokeWidth={3} />
            </span>
            <span className="min-w-0 flex-1">
              {/* (two lines on a phone in Russian: the dots of its Ё stood in the line above) */}
              <span className={club ? "block display text-xl leading-[1.15]" : "block display text-xl leading-none"}>{T("rc.saved")}</span>
              <span className="block text-xs muted truncate">{translateKnown(lang, save.clip.label || "Saved moment")}</span>
            </span>
            {!screen && (
              <>
                <button className="btn-brand !min-h-9 !px-3 text-sm inline-flex items-center gap-1.5" onClick={() => void copyShare()}>
                  {/* (a phone has no room for a picture and a word, or the title runs under this button: the word
                      first, then the tick) */}
                  {copied ? <Check className="icon" aria-hidden /> : <Link2 className={club ? "icon max-[420px]:hidden" : "icon"} aria-hidden />}
                  {copied && club ? <span className="max-[420px]:sr-only">{T("rc.copied")}</span> : copied ? T("rc.copied") : T("rc.link")}
                </button>
                <a href={`/clips/${save.clip.id}`} className="btn btn-ghost !min-h-9 !px-3 text-sm">
                  {T("c.open")}
                </a>
              </>
            )}
            <button className="!min-h-9 !px-2" aria-label={T("c.close")} onClick={() => setSave({ status: "idle" })}>
              <X className="icon" aria-hidden />
            </button>
            <ClipMissing clip={save.clip} brief className="basis-full pl-10 text-sm max-[380px]:pl-0" />
            {copied && wifiOnly && <span className="basis-full pl-10 text-xs max-[380px]:pl-0">{T("clip.wifi")}</span>}
          </div>
        )}
        {save.status === "error" && screen && !sheet && (
          // (the line under the controls is small, and a player at the court's screen does not look there)
          <div className="toast glass" role="alert">
            <span className="toast-check toast-bad">
              <TriangleAlert className="h-4 w-4" aria-hidden strokeWidth={2.5} />
            </span>
            <span className="min-w-0 flex-1 text-lg leading-snug">{T("rc.couldNotSave", { msg: afterColon(lang, save.msg ?? "") })}</span>
            <button className="!min-h-9 !px-2" aria-label={T("c.close")} onClick={() => setSave({ status: "idle" })}>
              <X className="icon" aria-hidden />
            </button>
          </div>
        )}
        {cams.map((cam) => {
          const said: Tile = ui.tiles[cam.path] ?? { kind: "loading" };
          const t: Tile = justBegan && said.kind === "none" ? { kind: "loading" } : said;
          // its keyframe preview, and whether that run's thumbnail has loaded (until then: see-through, no badge)
          const pv = t.preview;
          const previewOn = !!pv && thumbOn[cam.path] === pv.id;
          const isFull = fullCam === cam.path;
          const shown = shownIn(focusNow, cam) && isHere(cam, info);
          const ov = shown ? overlayOf(cam.path) : undefined;
          const spot = spots?.get(cam.path);
          const getPlayer = () => players.current[cam.path];
          return (
            <div
              key={cam.path}
              ref={(el) => {
                tileRefs.current[cam.path] = el;
              }}
              data-half={spot?.half}
              data-small={spot?.small}
              data-two={spot?.two ? "" : undefined}
              className={`tile relative min-h-0 rounded-lg overflow-hidden ${shown && (!fullShown || isFull) ? "" : "hidden"}`}
              style={{ background: "#000", border: isFull || easy ? "none" : "1px solid var(--line)", order: half(cam.path) === 1 ? 1 : undefined }}
            >
              <ZoomPan className="w-full h-full" skip={nudge} detail={shown && detail} aim={easy && detail ? () => setAiming(false) : undefined} label={nameOf(cam)}>
                {/* the player attaches the stream itself (hls.js or the
                    browser's HLS); React never sets src */}
                <video
                  ref={(el) => {
                    videoRefs.current[cam.path] = el;
                  }}
                  muted
                  playsInline
                  preload="auto"
                  disableRemotePlayback
                  // (Firefox lays its button for it over the picture and over the page's own buttons)
                  disablePictureInPicture
                  className="w-full h-full object-contain"
                />
                {/* the 120 fps view over a maximized detector camera (the court PC's own recording, every frame) */}
                {isFull && hifpsOn && cam.group === "detector" && (
                  <HiFpsLayer
                    court={court.slug}
                    camera={cam.path}
                    getPlayer={getPlayer}
                    onStatus={(st) => setHifps(st.mode === "idle" ? null : { path: cam.path, status: st })}
                  />
                )}
                {/* Drawings: inside the zoomed element, so they move with the picture */}
                {ov && overlays.drawings && <OverlayCanvas camera={cam.path} layer="scene" getPlayer={getPlayer} avail={ov} />}
                {shown && !previewOn && drawnOn(cam.path) && overlays.drawings && visibleFlight && view &&
                  !(isMoment(view.call) && gameDrawnOn(cam.path)) &&
                  <Flight review={view} path={cam.path} player={getPlayer} frames={!gameDrawnOn(cam.path)} lines={!ov}/>}
                {wall!==null && <Ink wall={wall} fps={shownFps(cam.path)} enabled={writing} visible={shown && !previewOn} onDrawn={() => setInkedAt(wall)}/>}
                {/* the keyframe of the moment this camera is loading (a jump, the opening, a camera shown again, the
                    bar under a finger), over its old picture -- of another moment -- and the drawings: zoomed with
                    the picture, see-through until it has loaded, gone the moment the camera shows its own frame
                    there, never during frame steps (seekWall). Marked "Preview" (the badge below) */}
                {pv && (
                  // eslint-disable-next-line @next/next/no-img-element -- a session-checked thumbnail from our API, sized by the tile like the video
                  <img
                    key={pv.id}
                    src={pv.url}
                    alt=""
                    aria-hidden
                    draggable={false}
                    decoding="async"
                    data-preview={previewOn ? "shown" : "loading"}
                    className={`absolute inset-0 w-full h-full object-contain pointer-events-none ${previewOn ? "bg-black" : "opacity-0"}`}
                    onLoad={() => thumbLoaded(cam.path, pv.id)}
                    onError={() => thumbFailed(cam.path)}
                  />
                )}
              </ZoomPan>
              {/* Analytics: the tile's corner, not zoomed (not over a preview: it is of the frame under it) */}
              {ov && overlays.analytics && !previewOn && !easy && <OverlayCanvas camera={cam.path} layer="hud" getPlayer={getPlayer} avail={ov} />}
              {isFull && here.length > 1 ? (
                // full screen: the other angles one tap away, on the same moment (, and . on a keyboard)
                <div className="absolute left-2 top-2 z-10 flex items-center gap-1">
                  <button className="zoom-btn !px-2" onClick={() => switchFull(-1)} aria-label={T("c.prevCamera")} title={T("c.prevCameraTip")}>
                    <ChevronLeft className="icon" aria-hidden />
                  </button>
                  <div className="tile-label pointer-events-none">
                    {nameOf(cam)}
                    {rateOf(cam, true)}
                  </div>
                  <button className="zoom-btn !px-2" onClick={() => switchFull(1)} aria-label={T("c.nextCamera")} title={T("c.nextCameraTip")}>
                    <ChevronRight className="icon" aria-hidden />
                  </button>
                  {calledBy === cam.path && <span className="called-tag">{T("rc.calledIt")}</span>}
                </div>
              ) : choosing ? (
                <CameraName choice={pick} cam={called(cam)} className="tile-label tile-pick" extra={align.open && align.camera === cam.path ? ` · ${T("rc.aligning")}` : calledBy === cam.path ? ` · ${T("rc.calledIt")}` : ""} />
              ) : half(cam.path) >= 0 ? (
                // two of more than two security cameras: the camera's name is the list to choose this half from
                <label className="tile-label tile-pick">
                  <select aria-label={T("rc.chooseCamera")} value={cam.path} onChange={(e) => { chooseHalf(half(cam.path), e.target.value); e.target.blur(); }}>
                    {varHere.map((c) => <option key={c.path} value={c.path}>{nameOf(c)}</option>)}
                  </select>
                  <ChevronDown className="icon" aria-hidden />
                </label>
              ) : (
                <div className="absolute left-2 top-2 tile-label pointer-events-none">
                  {/* (a small one has a short name; where the four share the room evenly, on a very low phone, the whole one: easy-deck.css) */}
                  {spot?.small ? <><span className="tile-near">{camLabel(lang, smallName(called(cam).label, spot))}</span><span className="tile-far">{nameOf(cam)}</span></> : nameOf(cam)}
                  <span className="tile-extra">{rateOf(cam, isFull)}</span>
                  {align.open && align.camera === cam.path ? ` · ${T("rc.aligning")}` : ""}
                  {/* (one label, not two: a second one under the name lay over it on the court's upright screen, where names are larger) */}
                  {calledBy === cam.path && <b className="tile-called"> · {T("rc.calledIt")}</b>}
                </div>
              )}
              {barCam === cam.path && sideBar >= SIDE_CARD_MIN_PX && (
                // the verdict in the black bar beside the picture: never over the video (hidden when zoomed in)
                <div className="verdict-card verdict-side" style={{ width: Math.min(sideBar - 16, 232) }} role="status" aria-live="polite">
                  {verdictBody}
                </div>
              )}
              {/* (the players' keys have no switch for it: on the court's own screen it lay on the arrow to the next camera) */}
              {isFull && !easy && cam.group === "detector" && (
                <HiFpsPill on={hifpsOn} status={hifps?.path === cam.path ? hifps.status : null} onToggle={toggleHifps} />
              )}
              <button
                className="tile-full !min-h-9 !min-w-9 !px-2 absolute right-2 bottom-2 z-10 rounded-full glass inline-flex items-center justify-center"
                aria-label={isFull ? T("c.leaveFull") : T("c.fullOf", { label: nameOf(cam) })}
                title={isFull ? T("c.leaveFullTip") : T("c.fullTip")}
                onClick={() => toggleFull(cam.path)}
              >
                {isFull ? <Minimize2 className="icon" aria-hidden /> : <Maximize2 className="icon" aria-hidden />}
              </button>
              {/* a maximized camera keeps the whole control bar below it (the console is what is full screen) */}
              {previewOn ? (
                // a preview is never a frame to judge: it says so, and how far before the moment its keyframe is
                <div className="tile-badge" data-preview aria-hidden>
                  {T("c.preview")}{pv.ahead >= 0.1 ? ` −${pv.ahead.toFixed(1)} ${T("u.s")}` : ""}
                </div>
              ) : (
                // LIVE / REPLAY is said once, by the clock and the pill above; a tile says VAR review (and, maximized
                // on a phone on its side, where the top strip is gone, its state) (UX C126)
                t.kind === "ok" && (reviewMode || isFull) && (
                  <div className={`tile-badge ${reviewMode ? "is-review" : `tile-badge-full ${atLive ? "is-live" : ""}`}`} aria-hidden>
                    {atLive && !reviewMode && <span className="dot live" />}
                    {reviewMode === "rock" && <ArrowLeftRight className="h-3 w-3" />}
                    {reviewMode === "loop" && <Repeat className="h-3 w-3" />}
                    {badge}
                    {rate < 1 ? ` · ${rate}×` : ""}
                  </div>
                )
              )}
              {t.kind !== "ok" && !(previewOn && t.kind === "loading") ? (
                <div
                  className="absolute inset-0 grid place-items-center text-sm pointer-events-none px-6 text-center"
                  style={{ color: "var(--muted)", background: t.kind === "gap" ? "rgba(0,0,0,0.55)" : undefined }}
                >
                  {t.kind === "loading" ? T("c.loadingDots") : t.msg ? T(t.msg, { h: court.retentionHours, clock: fmtClock(t.last ?? 0) }) : ""}
                </div>
              ) : (
                // (a first picture still coming under its preview: the spinner instead of "Loading…")
                (t.waiting || t.kind === "loading") && (
                  <div className="absolute inset-0 grid place-items-center pointer-events-none">
                    <span
                      className="w-9 h-9 rounded-full border-[3px] animate-spin"
                      style={{ borderColor: "rgba(255,255,255,0.25)", borderTopColor: "var(--accent)" }}
                      aria-label={T("rc.tileLoading")}
                    />
                  </div>
                )
              )}
            </div>
          );
        })}
        {modelOpen&&!fullShown&&<AnalysisPane camera={shownCams[0]?.path ?? ""} review={view} said={tracker.said} clock={modelClock} playing={runs} held={ui.waits}
          tap={tracker.tap} drew={tracker.drew} plain={easy} close={easy?undefined:closeModel} retry={()=>open3d(undefined,true)}
          back={easy?undefined:()=>view&&watchContact(view.call)} here={clubCam?()=>open3d(momentNow()):undefined}/>}
        {callList && (
          // the court's calls as a sheet over the pictures, by the thumb and the strip, the pictures keep their
          // size (UX C085)
          <div className="rd-sheet" role="dialog" aria-label={T("rc.calls")}>
            <div className="rd-sheet-head">
              <b>{T("rc.calls")}</b>
              {clubCam && wall!==null && <button onClick={()=>open3d(momentNow())}><Box size={14}/>{T("rc.moment3d")}</button>}
              <button className="rd-sheet-close" aria-label={T("rc.closeCalls")} onClick={()=>setCallList(false)}><X className="icon" aria-hidden /></button>
            </div>
            <ul>
              {barCalls.length===0 ? <li className="muted px-3 py-2">{T("rc.noCalls")}</li> :
                [...barCalls].reverse().map(c => {
                  const n = barPoints.find(p=>p.run===c.run && p.key===c.key)?.n;
                  return (
                    <li key={c.run+c.key}>
                      <button className="rd-sheet-call" onClick={()=>watchContact(c)} aria-current={c.key===currentCall?.key && c.run===currentCall?.run ? "true" : undefined}>
                        <span className="rd-sheet-n">{n !== undefined ? `#${n}` : ""}</span>
                        <span className={`call-chip ${c.call === "IN" ? "is-in" : "is-out"}`}>{c.call}</span>
                        <span className="rd-sheet-kind">{verdictText(c, labelOf, T).head.slice(c.call.length + 3)}</span>
                        <span className="rd-sheet-time">{fmtClock(c.at)}</span>
                      </button>
                      <button onClick={()=>{watchContact(c);open3d(c);}}><Box size={14}/>3D</button>
                    </li>
                  );
                })}
            </ul>
          </div>
        )}
      </div>

      {/* bottom bar */}
      <div
        className="rd-controls shrink-0 px-2 sm:px-3 pt-1.5 sm:pt-2 space-y-1.5 sm:space-y-2"
        style={{ paddingBottom: "max(0.4rem, env(safe-area-inset-bottom))" }}
      >
        {easy && (
          <EasyDeck
            ready={ready}
            playing={ui.playing}
            stands={ui.stands}
            rate={rate}
            closer={detail}
            saving={save.status === "saving"}
            phone={phone}
            again={againAt}
            chosen={rally?.key ?? null}
            wall={wall}
            newest={ui.until}
            rallies={near}
            marks={rallies}
            oldest={ui.from}
            game={wall === null ? null : gameAt(wall, gameBegan === null ? null : { began: gameBegan, over, end: stopped ?? endAfter(touched.at(-1)?.at) },
              activeGame?.g.start ? { began: activeGame.start, end: endAfter(activeGame.g.marks.at(-1)?.t) } : null)}
            live={atLive}
            liveWord={T("c.live")}
            onLive={unpenned(goLive)}
            one={screen ? { drawings: hasCalls ? { on: overlays.drawings, press: drawings } : null, pen: { on: writing, press: pen } } : undefined}
            onAgain={unpenned(again)}
            onRally={unpenned(chooseRally)}
            onPlay={unpenned(togglePlay)}
            onSecond={nudge}
            onPicture={step}
            onSlow={() => changeRate(rate === 1 ? 0.5 : rate === 0.5 ? 0.25 : 1)}
            onCloser={unpenned(closer)}
            model={modelOpen}
            on3d={clubCam && unpenned(() => (modelOpen ? closeModel() : open3d()))}
            late={ui.late}
            onSave={saveNow}
            onMore={() => deck(true)}
            onDrag={{ start: onScrubStart, to: onScrub, end: (ms) => {
              onCommit(ms);
              // ("this rally again" is the one the finger has found, and not one chosen before)
              setRally(rallies.find((r) => ms >= r.from && ms <= r.at) ?? null);
            } }}
          />
        )}
        {!easy && <>
        {!sideways && actions}
        {/* (the rows keep their place while the moment, the game and its marks load: "--:--", never the 4 h
            buffer's length as the match clock, and no jump under a finger -- UX C138) */}
        {!sideways && anyRecording && (wall===null || (marksExpected && !courtMarksIn)) ?
          <div className="rd-rail" aria-hidden>
            <div className="rd-time"><b>--:--</b> / --:--</div>
            <span className="flex-1" />
            <button type="button" className="rd-goto" disabled tabIndex={-1}><Clock3 size={16}/>{T("rd.goTime")}</button>
          </div>
        : gameStart!=null && ui.until!=null && ui.until>gameStart && wall!=null && !sideways &&
          <MatchRail from={gameStart} wall={wall} to={ui.until} match={!!activeGame?.g.start} points={gamePoints} goTo={() => setGoingTo(true)}
            seek={ms=>{endReview();seekWall(ms,false);}} startScrub={onScrubStart} scrub={onScrub}
            finishScrub={(ms,cancelled)=>onCommit(ms,!cancelled)}/>}
        {marksExpected && !courtMarksIn && !bare && barPoints.length === 0 && barCalls.length === 0 && (
          <div className={`controls-row flex items-center gap-1 text-sm ${shownMarks.length > 0 ? "short:!hidden [@media(max-height:640px)]:!hidden" : ""}`} aria-hidden>
            <span className="pill pill-quiet !py-1 max-[399px]:!hidden">–/–</span>
            <button type="button" className="!min-h-9 !px-2 muted" disabled tabIndex={-1}>…</button>
          </div>
        )}
        {(barPoints.length > 0 || barCalls.length > 0) && (
          // the points strip: the court PC's points and calls (previous / next point, the verdict, the contact)
          <PointsStrip
            points={barPoints}
            calls={barCalls}
            wall={wall}
            ready={ready}
            labelOf={labelOf}
            onGo={goToPoint}
            onContact={goToContact}
            docked={verdictPaused}
            hideShort={shownMarks.length > 0 || bare}
          />
        )}

        {shownMarks.length > 0 && !bare && (
          // the incident strip: step through marked moments and review one
          <div className="controls-row no-scrollbar flex items-center gap-1 text-sm overflow-x-auto">
            <span className={`pill ${reviewMode ? "pill-live" : "pill-quiet"} !py-1 max-[399px]:!hidden`}>
              <Flag className="h-3 w-3" aria-hidden />
              <span className="tabular-nums">
                {markIndex >= 0 ? markIndex + 1 : "–"}/{shownMarks.length}
              </span>
            </span>
            <button className="!min-h-9 !min-w-9 !px-1.5" onClick={() => shiftMark(-1)} disabled={markIndex <= 0} aria-label={T("rc.incPrev")} title={T("rc.incPrevTip")}>
              <ChevronLeft className="icon" aria-hidden />
            </button>
            <button
              className="!min-h-9 !px-2 font-semibold tabular-nums"
              onClick={() => activeMark !== null && goToMark(activeMark)}
              disabled={activeMark === null}
              title={T("rc.incGo")}
            >
              {activeMark !== null ? `${fmtClock(activeMark)}.${centis(activeMark)}` : T("rc.incPick")}
            </button>
            <button
              className="!min-h-9 !min-w-9 !px-1.5"
              onClick={() => shiftMark(1)}
              disabled={markIndex >= shownMarks.length - 1}
              aria-label={T("rc.incNext")}
              title={T("rc.incNextTip")}
            >
              <ChevronRight className="icon" aria-hidden />
            </button>
            <span className="flex-1" />
            <button
              className="seg !min-h-9 !min-w-9 !px-2 inline-flex items-center gap-1"
              aria-pressed={reviewMode === "loop"}
              aria-label={T("rc.loop")}
              onClick={() => toggleReview("loop")}
              disabled={!ready}
              title={T("rc.loopTip")}
            >
              <Repeat className="icon" aria-hidden />
              <span className="hidden sm:inline">{T("rc.loop")}</span>
            </button>
            <button
              className="seg !min-h-9 !min-w-9 !px-2 inline-flex items-center gap-1"
              aria-pressed={reviewMode === "rock"}
              aria-label={T("rc.rock")}
              onClick={() => toggleReview("rock")}
              disabled={!ready}
              title={T("rc.rockTip")}
            >
              <ArrowLeftRight className="icon" aria-hidden />
              <span className="hidden sm:inline">{T("rc.rock")}</span>
            </button>
            <button className="!min-h-9 !min-w-9 !px-1.5" onClick={removeMark} disabled={activeMark === null} aria-label={T("rc.incRemove")} title={T("rc.incRemoveTip")}>
              <X className="icon" aria-hidden />
            </button>
          </div>
        )}

        {timeline && ui.from !== null && ui.until !== null && ui.until > ui.from && (
          <Scrubber
            from={ui.from}
            to={ui.until}
            ranges={ui.ranges}
            buffered={ui.buffered}
            current={wall}
            marks={shownMarks}
            events={barEvents}
            activeMark={activeMark}
            window={reviewWindow}
            onScrubStart={onScrubStart}
            onScrub={onScrub}
            onCommit={onCommit}
            thumbAt={thumbForBar}
            filmCamera={!drawnOpen && wall!==null ? focusNow : ""}
            filmHold={ui.playing}
            onThumbError={barThumbFailed}
          />
        )}
        {timeline && ui.from === null && anyRecording && (
          // the bar's place (range chips + bar) while the first state comes
          <div className="rd-bar-place space-y-1" aria-hidden>
            <div className="flex justify-center">
              <button type="button" className="seg !min-h-8 short:!min-h-7 !text-xs px-2 !rounded-full" disabled tabIndex={-1}>…</button>
            </div>
            <div className="h-11 sm:h-12 short:!h-9 rounded-lg" style={{ background: "var(--panel-2)" }} />
          </div>
        )}

        {/* the control deck. Phones and desks: three groups that wrap. Tablets (app/globals.css "Tablets"): two
            full rows, the same upright and on its side -- moving in time + the speeds, then replay / live /
            mark + timeline / save -- every button stretched to fill its row */}
        <div className="controls-row control-deck flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
          <div className="cg-transport flex gap-1">
            {/* the seek buttons carry their unit, under the number where there is room: each keeps its width (UX C083).
                A phone's −10 stays bare */}
            <button onClick={() => nudge(-10)} disabled={!ready} title={T("rc.back10")} className="deck-nudge tabular-nums">
              <span>−10</span>
              <span className="deck-unit deck-unit-wide">{T("u.s")}</span>
            </button>
            <button onClick={() => nudge(-1)} disabled={!ready} title={T("rc.back1")} className="deck-nudge max-[359px]:!hidden short:!hidden">
              <span>−1</span>
              <span className="deck-unit">{T("u.s")}</span>
            </button>
            <button onClick={() => step(-1)} disabled={!ready} title={T("rc.stepBackTip")} aria-label={T("rc.stepBack")} className="deck-stack">
              <StepBack className="icon" aria-hidden />
              <span className="deck-word">{T("rc.frameWord")}</span>
            </button>
            <button
              onClick={togglePlay}
              disabled={!ready}
              className="play-btn font-semibold min-w-16 sm:min-w-24 inline-flex items-center justify-center gap-1.5"
              style={{ background: "var(--text)", color: "var(--bg)", borderColor: "transparent" }}
              aria-label={reviewMode ? T("rc.stopReview") : ui.playing ? T("c.pause") : T("c.play")}
            >
              {reviewMode ? (
                <Square className="icon" aria-hidden fill="currentColor" />
              ) : ui.playing ? (
                <Pause className="icon" aria-hidden fill="currentColor" />
              ) : (
                <Play className="icon" aria-hidden fill="currentColor" />
              )}
              <span className="hidden sm:inline">{reviewMode ? T("c.stop") : ui.playing ? T("c.pause") : T("c.play")}</span>
            </button>
            <button onClick={() => step(1)} disabled={!ready} title={T("rc.stepFwdTip")} aria-label={T("rc.stepFwd")} className="deck-stack">
              <StepForward className="icon" aria-hidden />
              <span className="deck-word">{T("rc.frameWord")}</span>
            </button>
            <button onClick={() => nudge(1)} disabled={!ready} title={T("rc.fwd1")} className="deck-nudge max-[359px]:!hidden short:!hidden">
              <span>+1</span>
              <span className="deck-unit">{T("u.s")}</span>
            </button>
            <button onClick={() => nudge(10)} disabled={!ready} title={T("rc.fwd10")} className="deck-nudge tabular-nums">
              <span>+10</span>
              <span className="deck-unit deck-unit-wide">{T("u.s")}</span>
            </button>
          </div>

          <div className="cg-replay flex gap-1">
            {[10, 30, 60].map((s) => (
              <button
                key={s}
                onClick={() => replayLast(s)}
                disabled={!ready}
                className="btn-accent whitespace-nowrap deck-stack"
                title={T("rc.replayLast", { n: s })}
              >
                {/* "↺ last 10s", not to be read as the −10s above it (UX C083) */}
                <span className="deck-top">
                  <RotateCcw className="icon" aria-hidden />
                  <span className="deck-word">{T("rc.lastWord")}</span>
                </span>
                <span>{s}<span className="deck-gap">{T("u.s")}</span></span>
              </button>
            ))}
            <button
              onClick={goLive}
              disabled={!ready}
              className={`font-semibold whitespace-nowrap inline-flex items-center gap-1.5 ${atLive ? "btn-live" : ""}`}
              title={T("rc.goLiveTip")}
            >
              <span className={`dot ${atLive ? "" : "live"}`} style={atLive ? { background: "#fff" } : undefined} />
              {T("c.live")}
            </button>
            <button
              onClick={markNow}
              disabled={!ready}
              className="whitespace-nowrap inline-flex items-center gap-1.5"
              title={T("rc.markTip")}
              aria-label={T("rc.markAria")}
            >
              <Flag className="icon" aria-hidden style={{ color: "var(--accent)" }} />
              <span className="hidden sm:inline">{T("rc.mark")}</span>
            </button>
          </div>

          <div className="cg-tail flex items-center gap-1">
            <div className="cg-speeds flex items-center gap-1">
            {SPEEDS.map((s) => (
              <button key={s} onClick={() => changeRate(s)} disabled={!ready} className="seg text-sm short:!hidden" aria-pressed={rate === s}>
                {s}×
              </button>
            ))}
            {/* a phone on its side: one button that steps through the speeds */}
            <button
              onClick={() => changeRate(SPEEDS[(SPEEDS.indexOf(rate as (typeof SPEEDS)[number]) + 1) % SPEEDS.length])}
              disabled={!ready}
              className="seg text-sm hidden short:!inline-flex items-center tabular-nums"
              aria-pressed={rate !== 1}
              aria-label={T("rc.speedAria", { rate })}
              title={T("rc.speedTip")}
            >
              {rate}×
            </button>
            </div>
            <div className="cg-tools flex items-center gap-1">
            {low && <button
              onClick={toggleTimeline}
              className="timeline-btn text-sm ml-1 max-[359px]:!hidden short:!hidden deck-stack"
              title={T("rc.timelineTip")}
              aria-label={T("rc.timeline")}
              aria-pressed={scrubVisible}
              style={scrubVisible ? undefined : { color: "var(--muted)" }}
            >
              <ChartGantt className="icon" aria-hidden />
              <span className="deck-word">{T("rc.timelineWord")}</span>
            </button>}
            <button
              onClick={openSave}
              disabled={!ready || save.status === "saving"}
              className="btn-brand whitespace-nowrap inline-flex items-center gap-1.5"
              title={T("rc.saveTip")}
              aria-label={T("c.save")}
            >
              <BookmarkPlus className="icon" aria-hidden />
              <span className="save-word">{save.status === "saving" ? T("rc.saving") : T("c.save")}</span>
              {/* (on a narrow phone, where the long Russian word does not fit: app/globals.css) */}
              <span className="save-word-short">{T("rc.saveShort")}</span>
            </button>
            </div>
          </div>
        </div>
        </>}

        {save.status === "error" && !screen && !sheet && (
          <div className="text-sm" style={{ color: "var(--danger-text)" }}>
            {T("rc.couldNotSave", { msg: afterColon(lang, save.msg ?? "") })}
          </div>
        )}
        <details className={`rd-help hidden ${easy ? "" : "md:desk:block"} short:!hidden`}><summary aria-label={T("rc.helpAria")}><Info size={16}/></summary>
        <p className="text-xs" style={{ color: "var(--muted)" }}>
          {T("rc.help")}
        </p></details>
      </div>

      {score.over}
      {goingTo && gameStart != null && ui.until != null && ui.until > gameStart && wall !== null && (
        <GoToTime from={gameStart} to={ui.until} wall={wall} match={!!activeGame?.g.start} close={() => setGoingTo(false)} seek={(ms) => { endReview(); seekWall(ms, false); }} />
      )}
      {sheet && (
        <SaveSheet
          center={sheet.center}
          incident={sheet.incident}
          stretch={sheet.stretch}
          one={!many}
          busy={save.status === "saving"}
          inked={inkedAt !== null && Math.abs(inkedAt - sheet.center) < CLIP_MAX_MS}
          failed={save.status === "error" ? afterColon(lang, save.msg ?? "") : null}
          onCancel={closeSheet}
          onSave={(label, len) => void saveMoment(label, len)}
        />
      )}
      {save.status === "done" && save.clip && save.share && (
        <QrSheet share={save.share} until={save.clip.shareUntil} clip={save.clip} onDone={() => setSave({ status: "idle" })} />
      )}
      {save.status === "done" && save.clip && !save.share && easy && <KeepSheet clip={save.clip} camera={shownCams[0]?.path} onClose={() => setSave({ status: "idle" })} />}
    </div>
  );
}

/** The maximized detector camera's 120 fps switch, saying what the view is doing (components/hifps-layer.tsx). */
function HiFpsPill({ on, status, onToggle }: { on: boolean; status: HiFpsStatus | null; onToggle: () => void }) {
  const T = useT();
  const showing = on && status?.mode === "showing";
  const text = !on
    ? T("hf.off")
    : status?.mode === "showing"
      ? `${status.fps} fps`
      : status?.mode === "waiting"
        ? "120 fps…"
        : status?.mode === "unavailable"
          ? T("hf.unavailable")
          : "120 fps";
  const detail = !on
    ? T("hf.tipOff")
    : status?.mode === "waiting" || status?.mode === "unavailable"
      ? status.msg
      : status?.mode === "showing"
        ? T("hf.tipOn")
        : T("hf.tipIdle");
  return (
    <div className="absolute left-2 top-12 z-10 flex flex-col items-start gap-1 max-w-[70%] pointer-events-none">
      <button
        className={`pointer-events-auto !min-h-9 !px-3 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 ${showing ? "btn-accent" : "glass"}`}
        aria-pressed={on}
        aria-label={on ? T("hf.ariaOn") : T("hf.ariaOff")}
        title={detail}
        onClick={onToggle}
      >
        <span className={`dot ${showing ? "live" : ""}`} aria-hidden />
        {text}
      </button>
      {on && (status?.mode === "waiting" || status?.mode === "unavailable") && (
        <span className="tile-label !text-[11px] leading-tight" role="status">
          {status.msg}
        </span>
      )}
    </div>
  );
}

"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeftRight,
  BookmarkPlus,
  ChartGantt,
  ChartNoAxesColumnIncreasing,
  Check,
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
  VectorSquare,
  X,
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
import { AHEAD, BEHIND, CameraPlayer, pickEngine, type Engine, type WallRange } from "@/lib/replay-player";
import { ZoomPan } from "./zoom-pan";
import { Scrubber } from "./scrubber";
import { SaveSheet, type ClipLength } from "./save-sheet";
import { DrawnPanel } from "./drawn-panel";
import { OverlayCanvas } from "./overlay-canvas";
import { HiFpsLayer, type HiFpsStatus } from "./hifps-layer";

const SPEEDS = [1, 0.5, 0.25, 0.1] as const;
/** Opening the page plays from this many seconds before the newest moment
 *  (the live page's instant-replay buttons open it with ?back=<seconds>). */
const OPEN_LEAD_SEC = 30;
/** VAR review window around an incident: from 2 s before to 1 s after, the
 *  stretch a review rocks back and forth over. */
const REVIEW_BEFORE_MS = 2000;
const REVIEW_AFTER_MS = 1000;
/** "Live" plays this far behind the newest segment, so playback never runs
 *  into the edge and stalls while the next two seconds are recorded. */
const LIVE_LAG_SEC = 6;
const STATE_EVERY_MS = 5000;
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
 *  the leading camera moves at once, the others follow this long after the input settles (Rock: at most this
 *  often). Every seek decodes from the previous keyframe -- ~210 Mpx for six cameras, 0.3-0.5 s on an iPad,
 *  readers 2026-12-10 -- while one or two cameras step together as before (16 ms measured). */
const SETTLE_MS = 250;
const LAZY_FROM_CAMERAS = 3;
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
/** The viewer's Drawings / Analytics choice, kept in this browser. */
const OVERLAY_PREF_KEY = "var.overlays";
/** The 120 fps view of a maximized detector camera: on unless the viewer turned it off (components/hifps-layer.tsx). */
const HIFPS_PREF_KEY = "var.hifps";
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

type Tile = { kind: "none" | "loading" | "ok" | "gap" | "error"; msg?: string; waiting?: boolean };

type Ui = {
  wall: number | null;
  playing: boolean;
  from: number | null;
  until: number | null;
  ranges: WallRange[];
  buffered: WallRange[];
  tiles: Record<string, Tile>;
};

const EMPTY_UI: Ui = { wall: null, playing: false, from: null, until: null, ranges: [], buffered: [], tiles: {} };

/** A running VAR review of one incident. "loop" plays the window again and
 *  again; "rock" plays it forward, then walks it backwards frame by frame
 *  (browsers cannot play video in reverse), then forward again. */
type Review = { mark: number; mode: "loop" | "rock"; phase: "fwd" | "back"; target: number };

/** "−0:42" behind the newest moment. */
function fmtBehind(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, "0");
  return h ? `−${h}:${String(m).padStart(2, "0")}:${ss}` : `−${m}:${ss}`;
}

function centis(ms: number): string {
  return String(Math.floor((ms % 1000) / 10)).padStart(2, "0");
}

/** Focus: "all", "group:<var|detector>", or one camera's path. */
function shownIn(focus: string, cam: CameraConfig): boolean {
  if (focus === "all" || focus === cam.path) return true;
  return focus.startsWith("group:") && (cam.group ?? "var") === focus.slice(6);
}

/** Cameras worth a tile: the club's cameras always (they stream around the
 *  clock), a detector camera only when it recorded something in the buffer --
 *  the detector PC is at the court a few hours a week, and four empty tiles
 *  the rest of the time would bury the two that matter. */
function isHere(cam: CameraConfig, info: Record<string, { segments: number }>): boolean {
  return (cam.group ?? "var") === "var" || (info[cam.path]?.segments ?? 0) > 0;
}

/** Grid for n tiles: side by side in landscape, stacked in portrait, and a
 *  2 x 2 / 3 x 2 grid once there are more than two. */
function gridFor(n: number): string {
  if (n <= 1) return "grid-cols-1 grid-rows-1";
  if (n === 2) return "portrait:grid-rows-2 portrait:grid-cols-1 landscape:grid-cols-2 landscape:grid-rows-1";
  if (n <= 4) return "grid-cols-2 grid-rows-2";
  return "portrait:grid-cols-2 portrait:grid-rows-3 landscape:grid-cols-3 landscape:grid-rows-2";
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

function sameTiles(a: Record<string, Tile>, b: Record<string, Tile>): boolean {
  const ka = Object.keys(a);
  if (ka.length !== Object.keys(b).length) return false;
  return ka.every((k) => b[k] && a[k].kind === b[k].kind && a[k].msg === b[k].msg && !!a[k].waiting === !!b[k].waiting);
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

/** Whether the camera recorded court-clock moment `ms` (its spans from the state). */
function covers(ci: CamInfo | undefined, ms: number): boolean {
  return !!ci && ci.ranges.some(([a, b]) => a <= ms && ms <= b);
}

/** The ONE moment a fresh page opens on (court clock), so every camera starts on the segment the others show:
 *  `leadSec` before the newest moment every streaming club camera on screen has (each camera used to open 30 s
 *  before its OWN newest moment, then the others were re-seeked onto the first one's: a second ~1 MB download,
 *  detector tiles at 10 s instead of 3.6 s, readers 2026-12-10). A detector camera counts only when no club
 *  camera streams; one that stopped long ago never pulls the moment back. With nothing streaming: before the
 *  newest moment any of them recorded. */
function openingMoment(shown: CameraConfig[], info: Record<string, CamInfo>, leadSec: number): number | null {
  const ends = (list: CameraConfig[]) =>
    list.map((c) => info[c.path]?.until).filter((u): u is number => typeof u === "number");
  const streaming = shown.filter((c) => info[c.path] && !info[c.path].ended);
  const club = ends(streaming.filter((c) => (c.group ?? "var") === "var"));
  const live = club.length ? club : ends(streaming);
  const all = ends(shown);
  const until = live.length ? Math.min(...live) : all.length ? Math.max(...all) : null;
  return until === null ? null : until - leadSec * 1000;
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
export function ReplayConsole({
  court,
  initialState = null,
}: {
  court: CourtConfig;
  initialState?: { now?: number; cameras: Record<string, unknown> } | null;
}) {
  const cams = court.cameras;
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
  const [ui, setUi] = useState<Ui>(EMPTY_UI);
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
  const [scrubVisible, setScrubVisible] = useState(true);
  const [save, setSave] = useState<{ status: "idle" | "saving" | "done" | "error"; msg?: string; clip?: SerializedClip }>({
    status: "idle",
  });
  /** "Save the moment" sheet: the moment it was opened on (wall ms). */
  const [sheet, setSheet] = useState<{ center: number; incident: boolean } | null>(null);
  const [copied, setCopied] = useState(false);
  /** Incidents marked on the timeline this session (wall ms, sorted), and
   *  the one selected; a review runs on the selected one. */
  const [marks, setMarks] = useState<number[]>([]);
  const [activeMark, setActiveMark] = useState<number | null>(null);
  const review = useRef<Review | null>(null);
  const [reviewUi, setReviewUi] = useState<{ mode: Review["mode"]; mark: number } | null>(null);
  const reviewMode = reviewUi?.mode ?? null;
  /** Broadcast-style banner over the pictures ("Replay", "VAR review"). */
  const [stinger, setStinger] = useState<{ key: number; title: string; sub?: string } | null>(null);
  const stingerTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [flashKey, setFlashKey] = useState(0);
  const openLead = useRef(OPEN_LEAD_SEC);
  /** The latest action functions, for the interval tick, the players' callbacks and mount effects
   *  (their closures would otherwise keep the first render's copies). */
  const act = useRef<{
    seekWall: (ms: number, play?: boolean, lazy?: "settle" | "throttle") => void;
    showStinger: (title: string, sub?: string) => void;
    onFragLoaded: (p: CameraPlayer, start: number, end: number) => void;
  }>({
    seekWall: () => {},
    showStinger: () => {},
    onFragLoaded: () => {},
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
  const master = useRef<string | null>(null);
  /** What the user asked for; the tick makes the videos follow it. */
  const wantPlay = useRef(true);
  const rateRef = useRef(1);
  const focusRef = useRef("all");
  /** The cameras' state can be opened on: the server's (fresh) or a poll's. Players wait for it. */
  const infoReady = useRef(false);
  /** The last polled JSON texts: an unchanged answer sets no state (no re-render). */
  const infoText = useRef<string | null>(null);
  const waitingSince = useRef<Record<string, number>>({});
  const gaps = useRef<Record<string, boolean>>({});
  /** Followers told to wait while the leading camera downloads a jump. */
  const held = useRef<Record<string, boolean>>({});
  const lastCatchUp = useRef<Record<string, number>>({});
  /** Cameras that have shown a first frame since their player started. */
  const shownFrame = useRef<Record<string, CameraPlayer>>({});
  const scrub = useRef<{ wasPlaying: boolean; timer: ReturnType<typeof setTimeout> | null } | null>(null);
  const lastWall = useRef<number | null>(null);
  /** A jump (or the opening) in progress, `wall` its moment: until every shown camera shows its picture there,
   *  each fetches only the segment holding it (AHEAD.first), and a playing replay waits on that picture
   *  (GATE_MS) so the cameras start together instead of chasing the leading one (readers 2026-12-10). */
  const jump = useRef<{ wall: number; since: number; leaderAt: number | null } | null>(null);
  /** After a small move with three or more cameras shown (frame step, ±1 s, a drag in downloaded video, Rock's
   *  walk back), when the others follow the leading camera (performance.now()); null when nothing waits. */
  const followAt = useRef<number | null>(null);
  /** What the screen shows (the `ui` state): the tick publishes only what changed. */
  const uiRef = useRef<Ui>(EMPTY_UI);
  const publishedAt = useRef(0);
  const rangesMemo = useRef<{ inputs: WallRange[][]; out: WallRange[] } | null>(null);

  const visiblePaths = useCallback(
    () => cams.filter((c) => shownIn(focusRef.current, c) && isHere(c, infoRef.current)).map((c) => c.path),
    [cams],
  );
  const masterPlayer = useCallback((): CameraPlayer | null => {
    const m = master.current ? players.current[master.current] : undefined;
    if (m && visiblePaths().includes(m.camera)) return m;
    for (const p of visiblePaths()) if (players.current[p]) return players.current[p];
    return null;
  }, [visiblePaths]);

  // ---- engine and recorder state ----
  useEffect(() => {
    let live = true;
    void pickEngine().then((e) => live && setEngine(e));
    return () => {
      live = false;
    };
  }, []);

  // opened from the live page's instant replay (?back=10): start that far
  // back instead of OPEN_LEAD_SEC, with the replay banner. Opened at a moment
  // (?at=<epoch ms>, the court website's point page): start there.
  useEffect(() => {
    const at = Number(new URLSearchParams(window.location.search).get("at"));
    // within the recordings the server keeps (4 h; a development build: any moment, for old test recordings)
    const oldest = process.env.NODE_ENV !== "production" ? 1.6e12 : Date.now() - 6 * 3600_000;
    if (at > oldest && at < Date.now() + 60_000) {
      lastWall.current = at;
      const t = setTimeout(() => act.current.showStinger("Replay", fmtClock(at)), 0);
      return () => clearTimeout(t);
    }
    const back = Number(new URLSearchParams(window.location.search).get("back"));
    if (!(back >= 2 && back <= 3600)) return;
    openLead.current = back;
    const t = setTimeout(() => act.current.showStinger("Replay", `last ${back} s`), 0);
    return () => clearTimeout(t);
  }, []);

  const refreshInfo = useCallback(async () => {
    try {
      const res = await fetch(`/api/replay/state?court=${encodeURIComponent(court.slug)}`, { cache: "no-store" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as { cameras: Record<string, CamInfo> };
      // a camera that stopped streaming has a closed playlist; when it records
      // again its player starts over at the moment on screen
      let restart = false;
      for (const [path, ci] of Object.entries(data.cameras)) {
        const p = players.current[path];
        const edge = p?.liveEdge() ?? null;
        if (p && p.ended() && !ci.ended && ci.until !== null && edge !== null && ci.until > edge + 3000) {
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
      }
      infoRef.current = data.cameras;
      // the same answer again (nothing recording, nothing aligned) re-renders nothing
      const text = JSON.stringify(data.cameras);
      if (text !== infoText.current || !infoReady.current || restart) {
        infoText.current = text;
        infoReady.current = true;
        setInfo(data.cameras);
      }
      setInfoError(null);
    } catch (e) {
      setInfoError(`Recorder unreachable: ${(e as Error).message}`);
    }
  }, [court.slug]);

  // the state rendered with the page, kept as it came (a later render's props must not restart the polls)
  const initialRef = useRef(initialState);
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
    const t = setTimeout(() => {
      try {
        const saved = JSON.parse(localStorage.getItem(MARKS_KEY(court.slug)) ?? "[]") as unknown;
        if (Array.isArray(saved)) {
          const ms = saved.filter((x): x is number => typeof x === "number" && Number.isFinite(x)).sort((a, b) => a - b);
          if (ms.length) setMarks((cur) => [...new Set([...ms, ...cur])].sort((a, b) => a - b).slice(-30));
        }
      } catch {
        // private mode, blocked storage: marks live for this visit only
      }
    }, 0);
    return () => clearTimeout(t);
  }, [court.slug]);
  const marksLoaded = useRef(false);
  useEffect(() => {
    // the first run is the empty start, before the saved marks are read
    if (!marksLoaded.current) {
      marksLoaded.current = true;
      return;
    }
    try {
      localStorage.setItem(MARKS_KEY(court.slug), JSON.stringify(marks));
    } catch {
      // not kept, still marked
    }
  }, [marks, court.slug]);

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
  }, [court.slug]);
  useEffect(() => {
    const t = setTimeout(() => {
      try {
        const saved = JSON.parse(localStorage.getItem(OVERLAY_PREF_KEY) ?? "null") as { drawings?: unknown; analytics?: unknown } | null;
        if (saved) setOverlays({ drawings: saved.drawings === true, analytics: saved.analytics === true });
      } catch {
        // private mode, blocked storage: both stay off
      }
    }, 0);
    return () => clearTimeout(t);
  }, []);
  useEffect(() => {
    const t = setTimeout(() => {
      try {
        if (localStorage.getItem(HIFPS_PREF_KEY) === "off") setHifpsOn(false);
      } catch {
        // blocked storage: on
      }
    }, 0);
    return () => clearTimeout(t);
  }, []);
  const toggleHifps = () => {
    setHifpsOn((on) => {
      try {
        localStorage.setItem(HIFPS_PREF_KEY, on ? "off" : "on");
      } catch {
        // not remembered, still switched
      }
      if (on) setHifps(null);
      return !on;
    });
  };
  const toggleOverlay = (which: "drawings" | "analytics") => {
    setOverlays((o) => {
      const next = { ...o, [which]: !o[which] };
      try {
        localStorage.setItem(OVERLAY_PREF_KEY, JSON.stringify(next));
      } catch {
        // not remembered, still switched
      }
      return next;
    });
  };

  /** How far each camera downloads ahead and keeps behind (lib/replay-player.ts AHEAD, BEHIND), from what it is
   *  doing: nobody prefetches while a jump's first pictures are still coming; paused, about a second; playing,
   *  the camera the clock follows 10 s and -- with more than two shown -- the others 4 s (six full-rate cameras
   *  share a line that barely carries them at 1x). Cheap: run on every tick and every move. */
  const applyBudgets = useCallback(() => {
    const crowded = visiblePaths().length > 2;
    const m = masterPlayer();
    for (const p of Object.values(players.current)) {
      const lead = p === m || !crowded;
      const ahead = jump.current ? AHEAD.first : !wantPlay.current ? AHEAD.paused : lead ? AHEAD.playing : AHEAD.follower;
      p.setBudget(ahead, lead ? BEHIND.leader : BEHIND.follower);
    }
  }, [masterPlayer, visiblePaths]);

  // ---- one player per camera that has recordings ----
  useEffect(() => {
    if (!engine || !infoReady.current) return;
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
    }
    const startWall = lastWall.current;
    let leader: string | null = null;
    if (opening && startWall !== null) {
      const recorded = cams.filter((c) => shownIn(focusRef.current, c) && (info[c.path]?.segments ?? 0) > 0);
      leader = (recorded.find((c) => covers(info[c.path], startWall)) ?? recorded[0])?.path ?? null;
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
        onFatal: (why) => {
          if (players.current[cam.path] !== p) return;
          p.destroy();
          delete players.current[cam.path];
          failures.current[cam.path] = why;
          const n = (restarts.current[cam.path] ?? 0) + 1;
          restarts.current[cam.path] = n;
          setTimeout(() => {
            void refreshInfo().then(() => setGen((g) => g + 1));
          }, Math.min(30_000, 1000 * 2 ** Math.min(n, 5)));
        },
        onFragLoaded: (start, end) => act.current.onFragLoaded(p, start, end),
      });
      players.current[cam.path] = p;
      p.setOffset(drafts.current[cam.path] ?? inf.offsetMs ?? 0);
      p.video.muted = true;
      p.video.playbackRate = rateRef.current;
      // a hidden camera never downloads (it starts when shown, at the moment on screen); at the opening the
      // others wait for the leading camera's segment
      const shown = shownIn(focusRef.current, cam);
      const wait = shown && leader !== null && cam.path !== leader;
      held.current[cam.path] = wait;
      if (!shown || wait) p.setLoading(false);
      void p.start(startWall, openLead.current);
      created = true;
    }
    if (opening && created && startWall !== null) jump.current = { wall: startWall, since: performance.now(), leaderAt: null };
    // (before hls.js exists the player keeps these for its first config)
    if (created) applyBudgets();
  }, [engine, info, cams, gen, refreshInfo, applyBudgets]);

  useEffect(() => {
    const ps = players.current;
    // browser tests (and ?debug on any build) can read the players' timelines,
    // and which camera leads / which followers are held back (__replayState;
    // `jump` = a jump's first pictures still coming, `followAt` = the others
    // following the leading camera after a small move)
    if (process.env.NODE_ENV !== "production" || new URLSearchParams(window.location.search).has("debug")) {
      (window as unknown as { __replay: unknown }).__replay = ps;
      (window as unknown as { __replayState: unknown }).__replayState = { held, master, focus: focusRef, gaps, jump, followAt };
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
    const tick = () => {
      const vis = visiblePaths();
      const m = masterPlayer();
      if (m) master.current = m.camera;
      const now = performance.now();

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
        if (mv.ended) wantPlay.current = false;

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

        if (wantPlay.current && !scrub.current && !gating) {
          if (mv.paused && mv.readyState >= 1) {
            void mv.play().catch((e: Error) => {
              // autoplay refused (iOS low-power mode): wait for a tap on Play
              if (e.name === "NotAllowedError") wantPlay.current = false;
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
            // camera shows the moment, or when the wait is too long
            const jw = jump.current;
            const ready = mw !== null && !mv.seeking && mv.readyState >= 2;
            const at = ready ? mw : jw !== null && now - jw.since > HOLD_MAX_MS ? jw.wall : null;
            if (at === null || refreshStale(p, at)) continue;
            const st = followerTime(p, at);
            gaps.current[path] = st === null && p.liveEdge() !== null;
            if (st === null) continue;
            // position first, then resume: resuming first makes hls.js fetch
            // the segment at the old position before it sees the seek
            held.current[path] = false;
            p.seek(st, false);
            p.setLoading(true, st);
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
                const lead = p.isBuffered(st) ? 0.05 : catchUpLead(p);
                p.seek(st + lead * rateRef.current, false);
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

      // what the screen shows: paused, the time of the frame actually on
      // screen (a pause can stop between two frames)
      let wall = m?.wallNow() ?? null;
      if (m && m.video.paused && !m.video.seeking && m.frameTime !== null && Math.abs(m.frameTime - m.video.currentTime) < 1 / fpsOf(m.camera)) {
        wall = m.wallAt(m.frameTime) ?? wall;
      }
      if (wall !== null) lastWall.current = wall;

      // a VAR review drives the clock itself: back to the start of the
      // window at its end (loop), or walk back over it at the chosen speed
      // (rock), never while the user drags the bar or a jump is loading
      const rv = review.current;
      if (rv && m && wall !== null && !scrub.current && !m.video.seeking && !document.hidden) {
        const a = rv.mark - REVIEW_BEFORE_MS;
        const b = rv.mark + REVIEW_AFTER_MS;
        if (rv.phase === "fwd") {
          if (wall >= b) {
            if (rv.mode === "loop") act.current.seekWall(a, true);
            else {
              rv.phase = "back";
              rv.target = wall;
              act.current.seekWall(wall, false);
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
      const tiles: Record<string, Tile> = {};
      for (const c of cams) {
        const p = players.current[c.path];
        const ci = inf[c.path];
        let t: Tile;
        if (!ci) t = { kind: "loading" };
        else if (ci.segments === 0) t = { kind: "none", msg: "nothing recorded yet" };
        else if (failures.current[c.path] && !p) t = { kind: "error", msg: "reconnecting…" };
        else if (!p) t = { kind: "loading" };
        else if (shownFrame.current[c.path] !== p && p.video.readyState < 2) t = { kind: "loading" };
        else if (gaps.current[c.path] && vis.includes(c.path)) t = { kind: "gap", msg: "no recording at this moment" };
        else {
          const v = p.video;
          if (v.readyState >= 2) shownFrame.current[c.path] = p;
          // after the first frame a wait is a spinner over the last picture (also while it waits for the leading
          // camera's segment: that picture is of the moment before the jump)
          const waitingNow = held.current[c.path] || v.seeking || v.readyState < 2 || (!v.paused && v.readyState < 3);
          if (waitingNow) waitingSince.current[c.path] ??= now;
          else delete waitingSince.current[c.path];
          const since = waitingSince.current[c.path];
          t = { kind: "ok", waiting: since !== undefined && now - since > SPINNER_AFTER_MS };
        }
        tiles[c.path] = t;
      }
      publish({
        // the camera the clock follows with no picture yet (one started while hidden and now shown, a restarted
        // one) is loading the moment on screen: the clock and the controls stay on it meanwhile (they went blank
        // and disabled until its first segment, 1-2.5 s on 4G; review 2026-12-11). The review above waits for
        // the picture.
        wall: wall ?? (m ? lastWall.current : null),
        playing: !!m && !m.video.paused,
        from: ranges.length ? ranges[0][0] : null,
        until: edges.length ? Math.max(...edges) : null,
        ranges,
        buffered: m ? m.buffered() : [],
        tiles,
      });
      applyBudgets();
    };
    const id = setInterval(tick, TICK_MS);
    return () => clearInterval(id);
  }, [cams, fpsOf, masterPlayer, visiblePaths, publish, applyBudgets, refreshStale]);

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
   *  "throttle": Rock's walk back): with three or more cameras shown only the
   *  leading camera seeks now, and the others that have the moment downloaded
   *  follow from the tick, on the exact frame, once the input settles (or at
   *  most every SETTLE_MS). */
  const seekWall = (ms: number, play?: boolean, lazy?: "settle" | "throttle") => {
    const { ps, from, until } = limits();
    if (!ps.length || from === null || until === null) return;
    ms = Math.min(Math.max(ms, from), until - 300);
    const later = lazy !== undefined && ps.length >= LAZY_FROM_CAMERAS;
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
    // some camera must download the moment: a jump (`jump`)
    let download = false;
    for (const p of ps) {
      // (a camera stopped long enough for its playlist to end before the moment starts afresh there)
      if (p !== m && refreshStale(p, ms)) continue;
      const t = p.timeAt(ms, true);
      if (t === null) continue;
      const inBuffer = p.isBuffered(t);
      if (p === m || inBuffer) {
        if (!inBuffer) download = true;
        if (held.current[p.camera]) {
          held.current[p.camera] = false;
          p.seek(t, false);
          p.setLoading(true, t);
        } else if (p === m || !later) {
          // already fetching the segment holding the moment (the drag's last rest, a second press): retarget
          // without dropping that download (dropping it fetched the same segment again). Only a seek under way
          // counts: before its first picture hls.js puts the element back on its own start position.
          const to = p.seekingTo();
          p.seek(t, !(to !== null && p.sameSegment(to, t)));
        }
        // (else it follows the leading camera from the tick once the input settles)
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
    const now = performance.now();
    if (download) {
      // every shown camera fetches only the segment holding the moment until all show it, and a playing replay
      // waits on that picture so they start together (the tick ends it)
      jump.current = { wall: ms, since: now, leaderAt: null };
      for (const p of ps) if (!p.video.paused) p.video.pause();
    } else jump.current = null;
    // the others follow once the input settles ("settle": each input pushes it back) or at most every SETTLE_MS
    // ("throttle": Rock walking back)
    if (later) {
      if (lazy === "settle" || followAt.current === null) followAt.current = now + SETTLE_MS;
    } else followAt.current = null;
    if (play !== undefined) {
      wantPlay.current = play;
      if (!play) for (const p of ps) p.video.pause();
    }
    applyBudgets();
    lastWall.current = ms;
    // (while a finger drags the bar the tick shows the clock: a render per pointer move was 60-120 a second)
    if (!scrub.current) publish({ ...uiRef.current, wall: ms });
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
      // nothing recorded then, or its playlist is not in yet: the tick decides
      const st = followerTime(f, j.wall);
      if (st === null) continue;
      // position first, then resume (resuming first fetches the old position's segment)
      held.current[path] = false;
      f.seek(st, false);
      f.setLoading(true, st);
    }
  };

  const currentWall = () => masterPlayer()?.wallNow() ?? lastWall.current;

  const play = () => {
    const m = masterPlayer();
    const until = limits().until;
    wantPlay.current = true;
    applyBudgets();
    // pressing play at the newest moment: start a few seconds back
    const w = currentWall();
    if (m && until !== null && w !== null && until - w < 1500) seekWall(until - LIVE_LAG_SEC * 1000);
  };
  const pause = () => {
    wantPlay.current = false;
    for (const p of Object.values(players.current)) p.video.pause();
    applyBudgets();
  };
  const togglePlay = () => {
    // during a review the button stops it (the review plays and pauses itself)
    if (review.current) {
      endReview();
      pause();
      return;
    }
    if (wantPlay.current && !masterPlayer()?.video.paused) pause();
    else play();
  };

  const nudge = (sec: number) => {
    endReview();
    const w = currentWall();
    // ±1 s is a small move (seekWall `lazy`), ±10 s a jump
    if (w !== null) seekWall(w + sec * 1000, undefined, Math.abs(sec) < 2 ? "settle" : undefined);
  };

  /** One frame forward or back (paused), from the frame actually on screen.
   *  The fastest camera on screen that recorded this moment sets the step (a
   *  60 fps detector camera steps 1/60 s; the 25 fps cameras hold their frame
   *  until their next one is due). The step starts from the moment the clock
   *  shows, which that camera's picture may not be on yet (below). */
  const step = (n: number) => {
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
    let t: number;
    if (tw !== null && (following || Math.abs(v.currentTime - tw) > 1 / fps)) {
      const f = m.frameTime;
      t =
        f !== null && Math.abs(tw - f) < STEP_GRID_SEC
          ? f + (Math.floor((tw - f) * fps + 1e-6) + n + 0.5) / fps
          : tw + n / fps;
    } else {
      t =
        !v.seeking && m.frameTime !== null && Math.abs(m.frameTime - v.currentTime) < 1 / fps
          ? m.frameTime + (n + 0.5) / fps
          : v.currentTime + n / fps;
    }
    const w = m.wallAt(t);
    if (w !== null) seekWall(w, false, "settle");
  };

  const replayLast = (sec: number) => {
    endReview();
    const until = limits().until;
    if (until === null) return;
    seekWall(until - sec * 1000, true);
    showStinger("Replay", `last ${sec} s`);
  };
  const goLive = () => {
    endReview();
    const until = limits().until;
    if (until !== null) seekWall(until - LIVE_LAG_SEC * 1000, true);
  };

  // ---- broadcast touches ----
  const showStinger = (title: string, sub?: string) => {
    if (stingerTimer.current) clearTimeout(stingerTimer.current);
    setStinger({ key: Date.now(), title, sub });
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
    showStinger("Incident", fmtClock(w));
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
  const labelOf = (path: string) => cams.find((c) => c.path === path)?.label ?? path;
  /** A point from LEAD_MS before its deciding contact, playing at the speed chosen. */
  const goToPoint = (p: CourtPoint) => {
    endReview();
    seekWall(p.start, true);
    showStinger(`Point ${p.n}`, `${p.team_name} · ${p.score}`);
  };
  /** Stop on a call's contact frame; paused there, its verdict shows over the pictures (verdictNow). */
  const goToContact = (c: CourtCall) => {
    endReview();
    seekWall(c.at, false);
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
    showStinger("VAR review", mode === "rock" ? "back and forth" : "loop");
  };

  const changeRate = (r: number) => {
    rateRef.current = r;
    setRateState(r);
    for (const p of Object.values(players.current)) p.video.playbackRate = r;
  };

  const setFocus = (f: string) => {
    focusRef.current = f;
    setFocusState(f);
    const w = currentWall();
    for (const cam of cams) {
      const p = players.current[cam.path];
      if (!p) continue;
      const shown = shownIn(f, cam);
      if (!shown) {
        // a hidden camera stops downloading and decoding
        held.current[cam.path] = false;
        p.setLoading(false);
        p.video.pause();
      } else if (!p.isLoading()) {
        // back in view: aligned to the moment on screen before it downloads
        // again (resuming first would fetch where it stopped)
        held.current[cam.path] = true;
      }
    }
    if (cams.some((c) => c.path === f)) master.current = f;
    if (w !== null) seekWall(w);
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
      setAlign((a) => ({ ...a, busy: false, msg: `Saved: ${((data.offsetMs ?? 0) / 1000).toFixed(3)} s` }));
    } catch (e) {
      setAlign((a) => ({ ...a, busy: false, msg: `Not saved: ${(e as Error).message}` }));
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
    scrub.current = { wasPlaying: wantPlay.current, timer: null };
    for (const p of Object.values(players.current)) p.video.pause();
  };
  const onScrub = (ms: number) => {
    const s = scrub.current;
    if (!s) return;
    if (s.timer) clearTimeout(s.timer);
    const m = masterPlayer();
    const t = m?.timeAt(ms);
    if (m && t !== null && t !== undefined && m.isBuffered(t)) {
      seekWall(ms, undefined, "settle"); // already downloaded: the picture follows the finger
    } else {
      // not downloaded yet: fetch where the finger rests, not every pixel
      s.timer = setTimeout(() => seekWall(ms), 200);
    }
  };
  const onCommit = (ms: number) => {
    const s = scrub.current;
    if (s?.timer) clearTimeout(s.timer);
    scrub.current = null;
    seekWall(ms, s?.wasPlaying ?? wantPlay.current);
  };

  // keyboard: space / K play-pause, J / L ten seconds, arrows one frame
  // (Shift: one second), Home oldest, End newest
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || sheet) return;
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
      else if (e.key === "Escape" && review.current) {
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

  // a background tab stops downloading; coming back resumes where it was (a camera waiting for the leading one
  // stays stopped: the tick lets it go at the moment on screen, resuming it here fetched its old position) and
  // asks for the state at once (the poll skips background tabs)
  useEffect(() => {
    const h = () => {
      for (const cam of cams) {
        const p = players.current[cam.path];
        if (!p) continue;
        if (document.hidden) {
          p.setLoading(false);
          p.video.pause();
        } else if (shownIn(focusRef.current, cam) && !held.current[cam.path]) p.setLoading(true);
      }
      if (!document.hidden) void refreshInfo();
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
    setSheet({ center: w, incident: activeMark !== null });
  };
  const saveMoment = async (label: string, len: ClipLength) => {
    if (!sheet) return;
    const w = sheet.center;
    setSheet(null);
    const until = limits().until ?? w + len.after;
    const startMs = w - len.before;
    const durationSec = Math.max(2, Math.min((len.before + len.after) / 1000, (until - startMs) / 1000));
    setSave({ status: "saving" });
    setCopied(false);
    try {
      const res = await fetch("/api/clips", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ courtSlug: court.slug, start: new Date(startMs).toISOString(), durationSec, label }),
      });
      const data = (await res.json()) as { clip?: SerializedClip; error?: string };
      if (!res.ok || !data.clip) throw new Error(data.error ?? res.statusText);
      setSave({ status: "done", clip: data.clip });
      setFlashKey((k) => k + 1);
    } catch (e) {
      setSave({ status: "error", msg: (e as Error).message });
    }
  };
  // the "moment saved" note goes away by itself
  useEffect(() => {
    if (save.status !== "done") return;
    const t = setTimeout(() => setSave((s) => (s.status === "done" ? { status: "idle" } : s)), 12_000);
    return () => clearTimeout(t);
  }, [save.status]);

  const copyShare = async () => {
    if (!save.clip) return;
    const url = `${window.location.origin}/share/${save.clip.shareToken}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
    } catch {
      window.prompt("Copy this link", url);
    }
  };

  // the interval tick, the players' callbacks and the mount effects call the latest actions
  useEffect(() => {
    act.current = { seekWall, showStinger, onFragLoaded };
  });

  type FsDoc = Document & { webkitFullscreenElement?: Element | null; webkitExitFullscreen?: () => Promise<void> | void };
  type FsEl = HTMLElement & { webkitRequestFullscreen?: () => Promise<void> | void };
  const leaveFull = () => {
    const doc = document as FsDoc;
    if (doc.fullscreenElement ?? doc.webkitFullscreenElement) void (doc.exitFullscreen ?? doc.webkitExitFullscreen)?.call(doc);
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
    const inFs = doc.fullscreenElement ?? doc.webkitFullscreenElement ?? null;
    if (fullCam !== null || inFs) {
      leaveFull();
      return;
    }
    const el = consoleRef.current as FsEl | null;
    focusBeforeFull.current = focusRef.current;
    setFullCam(path);
    if (focusRef.current !== path) setFocus(path);
    const req = el?.requestFullscreen ?? el?.webkitRequestFullscreen;
    if (el && req) {
      try {
        void Promise.resolve(req.call(el)).catch(() => {});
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

  const wall = ui.wall;
  const atLive = ui.playing && wall !== null && ui.until !== null && ui.until - wall < (LIVE_LAG_SEC + 4) * 1000;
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
        calls.push({ ...m, at, sideName: sideLabel(g.sides, m.side) });
      }
      for (const m of g.marks) {
        if (m.type !== "point") continue;
        const at = m.t + off(m.cam);
        const contact = m.key ? (callAt.get(m.key) ?? null) : null;
        points.push({ ...m, at, contact, start: (contact ?? at - 6000) - LEAD_MS, sideName: sideLabel(g.sides, m.side), run: g.run });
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
  }, [markGames, info, draftTick, ui.from, ui.until]);
  const verdictNow = verdictAt(barCalls, wall);
  const reviewWindow: [number, number] | null = reviewUi
    ? [reviewUi.mark - REVIEW_BEFORE_MS, reviewUi.mark + REVIEW_AFTER_MS]
    : null;
  const badge = reviewMode ? "VAR review" : atLive ? "Live" : "Replay";

  const here = cams.filter((c) => isHere(c, info));
  const groups = [...new Set(here.map((c) => c.group ?? "var"))];
  const detectorHere = here.filter((c) => (c.group ?? "var") === "detector");
  // a camera with the court PC's drawings: a fixed layer, or minutes of moving ones
  const overlayOf = (path: string) => {
    const a = overlayAvail[path];
    return a && (a.static || a.first !== null) ? a : undefined;
  };
  const overlayHere = here.some((c) => overlayOf(c.path));
  // a focused camera that is no longer in the buffer: show everything instead
  const focusNow = here.some((c) => shownIn(focus, c)) ? focus : "all";
  const shownCams = here.filter((c) => shownIn(focusNow, c));
  const fullShown = fullCam !== null && shownCams.some((c) => c.path === fullCam);
  const gridClass = gridFor(fullShown ? 1 : shownCams.length);

  // ---- why nothing is drawn: a line under the top strip while a switch is on and the moment on screen has
  // nothing to draw (2026-12-07: "I clicked and nothing happened"), with the one tap that fixes it ----
  type Note = { key: string; text: string; action?: { label: string; run: () => void } };
  const overlayNote = ((): Note | null => {
    if (!overlays.drawings && !overlays.analytics) return null;
    const withOv = here.filter((c) => overlayOf(c.path));
    if (!withOv.length) return null;
    const shownOv = shownCams.filter((c) => overlayOf(c.path));
    if (!shownOv.length) {
      const det = withOv.some((c) => (c.group ?? "var") === "detector");
      return {
        key: "focus",
        text: det
          ? "The drawings are on the high-speed cameras, and none of them is on screen."
          : "None of the cameras on screen has drawings.",
        action: {
          label: det ? "Show the high-speed cameras" : "Show all cameras",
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
          text: "On the high-speed cameras, Analytics shows the last call. The ball and the calls themselves are under Drawings.",
          action: { label: "Turn on Drawings", run: () => toggleOverlay("drawings") },
        };
      }
      return null;
    }
    if (!spans.length) {
      if (!analyticsOnly && staticOnScreen) return null; // the wall and the box are drawn: something to see
      return { key: "none", text: "Nothing to draw yet: the court computer sends the ball and the calls while a game runs." };
    }
    const next = spans.find(([a]) => a > wall) ?? spans[spans.length - 1];
    const where =
      spans.length === 1
        ? `from ${fmtClock(spans[0][0])} to ${fmtClock(spans[0][1])}`
        : `in ${spans.length} stretches between ${fmtClock(spans[0][0])} and ${fmtClock(spans[spans.length - 1][1])}`;
    return {
      key: `away|${spans.length}`,
      text:
        (!analyticsOnly && staticOnScreen ? "Only the wall and the box at this moment. " : "Nothing drawn at this moment. ") +
        `The ball and the calls are drawn ${where}.`,
      action: { label: `Go to ${fmtClock(next[0])}`, run: () => seekWall(Math.max(next[0] - 1000, ui.from ?? next[0]), true) },
    };
  })();
  // (draftTick changes with every Align nudge, so these numbers re-render)
  const alignFps = shownFps(align.camera);
  const alignOff = align.camera && draftTick >= 0 ? currentOffset(align.camera) : 0;
  const alignUnsaved = align.camera ? drafts.current[align.camera] !== undefined : false;

  return (
    <div
      ref={consoleRef}
      className={`console flex flex-col overflow-y-auto select-none ${fullShown ? "fixed inset-0 z-[60]" : ""}`}
      style={{
        height: fullShown ? "100dvh" : "calc(100dvh - var(--chrome-top))",
        background: fullShown ? "var(--bg)" : undefined,
        paddingTop: fullShown ? "env(safe-area-inset-top)" : undefined,
      }}
    >
      {/* top strip: name, clock and status on one row; on narrow screens the
          camera switch wraps to its own full-width row with equal buttons */}
      <div
        className={`shrink-0 flex flex-wrap items-center gap-x-2 gap-y-1 px-2 sm:px-3 py-1.5 ${fullShown ? "short:!hidden" : ""}`}
        style={{ borderBottom: "1px solid var(--line)" }}
      >
        <Link href="/courts" className="grid place-items-center h-8 w-8 -ml-1 rounded-full muted hover:!text-[var(--accent)]" aria-label="back to courts">
          <ChevronLeft className="icon" aria-hidden />
        </Link>
        <span className="display text-xl sm:text-2xl pt-0.5 truncate min-w-0">{court.name}</span>
        <span
          data-clock
          className="text-sm sm:text-base font-semibold tabular-nums flex-1 min-w-0 text-right sm:text-left sm:flex-none tracking-tight"
        >
          {wall !== null ? `${fmtClock(wall)}.${centis(wall)}` : "--:--:--"}
        </span>
        {/* how far behind the newest moment, broadcast style; LIVE at the edge */}
        <span
          className={`pill tabular-nums ${!ui.until ? "pill-bad" : atLive ? "pill-live" : "pill-ok"}`}
          title={ui.until ? `newest moment ${fmtClock(ui.until)}` : undefined}
        >
          {ui.until ? (
            atLive ? (
              <>
                <span className="dot live" />
                Live
              </>
            ) : wall !== null ? (
              fmtBehind(ui.until - wall)
            ) : (
              `until ${fmtClock(ui.until)}`
            )
          ) : anyRecording ? (
            "loading"
          ) : (
            "no recording"
          )}
        </span>
        {/* a 320 px phone: the camera menu starts the second row, with the drawing icons beside it */}
        {here.length > 1 && <div className="hidden max-[359px]:block basis-full h-0" aria-hidden />}
        {here.length > 1 && (
          <div className="flex gap-1 basis-full max-[359px]:basis-0 max-[359px]:grow max-[359px]:min-w-0 sm:basis-auto sm:ml-auto items-center">
            <button
              className="seg !text-xs !min-h-8 px-2 flex-1 max-[359px]:flex-none sm:flex-none whitespace-nowrap"
              aria-pressed={focusNow === "all"}
              onClick={() => setFocus("all")}
            >
              {here.length === 2 ? "Both" : "All"}
            </button>
            {groups.length > 1 &&
              groups.map((g) => (
                <button
                  key={g}
                  className="seg !text-xs !min-h-8 px-2 flex-1 sm:flex-none whitespace-nowrap max-[359px]:!hidden"
                  aria-pressed={focus === `group:${g}`}
                  onClick={() => setFocus(`group:${g}`)}
                >
                  {g === "var" ? "VAR" : "Detector"}
                </button>
              ))}
            {here.length === 2 ? (
              here.map((cam) => (
                <button
                  key={cam.path}
                  className="seg !text-xs !min-h-8 px-2 flex-1 sm:flex-none min-w-0 truncate"
                  aria-pressed={focus === cam.path}
                  onClick={() => setFocus(cam.path)}
                >
                  {cam.label}
                </button>
              ))
            ) : (
              <select
                aria-label="show one camera"
                className="!text-xs !min-h-8 px-1 flex-1 sm:flex-none min-w-0 max-[359px]:min-w-[6rem] short:max-w-[8.5rem] rounded-lg"
                style={
                  here.some((c) => c.path === focus)
                    ? { background: "var(--accent)", color: "var(--on-accent)", borderColor: "transparent" }
                    : { background: "transparent" }
                }
                value={here.some((c) => c.path === focus) ? focus : ""}
                onChange={(e) => e.target.value && setFocus(e.target.value)}
              >
                <option value="">One camera…</option>
                {here.map((cam) => (
                  <option key={cam.path} value={cam.path}>
                    {cam.label}
                  </option>
                ))}
              </select>
            )}
            <button
              className="seg !text-xs !min-h-8 px-2 whitespace-nowrap max-[399px]:!hidden short:!hidden"
              aria-pressed={align.open}
              onClick={() => (align.open ? setAlign((a) => ({ ...a, open: false })) : openAlign())}
              title="Line a camera up with the others"
            >
              Align
            </button>
          </div>
        )}
        {/* what the court computer drew: always named (an icon alone read as nothing to the owner, 2026-12-07);
            a row of its own on a phone, the end of the strip from 640 px; icons only on a phone on its side,
            where a third row left the pictures 110 px tall, and on a 320 px phone beside the camera menu
            (Drawn video, a desk task, not on those two) */}
        {(overlayHere || detectorHere.length > 0) && (
          <div
            className="flex gap-1 items-center basis-full max-[359px]:basis-auto sm:basis-auto order-last"
            role="group"
            aria-label="What the court computer drew"
          >
            {overlayHere && (
              <>
                <button
                  className="seg !text-xs !min-h-8 px-2 flex-1 sm:flex-none whitespace-nowrap inline-flex items-center justify-center gap-1"
                  aria-pressed={overlays.drawings}
                  aria-label="Drawings"
                  onClick={() => toggleOverlay("drawings")}
                  title="Drawings: the wall and the box, the ball and every IN / OUT call (and on the club cameras the court lines and the players), drawn over the pictures"
                >
                  <VectorSquare className="icon" aria-hidden />
                  <span className="short:hidden max-[359px]:hidden">Drawings</span>
                </button>
                <button
                  className="seg !text-xs !min-h-8 px-2 flex-1 sm:flex-none whitespace-nowrap inline-flex items-center justify-center gap-1"
                  aria-pressed={overlays.analytics}
                  aria-label="Analytics"
                  onClick={() => toggleOverlay("analytics")}
                  title="Analytics: the last call on the high-speed cameras; on the club cameras the court from above, the rally, the last shot and the distances"
                >
                  <ChartNoAxesColumnIncreasing className="icon" aria-hidden />
                  <span className="short:hidden max-[359px]:hidden">Analytics</span>
                </button>
              </>
            )}
            {detectorHere.length > 0 && (
              <button
                className="seg !text-xs !min-h-8 px-2 flex-1 sm:flex-none whitespace-nowrap inline-flex items-center justify-center gap-1 short:!hidden max-[359px]:!hidden"
                aria-pressed={drawnOpen}
                aria-label="Drawn video"
                onClick={() => setDrawnOpen((o) => !o)}
                title="Drawn video: the court computer renders the high-speed cameras with the wall, the ball and every call burned in (slower: only when the court computer is on and free)"
              >
                <Pencil className="icon" aria-hidden />
                <span className="short:hidden max-[359px]:hidden">Drawn video</span>
              </button>
            )}
          </div>
        )}
      </div>

      {overlayNote && noteClosed !== overlayNote.key && !drawnOpen && (
        <div
          className="shrink-0 flex flex-wrap items-center gap-x-2 gap-y-1 px-2 sm:px-3 py-1 text-xs"
          style={{ borderBottom: "1px solid var(--line)", background: "var(--panel)" }}
          role="status"
        >
          <Info className="h-3.5 w-3.5 shrink-0" aria-hidden style={{ color: "var(--accent)" }} />
          <span className="min-w-0 flex-1">{overlayNote.text}</span>
          {overlayNote.action && (
            <button className="btn-accent !text-xs !min-h-8 px-2 whitespace-nowrap" onClick={overlayNote.action.run}>
              {overlayNote.action.label}
            </button>
          )}
          <button className="!min-h-8 !min-w-8 !px-1.5" aria-label="close this note" onClick={() => setNoteClosed(overlayNote.key)}>
            <X className="icon" aria-hidden />
          </button>
        </div>
      )}

      {(infoError || engine === null) && (
        <div className="alert shrink-0 text-sm px-3 py-1.5">
          {engine === null ? "This browser cannot play the replay stream." : infoError}
        </div>
      )}

      {align.open && (
        <div
          className="shrink-0 flex flex-wrap items-center gap-1.5 px-2 sm:px-3 py-1.5 text-sm"
          style={{ borderBottom: "1px solid var(--line)", background: "var(--panel)" }}
        >
          <span className="text-xs" style={{ color: "var(--muted)" }}>
            Pause on a clear moment (the ball hitting the floor or the glass), then move this camera until it shows
            the same moment as the others:
          </span>
          <select
            aria-label="camera to align"
            className="!text-xs !min-h-8 px-1 rounded"
            value={align.camera}
            onChange={(e) => setAlign((a) => ({ ...a, camera: e.target.value, msg: undefined }))}
          >
            {here.map((cam) => (
              <option key={cam.path} value={cam.path}>
                {cam.label}
              </option>
            ))}
          </select>
          {[-1000, -100].map((d) => (
            <button key={d} className="!text-xs !min-h-8 px-2" onClick={() => shiftAlign(d)}>
              {d / 1000} s
            </button>
          ))}
          <button className="!text-xs !min-h-8 px-2" onClick={() => shiftAlign(-1000 / alignFps)} title="one frame earlier">
            − frame
          </button>
          <span className="font-mono text-xs tabular-nums px-1">
            {(alignOff / 1000).toFixed(3)} s{alignUnsaved ? " (not saved)" : ""}
          </span>
          <button className="!text-xs !min-h-8 px-2" onClick={() => shiftAlign(1000 / alignFps)} title="one frame later">
            + frame
          </button>
          {[100, 1000].map((d) => (
            <button key={d} className="!text-xs !min-h-8 px-2" onClick={() => shiftAlign(d)}>
              +{d / 1000} s
            </button>
          ))}
          <button
            className="btn-brand !text-xs !min-h-8 px-2"
            disabled={!alignUnsaved || align.busy}
            onClick={() => void saveAlign()}
          >
            {align.busy ? "Saving…" : "Save for everyone"}
          </button>
          <button className="!text-xs !min-h-8 px-2" disabled={!alignUnsaved} onClick={resetAlign}>
            Undo
          </button>
          {align.msg && <span className="text-xs">{align.msg}</span>}
        </div>
      )}

      {/* cameras: grow to fill, but never collapse below a usable height;
          if the controls need more room than the screen has, the page scrolls */}
      {detectorHere.length > 0 && (
        <DrawnPanel
          court={court.slug}
          cams={detectorHere}
          open={drawnOpen}
          getWall={currentWall}
          getNewest={() => limits().until}
          onClose={() => setDrawnOpen(false)}
        />
      )}
      <div
        className={`tiles relative flex-1 grid gap-1 p-1 ${gridClass} ${drawnOpen && detectorHere.length > 0 ? "hidden" : ""}`}
        style={{ minHeight: "var(--tiles-min)" }}
      >
        {/* broadcast overlays: out of the grid flow (absolute), never in the way of a finger */}
        {stinger && (
          <div key={stinger.key} className="stinger" aria-live="polite">
            <div className="stinger-band stinger-band-2" />
            <div className="stinger-band" />
            <div className="stinger-text">
              <span className="display text-4xl sm:text-6xl">{stinger.title}</span>
              {stinger.sub && <span className="stinger-sub">{stinger.sub}</span>}
            </div>
          </div>
        )}
        {verdictNow && !ui.playing && (
          // the in/out system's call of the contact on screen, while paused there (components/points-strip.tsx)
          <div className="verdict-card" role="status" aria-live="polite">
            <span className="verdict-label">In/out system</span>
            <span className="verdict-row">
              <span className={`verdict-call display ${verdictNow.call === "IN" ? "is-in" : "is-out"}`}>{verdictNow.call}</span>
              <span className="verdict-text">
                <b>{verdictText(verdictNow, labelOf).head.slice(verdictNow.call.length + 3)}</b>
                <span>{verdictText(verdictNow, labelOf).how}</span>
              </span>
            </span>
          </div>
        )}
        {flashKey > 0 && <div key={flashKey} className="shutter-flash" aria-hidden />}
        {save.status === "done" && save.clip && (
          <div className="toast glass" role="status">
            <span className="toast-check">
              <Check className="h-4 w-4" aria-hidden strokeWidth={3} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block display text-xl leading-none">Moment saved</span>
              <span className="block text-xs muted truncate">{save.clip.label || "Saved moment"}</span>
            </span>
            <button className="btn-brand !min-h-9 !px-3 text-sm inline-flex items-center gap-1.5" onClick={() => void copyShare()}>
              {copied ? <Check className="icon" aria-hidden /> : <Link2 className="icon" aria-hidden />}
              {copied ? "Copied" : "Link"}
            </button>
            <a href={`/clips/${save.clip.id}`} className="btn btn-ghost !min-h-9 !px-3 text-sm">
              Open
            </a>
            <button className="!min-h-9 !px-2" aria-label="close" onClick={() => setSave({ status: "idle" })}>
              <X className="icon" aria-hidden />
            </button>
          </div>
        )}
        {cams.map((cam) => {
          const t = ui.tiles[cam.path] ?? { kind: "loading" };
          const isFull = fullCam === cam.path;
          const shown = shownIn(focusNow, cam) && isHere(cam, info);
          const ov = shown ? overlayOf(cam.path) : undefined;
          const getPlayer = () => players.current[cam.path];
          return (
            <div
              key={cam.path}
              ref={(el) => {
                tileRefs.current[cam.path] = el;
              }}
              className={`tile relative min-h-0 rounded-lg overflow-hidden ${shown && (!fullShown || isFull) ? "" : "hidden"}`}
              style={{ background: "#000", border: isFull ? "none" : "1px solid var(--line)" }}
            >
              <ZoomPan className="w-full h-full">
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
              </ZoomPan>
              {/* Analytics: the tile's corner, not zoomed */}
              {ov && overlays.analytics && <OverlayCanvas camera={cam.path} layer="hud" getPlayer={getPlayer} avail={ov} />}
              {isFull && here.length > 1 ? (
                // full screen: the other angles one tap away, on the same moment (, and . on a keyboard)
                <div className="absolute left-2 top-2 z-10 flex items-center gap-1">
                  <button className="zoom-btn !px-2" onClick={() => switchFull(-1)} aria-label="previous camera" title="Previous camera (,)">
                    <ChevronLeft className="icon" aria-hidden />
                  </button>
                  <div className="tile-label pointer-events-none">
                    {cam.label}
                    {shownFps(cam.path) > 30 ? ` · ${shownFps(cam.path)} fps` : ""}
                  </div>
                  <button className="zoom-btn !px-2" onClick={() => switchFull(1)} aria-label="next camera" title="Next camera (.)">
                    <ChevronRight className="icon" aria-hidden />
                  </button>
                </div>
              ) : (
                <div className="absolute left-2 top-2 tile-label pointer-events-none">
                  {cam.label}
                  <span className="tile-extra">{shownFps(cam.path) > 30 ? ` · ${shownFps(cam.path)} fps` : ""}</span>
                  {align.open && align.camera === cam.path ? " · aligning" : ""}
                </div>
              )}
              {isFull && cam.group === "detector" && (
                <HiFpsPill on={hifpsOn} status={hifps?.path === cam.path ? hifps.status : null} onToggle={toggleHifps} />
              )}
              <button
                className="tile-full !min-h-9 !min-w-9 !px-2 absolute right-2 bottom-2 z-10 rounded-full glass inline-flex items-center justify-center"
                aria-label={isFull ? "leave full screen" : `${cam.label} full screen`}
                title={isFull ? "Leave full screen (Esc or F)" : "Full screen (F)"}
                onClick={() => toggleFull(cam.path)}
              >
                {isFull ? <Minimize2 className="icon" aria-hidden /> : <Maximize2 className="icon" aria-hidden />}
              </button>
              {/* a maximized camera keeps the whole control bar below it (the console is what is full screen) */}
              {t.kind === "ok" && (
                <div className={`tile-badge ${reviewMode ? "is-review" : atLive ? "is-live" : ""}`} aria-hidden>
                  {atLive && !reviewMode && <span className="dot live" />}
                  {reviewMode === "rock" && <ArrowLeftRight className="h-3 w-3" />}
                  {reviewMode === "loop" && <Repeat className="h-3 w-3" />}
                  {badge}
                  {rate < 1 ? ` · ${rate}×` : ""}
                </div>
              )}
              {t.kind !== "ok" ? (
                <div
                  className="absolute inset-0 grid place-items-center text-sm pointer-events-none px-6 text-center"
                  style={{ color: "var(--muted)", background: t.kind === "gap" ? "rgba(0,0,0,0.55)" : undefined }}
                >
                  {t.kind === "loading" ? "Loading…" : t.msg}
                </div>
              ) : (
                t.waiting && (
                  <div className="absolute inset-0 grid place-items-center pointer-events-none">
                    <span
                      className="w-9 h-9 rounded-full border-[3px] animate-spin"
                      style={{ borderColor: "rgba(255,255,255,0.25)", borderTopColor: "var(--accent)" }}
                      aria-label="loading"
                    />
                  </div>
                )
              )}
            </div>
          );
        })}
      </div>

      {/* bottom bar */}
      <div
        className="shrink-0 px-2 sm:px-3 pt-1.5 sm:pt-2 space-y-1.5 sm:space-y-2"
        style={{
          borderTop: "1px solid var(--line)",
          background: "var(--panel)",
          paddingBottom: "max(0.4rem, env(safe-area-inset-bottom))",
        }}
      >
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
            hideShort={shownMarks.length > 0}
          />
        )}

        {shownMarks.length > 0 && (
          // the incident strip: step through marked moments and review one
          <div className="controls-row no-scrollbar flex items-center gap-1 text-sm overflow-x-auto">
            <span className={`pill ${reviewMode ? "pill-live" : "pill-quiet"} !py-1 max-[399px]:!hidden`}>
              <Flag className="h-3 w-3" aria-hidden />
              <span className="tabular-nums">
                {markIndex >= 0 ? markIndex + 1 : "–"}/{shownMarks.length}
              </span>
            </span>
            <button className="!min-h-9 !min-w-9 !px-1.5" onClick={() => shiftMark(-1)} disabled={markIndex <= 0} aria-label="previous incident" title="previous incident ([)">
              <ChevronLeft className="icon" aria-hidden />
            </button>
            <button
              className="!min-h-9 !px-2 font-semibold tabular-nums"
              onClick={() => activeMark !== null && goToMark(activeMark)}
              disabled={activeMark === null}
              title="go to this incident"
            >
              {activeMark !== null ? `${fmtClock(activeMark)}.${centis(activeMark)}` : "pick one"}
            </button>
            <button
              className="!min-h-9 !min-w-9 !px-1.5"
              onClick={() => shiftMark(1)}
              disabled={markIndex >= shownMarks.length - 1}
              aria-label="next incident"
              title="next incident (])"
            >
              <ChevronRight className="icon" aria-hidden />
            </button>
            <span className="flex-1" />
            <button
              className="seg !min-h-9 !min-w-9 !px-2 inline-flex items-center gap-1"
              aria-pressed={reviewMode === "loop"}
              aria-label="Loop"
              onClick={() => toggleReview("loop")}
              disabled={!ready}
              title="Loop the incident, 2 s before to 1 s after (O)"
            >
              <Repeat className="icon" aria-hidden />
              <span className="hidden sm:inline">Loop</span>
            </button>
            <button
              className="seg !min-h-9 !min-w-9 !px-2 inline-flex items-center gap-1"
              aria-pressed={reviewMode === "rock"}
              aria-label="Rock"
              onClick={() => toggleReview("rock")}
              disabled={!ready}
              title="Rock the incident back and forth (R)"
            >
              <ArrowLeftRight className="icon" aria-hidden />
              <span className="hidden sm:inline">Rock</span>
            </button>
            <button className="!min-h-9 !min-w-9 !px-1.5" onClick={removeMark} disabled={activeMark === null} aria-label="remove incident" title="remove this incident">
              <X className="icon" aria-hidden />
            </button>
          </div>
        )}

        {scrubVisible && ui.from !== null && ui.until !== null && ui.until > ui.from && (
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
          />
        )}

        {/* the control deck. Phones and desks: three groups that wrap. Tablets (app/globals.css "Tablets"): two
            full rows, the same upright and on its side -- moving in time + the speeds, then replay / live /
            mark + timeline / save -- every button stretched to fill its row */}
        <div className="controls-row control-deck flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
          <div className="cg-transport flex gap-1">
            <button onClick={() => nudge(-10)} disabled={!ready} title="back ten seconds (J)" className="tabular-nums">
              −10
            </button>
            <button onClick={() => nudge(-1)} disabled={!ready} title="back one second (Shift+←)" className="max-[359px]:!hidden short:!hidden">
              −1s
            </button>
            <button onClick={() => step(-1)} disabled={!ready} title="back one frame (←)" aria-label="back one frame">
              <StepBack className="icon" aria-hidden />
            </button>
            <button
              onClick={togglePlay}
              disabled={!ready}
              className="play-btn font-semibold min-w-16 sm:min-w-24 inline-flex items-center justify-center gap-1.5"
              style={{ background: "var(--text)", color: "var(--bg)", borderColor: "transparent" }}
              aria-label={reviewMode ? "Stop review" : ui.playing ? "Pause" : "Play"}
            >
              {reviewMode ? (
                <Square className="icon" aria-hidden fill="currentColor" />
              ) : ui.playing ? (
                <Pause className="icon" aria-hidden fill="currentColor" />
              ) : (
                <Play className="icon" aria-hidden fill="currentColor" />
              )}
              <span className="hidden sm:inline">{reviewMode ? "Stop" : ui.playing ? "Pause" : "Play"}</span>
            </button>
            <button onClick={() => step(1)} disabled={!ready} title="forward one frame (→)" aria-label="forward one frame">
              <StepForward className="icon" aria-hidden />
            </button>
            <button onClick={() => nudge(1)} disabled={!ready} title="forward one second (Shift+→)" className="max-[359px]:!hidden short:!hidden">
              +1s
            </button>
            <button onClick={() => nudge(10)} disabled={!ready} title="forward ten seconds (L)" className="tabular-nums">
              +10
            </button>
          </div>

          <div className="cg-replay flex gap-1">
            {[10, 30, 60].map((s) => (
              <button
                key={s}
                onClick={() => replayLast(s)}
                disabled={!ready}
                className="btn-accent whitespace-nowrap inline-flex items-center gap-1"
                title={`Replay the last ${s} seconds`}
              >
                <RotateCcw className="icon" aria-hidden />
                {s}s
              </button>
            ))}
            <button
              onClick={goLive}
              disabled={!ready}
              className={`font-semibold whitespace-nowrap inline-flex items-center gap-1.5 ${atLive ? "btn-live" : ""}`}
              title="Back to the newest moment (End)"
            >
              <span className={`dot ${atLive ? "" : "live"}`} style={atLive ? { background: "#fff" } : undefined} />
              Live
            </button>
            <button
              onClick={markNow}
              disabled={!ready}
              className="whitespace-nowrap inline-flex items-center gap-1.5"
              title="Mark this moment as an incident (M)"
              aria-label="Mark incident"
            >
              <Flag className="icon" aria-hidden style={{ color: "var(--accent)" }} />
              <span className="hidden sm:inline">Mark</span>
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
              aria-label={`speed ${rate}×, tap for the next`}
              title="Speed: tap for the next"
            >
              {rate}×
            </button>
            </div>
            <div className="cg-tools flex items-center gap-1">
            <button
              onClick={() => setScrubVisible((v) => !v)}
              className="text-sm ml-1 max-[359px]:!hidden short:!hidden"
              title="show or hide the timeline"
              aria-label="timeline"
              aria-pressed={scrubVisible}
              style={scrubVisible ? undefined : { color: "var(--muted)" }}
            >
              <ChartGantt className="icon" aria-hidden />
            </button>
            <button
              onClick={openSave}
              disabled={!ready || save.status === "saving"}
              className="btn-brand whitespace-nowrap inline-flex items-center gap-1.5"
              title="Save this moment and get a share link (S)"
            >
              <BookmarkPlus className="icon" aria-hidden />
              {save.status === "saving" ? "Saving…" : "Save"}
            </button>
            </div>
          </div>
        </div>

        {save.status === "error" && (
          <div className="text-sm" style={{ color: "var(--danger-text)" }}>
            Could not save: {save.msg}
          </div>
        )}
        <p className="text-xs hidden md:desk:block short:!hidden" style={{ color: "var(--muted)" }}>
          Drag the bar to any moment (All / 30m / 5m / 1m zooms it) · Space or K: play or pause · J / L: ten
          seconds · ← →: one frame · Shift + ← →: one second · M: mark an incident · O: loop it · R: rock it back and
          forth · [ ]: previous / next incident · P / N: previous / next point · C: the contact · S: save · F: full screen (, . other cameras) · Ctrl + scroll, pinch
          or the + − buttons to zoom · drag to pan · double-click to zoom or reset.
        </p>
      </div>

      {sheet && (
        <SaveSheet
          center={sheet.center}
          incident={sheet.incident}
          onCancel={() => setSheet(null)}
          onSave={(label, len) => void saveMoment(label, len)}
        />
      )}
    </div>
  );
}

/** The maximized detector camera's 120 fps switch, saying what the view is doing (components/hifps-layer.tsx). */
function HiFpsPill({ on, status, onToggle }: { on: boolean; status: HiFpsStatus | null; onToggle: () => void }) {
  const showing = on && status?.mode === "showing";
  const text = !on
    ? "120 fps off"
    : status?.mode === "showing"
      ? `${status.fps} fps`
      : status?.mode === "waiting"
        ? "120 fps…"
        : status?.mode === "unavailable"
          ? "120 fps unavailable"
          : "120 fps";
  const detail = !on
    ? "Tap for the court computer's full picture, every frame, when paused or slowed down"
    : status?.mode === "waiting" || status?.mode === "unavailable"
      ? status.msg
      : status?.mode === "showing"
        ? "The court computer's own recording: every frame, full size. Tap to turn it off"
        : "Pause or slow down: the court computer sends the full picture, every frame";
  return (
    <div className="absolute left-2 top-12 z-10 flex flex-col items-start gap-1 max-w-[70%] pointer-events-none">
      <button
        className={`pointer-events-auto !min-h-9 !px-3 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 ${showing ? "btn-accent" : "glass"}`}
        aria-pressed={on}
        aria-label={on ? "120 fps view on: tap to turn it off" : "120 fps view off: tap to turn it on"}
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

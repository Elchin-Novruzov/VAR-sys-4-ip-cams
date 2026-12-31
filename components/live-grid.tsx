"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import {
  ArrowLeft, ChevronDown, ChevronLeft, ChevronRight, Columns2, Focus, Gauge, Grid2X2, History,
  Maximize2, Minimize2, Pause, Play, RotateCcw, RotateCw,
} from "lucide-react";
import type Hls from "hls.js";
import type { ErrorData, LevelDetails } from "hls.js";
import { openingLoaders } from "@/lib/live-opening-client";
import { hlsWorkerConfig, loadHls } from "@/lib/hls-loader";
import { livePlan, partDelay, pastGaps, preferParts, Stuck, STUCK_LOOK_MS, type Cadence, type Plan } from "@/lib/live-transport";
import { cannotShow, watchFormat } from "@/lib/video-format";
import type { CameraConfig, CourtConfig } from "@/lib/types";
import { useLang, useT } from "@/lib/i18n/client";
import { camLabel } from "@/lib/i18n/translate";
import type { Key } from "@/lib/i18n/dictionary";
import { ZoomPan } from "./zoom-pan";
import { BallLoader } from "./ball-loader";
import { LiveRewindBar } from "./live-rewind-bar";
import { CourtScore } from "./court-score";
import { CourtSwitch } from "./court-switch";
import { useBackCloses } from "./page-hooks";
import { layOnItsSide, TurnHint } from "./turn-hint";
import { useSiteMode } from "./site-mode";
import { CameraButton, CameraName, CameraSheet, useCameraChoice } from "./camera-choice";
import { SlowLine } from "./slow-line";
import { CannotShow } from "./cannot-show";
import { StandStill } from "@/lib/stand-still";
import { useStayAwake } from "@/lib/stay-awake";
import "./live-station.css";
import {
  AHEAD_CAP_S,
  LIVE_SNAP_S,
  MAX_DEPTH_S,
  REWIND_RANGE_S,
  consensus,
  depthOf,
  fmtDepth,
  handoffAgo,
  heldBehind,
  holdLiveSync,
  keptBehind,
  landingBy,
  planRewind,
  realign,
  replayHref,
  runningOut,
  spansOf,
} from "./live-rewind";

// hls.js (its light build, lib/hls-loader.ts) starts downloading as this page's code arrives, beside the page's own
// scripts: each player used to import it only once React had hydrated, and every tile waited for it.
if (typeof window !== "undefined") void loadHls().catch(() => {});

/** What the live grid needs from each tile to keep the cameras in step. `video` and `frameDate` are also what
 *  scripts/checks/live-sync-check.mjs reads through `window.__live` (development builds, `?debug` on any). */
export type LiveClock = {
  video: HTMLVideoElement;
  /** When the frame on screen reached the server (ms), or null: now minus its distance behind live. */
  frameDate: () => number | null;
  /** How far behind live the frame on screen is (s), or null. */
  latency: () => number | null;
  /** The playlist's segment size and safe partial-segment delay (s). */
  cadence: () => Cadence | null;
  /** End of the playable playlist, including parts only if hls.js is loading them. */
  listedEnd: () => number | null;
  /** Waiting for data: a stall, or a jump being fetched. */
  stalled: () => boolean;
  /** This tile's delay (s), so hls.js's own re-syncs (a tile that fell out of the playlist) land where the page
   *  wants it. */
  setTarget: (seconds: number, parts: boolean) => void;
  /** The browser's own HLS (an older iPhone): it keeps only the live playlist's few seconds, so it cannot be rewound
   *  in place. */
  native: () => boolean;
  /** How much video hls.js keeps behind the picture (s): BACK_BUFFER_S at live, less while rewound (LiveGrid). */
  setBackBuffer: (seconds: number) => void;
};

/** Live sync (since 2026-10-28, reworked 2026-12-10): every tile keeps the same moment of the court clock a fixed
 *  delay behind live, instead of every tile being slowed to the slowest one.
 *
 *  Why: the delay used to be three segments (hls.js liveSyncDurationCount 3): 3 s for a detector camera, 6 s for a
 *  club camera, whose NVR sends a keyframe every 2 s. The sync then threw the four detector tiles 3 s back into video
 *  they had never downloaded (~6 MB, a freeze right after the first pictures), and since it could only slow tiles
 *  down (0.8-0.98x), every stall pushed the whole grid further back: measured on a 20 Mbit/s line, the grid drifted
 *  15-20 s behind live, each tile stalling 1-5 s of every 12.
 *
 *  Now: one delay for all (more when a camera's picture arrives late, see livePlan). A tile behind
 *  it plays at up to 1.1x (only with a second buffered ahead: speeding up on an empty buffer is the next stall), a
 *  tile ahead at down to 0.9x; one 0.75 s or more off whose target is already downloaded jumps there (no download);
 *  one more than 5 s behind jumps forward even if that needs one. Never back into video that is not downloaded. A
 *  tile that is stalled is left out until it plays again, so it no longer drags the others back.
 *
 *  A frame is dated by its distance behind its own live edge (the newest playlist's edge plus the time since it
 *  came: what hls.js's `latency` computes; Safari's own HLS: the end of `seekable`), plus the camera's Align offset.
 *  Measured on six cameras at rest (2026-12-11): 120-300 ms apart; the reading saws by up to a segment between
 *  playlist reloads now that the tiles load whole segments.
 *
 *  Not by PROGRAM-DATE-TIME: MediaMTX 1.20.1 does write it on its live playlists, but it is not one clock across
 *  the cameras. Measured 2026-12-11 on six streams: the newest date trailed now by 1.2-6.8 s, differently per
 *  camera; lining the tiles up by it threw them 3.5-7 s apart. */
const SYNC_EVERY_MS = 500;
/** Reads as "In sync" up to this spread. */
const SYNC_OK_MS = 120;
/** On target within this (s). */
const SYNC_EASE_S = 0.04;
/** Rate steering: +-0.4x per second off target, at most +-0.1 (1.1x / 0.9x). */
const RATE_GAIN = 0.4;
const RATE_STEP_MAX = 0.1;
/** A tile behind its target speeds up only with this much video buffered ahead (s). */
const SPEEDUP_BUFFER_S = 1;
/** Off target by this much (s) with the target already downloaded: jump there (a tile back from a 1 s stall, or
 *  knocked 1 s back, is on target at once; by rate alone, 1 s takes ~9 s to read "In sync"). Well above the noise
 *  of the latency reading (tens of ms). */
const JUMP_IN_BUFFER_S = 0.75;
/** ...and the landing needs this much downloaded after it (s). */
const JUMP_LANDING_S = 0.5;
/** Behind by more than this (s): jump forward to the target even if it has to be downloaded. */
const JUMP_FORWARD_S = 5;
/** At least this long between two jumps of one tile (ms). */
const JUMP_GAP_MS = 2000;
/** Coming back from hidden this far (s) or more behind its target, a tile jumps to it before it plays. */
const RESUME_JUMP_S = 1;
/** A tile coming back whose playlist is too old to list that moment waits for the next one (LiveTile.resume), at
 *  most this long (ms), then plays from the furthest moment it knows. Normally one round trip: the first reload
 *  after a hide asks for the playlist as it is, which MediaMTX answers at once; after a hide shorter than a segment,
 *  the reload hls.js had planned comes first, within that segment (1-2 s). */
const RESUME_WAIT_MS = 3000;
/** Video kept behind the playhead (s): the reach of the instant replay in place (-10 s / -30 s move every tile back
 *  inside it, components/live-rewind.ts), and the sync's jumps back. It was 10 s: the instant replay then reloaded
 *  the replay page for exactly the seconds these buffers had just thrown away (2026-12-12). Six tiles: ~90 MB with
 *  the 60 fps / 4 Mbit/s detector copies, ~35 MB with the club's 'col' copies (25 fps / 1 Mbit/s); an iPad may still
 *  drop some of it (ManagedMediaSource), and a rewind that finds its moment gone goes to the replay page. */
const BACK_BUFFER_S = REWIND_RANGE_S;
/** Waits before starting a dropped player again (ms): 0.5, 1, 2, 4 s, then every 4 s. It was a flat 5 s, after
 *  hls.js's own retries: ~9-11 s of "Reconnecting" for a tile (readers 2026-12-10). The cap keeps a camera that is
 *  really off at one request every 4 s. */
const RETRY_MS = [500, 1000, 2000, 4000];
/** The same for a camera whose pictures this browser cannot show (lib/video-format.ts): it hardly ever changes. */
const FORMAT_RETRY_MS = 30_000;
/** A player whose MediaMTX session is gone starts again at once, but not more often than this (ms). */
const QUICK_RESTART_GAP_MS = 5000;
/** A second decode error within this (ms): start again instead of patching the decoder once more. */
const MEDIA_RECOVER_GAP_MS = 10_000;
/** A stall shows the loader after this long (ms). */
const STALL_SHOW_MS = 500;
/** Hidden longer than this (another app, the screen off), the players stop downloading and start afresh when the
 *  page is back (ms): their sessions may be gone and their pictures are old. Until then nothing starts loading (a
 *  retry that comes due, a playlist that arrives), and nothing at all on a page opened in a background tab. */
const AWAY_MS = 30_000;
/** How often the page asks which cameras to show (ms): the detector PC's high-speed cameras join an open page when
 *  its run starts, and leave when it stops. The answer also brings the Align offsets. */
const CAMERAS_EVERY_MS = 6000;
/** A tile with no picture and no reported failure is "connecting" this long, then "no signal". */
const CONNECT_GRACE_MS = 12_000;
/** A detector camera that leaves the publishing list keeps its tile this long, reconnecting (ms): a short upload
 *  drop caught by the poll used to remove the tile and rebuild it cold at the next poll, 6-12 s later. */
const LINGER_MS = 15_000;
/** The detector tiles start once the club tiles play, or after this at the latest (ms): the club angles, the VAR's
 *  own, get the first bytes. The four detector streams are ~80 % of the bytes (4 x ~4 Mbit/s against 2 x ~2.1). */
const DETECTOR_HEAD_START_MS = 1000;
/** The replay page is prefetched this long after the first picture (ms), not while the first video bytes come. A
 *  dynamic page prefetches down to its loading screen (app/(dashboard)/loading.tsx): an instant replay then shows it
 *  at once. A full prefetch would build the replay state of every camera on each live open (and hand the console a
 *  stale one), so not that. */
const REPLAY_PREFETCH_MS = 3000;
/** A tile's messages are dictionary keys (`lg.*`): the tile says them in the visitor's language when it draws. */
const NO_HLS: Key = "lg.noHls";
const NOT_STREAMING: Key = "lg.notStreaming";
const DROPPED: Key = "lg.dropped";
const NO_FORMAT: Key = "lg.noPicture";

type HlsClass = typeof Hls;
/** Why a tile has no picture: it failed or has been trying for a while, or this browser cannot show the camera. */
type Down = false | "signal" | "format";

/** What a tile's player tells the component around it. */
type TileHooks = {
  /** Shown and allowed to load, now. */
  active: () => boolean;
  /** This tile's delay behind live now (s). */
  delay: () => number;
  clock: (clock: LiveClock | null) => void;
  playing: (on: boolean) => void;
  stalled: (on: boolean) => void;
  error: (message: Key | null) => void;
  blocked: (on: boolean) => void;
  /** This tile is rewound in place (instant replay): hls.js must leave the picture where the page put it. A player
   *  started during a rewind is not in it, and hls.js places it at live as usual. */
  rewound: () => boolean;
};

/** One tile's player: hls.js over the proxied MediaMTX stream, or the browser's own HLS where there is no Media
 *  Source (older iPhones). Lives as long as the tile: hiding it (full screen on another camera, the camera choice)
 *  stops its downloads and pauses it, and showing it again resumes in ~0.3 s instead of a cold start of a new
 *  player (a new MediaMTX session, three playlist and init round trips, a whole first segment). */
class LiveTile {
  readonly clock: LiveClock;
  private hls: Hls | null = null;
  /** hls.js's class (its event names), kept from the first player. */
  private H: HlsClass | null = null;
  private native = false;
  /** Bumped by every start and teardown: an async step of an older one gives up. */
  private gen = 0;
  /** What the page last asked for (null: nothing yet). */
  private want: boolean | null = null;
  /** Downloads stopped and the picture paused: hidden, or waiting for a tap. */
  private parked = false;
  /** play() was refused until the person taps (an iPad in Low Power Mode). */
  private blocked = false;
  private disposed = false;
  private retry: ReturnType<typeof setTimeout> | null = null;
  /** Failures in a row (the step of RETRY_MS); a picture that plays starts it over. */
  private fails = 0;
  private quickAt = 0;
  private mediaErrAt = 0;
  private waiting = false;
  private hasPlayed = false;
  private lastStall = -Infinity;
  /** Sticky for this tile, including retries, so a poor link never oscillates between modes. */
  private wholeSegments = false;
  private waitTimer: ReturnType<typeof setTimeout> | null = null;
  private hiddenAt: number | null = null;
  private awayTimer: ReturnType<typeof setTimeout> | null = null;
  /** Nothing loads: the page has been hidden AWAY_MS, or was opened hidden (a background tab). Shown again, the
   *  player starts afresh (onVisibility). */
  private away = document.hidden;
  /** Coming back, waiting for a fresh playlist before it jumps and plays (awaitPlaylist): this cancels the wait. */
  private resuming: (() => void) | null = null;
  private readonly stuck = new Stuck();
  private readonly watchTimer: ReturnType<typeof setInterval>;
  private unwatchFormat: (() => void) | null = null;

  constructor(
    private readonly video: HTMLVideoElement,
    private readonly src: string,
    private readonly h: TileHooks,
  ) {
    this.clock = {
      video,
      frameDate: () => {
        const behind = this.latency();
        return behind === null ? null : Date.now() - behind * 1000;
      },
      latency: () => this.latency(),
      cadence: () => {
        if (this.native) return { segment: 0, partDelay: 0 };
        const d = this.hls?.latestLevelDetails;
        return d ? { segment: d.targetduration, partDelay: this.hls?.lowLatencyMode ? partDelay(d) : 0 } : null;
      },
      listedEnd: () => this.listedEnd(),
      stalled: () => this.waiting,
      setTarget: (seconds, parts) => {
        const hls = this.hls;
        if (!parts && hls?.lowLatencyMode && !this.h.rewound()) this.useWholeSegments();
        if (hls && Math.abs((hls.config.liveSyncDuration ?? 0) - seconds) > 0.05) hls.targetLatency = seconds;
      },
      native: () => this.native,
      // hls.js reads it each time the picture crosses into the next segment (buffer-controller trimBuffers)
      setBackBuffer: (seconds) => {
        const hls = this.hls;
        if (hls && Math.abs(hls.config.backBufferLength - seconds) > 0.5) hls.config.backBufferLength = seconds;
      },
    };
    video.addEventListener("waiting", this.onWaiting);
    video.addEventListener("playing", this.onPlaying);
    video.addEventListener("error", this.onVideoError);
    document.addEventListener("visibilitychange", this.onVisibility);
    this.watchTimer = setInterval(this.watch, STUCK_LOOK_MS);
  }

  /** Shown (and allowed to start) or hidden. */
  setActive(on: boolean) {
    if (this.disposed || on === this.want) return;
    this.want = on;
    if (!on) return this.park();
    // a restart is due (it starts the player itself), or the page is away (shown again, it starts it)
    if (this.retry || this.away) return;
    if (this.hls || this.native) {
      if (this.parked && !this.blocked) this.resume();
    } else void this.start();
  }

  /** After the page's "Tap to start live" (whose tap already called play() on this video, which lets it play):
   *  back to live, and play. */
  kick() {
    if (this.disposed || !this.blocked || !this.h.active()) return;
    this.setBlocked(false);
    this.resume();
  }

  /** Throws the player away and starts a new one after `ms` (at once for 0). Until then the last picture stays,
   *  under the tile's message; a tile hidden by then starts when it is shown, a page away when it is back. */
  restart(ms: number) {
    if (this.disposed) return;
    if (this.retry) clearTimeout(this.retry);
    this.cancelResume(); // its player is on the way out
    // on a timer even for 0: never inside hls.js's own event (a fatal error arrives in one)
    this.retry = setTimeout(() => {
      this.retry = null;
      this.teardown();
      // Not while away: a retry that came due in a background tab started a player that then streamed there,
      // after the 30-s stop (review 2026-12-11). onVisibility starts it when the page is back.
      if (this.h.active() && !this.away) void this.start();
    }, ms);
  }

  dispose() {
    this.disposed = true;
    clearInterval(this.watchTimer);
    if (this.retry) clearTimeout(this.retry);
    if (this.awayTimer) clearTimeout(this.awayTimer);
    this.retry = this.awayTimer = null;
    this.teardown();
    this.video.removeEventListener("waiting", this.onWaiting);
    this.video.removeEventListener("playing", this.onPlaying);
    this.video.removeEventListener("error", this.onVideoError);
    document.removeEventListener("visibilitychange", this.onVisibility);
  }

  private async start() {
    const gen = ++this.gen;
    let H: HlsClass;
    try {
      H = await loadHls();
    } catch {
      // hls.js itself did not arrive (a network blip): lib/hls-loader.ts asks again on the next try
      if (gen === this.gen && !this.disposed) this.fail(DROPPED);
      return;
    }
    if (gen !== this.gen || this.disposed || !this.h.active() || this.away) return;
    const video = this.video;
    this.parked = false;
    // hls.js first, as on the replay page: Chrome answers "maybe" for HLS too, and its own player left the second
    // camera on a black tile with MediaMTX's low-latency playlists (2026-10-28). The browser's own HLS is for the
    // phones without Media Source.
    if (!H.isSupported()) {
      if (!video.canPlayType("application/vnd.apple.mpegurl")) return this.h.error(NO_HLS);
      this.native = true;
      video.src = this.src;
      this.h.clock(this.clock);
      this.play();
      return;
    }
    const hls = new H({
      ...hlsWorkerConfig(),
      // the first lists and pieces, asked for by the page itself before this script was here
      ...openingLoaders(H),
      // Use the server's 200 ms parts only when the link can carry blocking
      // playlist reloads alongside media. A struggling grid reverts together.
      lowLatencyMode: !this.wholeSegments && preferParts(),
      // where it starts: the same moment of the court clock as every other tile (livePlan)
      liveSyncDuration: this.h.delay(),
      backBufferLength: BACK_BUFFER_S,
      // What it may load ahead of the picture, said outright: at live that is only the few seconds to the live edge,
      // but a tile rewound 30 s must go on appending the live edge (live-rewind AHEAD_CAP_S), and not 120 s or more
      // of it while paused (MediaMTX's playlist gives a bitrate, and hls.js then allows 8 x maxBufferSize / bitrate).
      maxBufferLength: AHEAD_CAP_S,
      maxMaxBufferLength: AHEAD_CAP_S,
      // the page alone sets playbackRate (the sync below); hls.js never speeds a tile up by itself
      maxLiveSyncPlaybackRate: 1,
      // Loading starts here, below, and only for a tile on screen: on its own hls.js starts it when the
      // playlist arrives (and again when it re-attaches the picture), so a tile hidden in the meantime downloaded
      // anyway.
      autoStartLoad: false,
    });
    this.hls = hls;
    this.H = H;
    this.unwatchFormat = watchFormat(this.src, video, hls, H, () => {
      if (!this.rebuild()) this.fail(DROPPED);
    });
    // rewound in place, hls.js must leave the picture where the page put it (live-rewind.ts holdLiveSync)
    holdLiveSync(hls, H.Events.LEVEL_UPDATED, () => this.h.rewound());
    hls.on(H.Events.ERROR, (_e, data) => {
      if (hls === this.hls) this.onError(H, data);
    });
    // A camera that has just come back: past the gaps in front of its first real segment, before anything is asked for
    // (pastGaps). The page's sync then brings the tile to its delay.
    let begun = false;
    hls.on(H.Events.FRAG_LOADING, () => {
      begun = true;
    });
    hls.on(H.Events.LEVEL_UPDATED, (_e, { details }) => {
      if (begun || hls !== this.hls) return;
      const real = pastGaps(details.fragments, hls.liveSyncPosition);
      if (real !== null) hls.startLoad(real);
    });
    hls.on(H.Events.MANIFEST_PARSED, () => {
      if (hls !== this.hls) return;
      this.h.error(cannotShow(this.src) ? NO_FORMAT : null);
      // hidden (or refused) meanwhile: resume() starts it; the page away meanwhile: it starts afresh when back
      if (this.parked || this.away) return;
      hls.startLoad(-1);
      this.play();
    });
    hls.loadSource(this.src);
    hls.attachMedia(video);
    this.h.clock(this.clock);
  }

  private onError(H: HlsClass, data: ErrorData) {
    if (this.disposed) return;
    if (cannotShow(this.src)) return this.fail(NO_FORMAT);
    if (!data.fatal) return;
    if (data.part || data.details === H.ErrorDetails.LEVEL_LOAD_TIMEOUT) this.useWholeSegments();
    if (data.type === H.ErrorTypes.MEDIA_ERROR && this.rebuild()) return;
    const now = Date.now();
    // MediaMTX no longer knows this player's session (the iPad slept, the camera's stream restarted, MediaMTX
    // restarted): the proxy answers 404 on a URL with `session=`, and a new session is one request away. hls.js
    // does not retry a 4xx, so this comes at once.
    const url = data.response?.url ?? data.url ?? data.frag?.url ?? data.context?.url ?? "";
    if (data.response?.code === 404 && /[?&]session=/.test(url) && now - this.quickAt > QUICK_RESTART_GAP_MS) {
      this.quickAt = now;
      this.restart(0);
      return;
    }
    // a camera that is not streaming (relay off, detector PC away) or dropped: say so in words and try again,
    // sooner first, so the tile comes back by itself when the camera does
    this.fail(data.details.startsWith("manifest") ? NOT_STREAMING : DROPPED);
  }

  /** A decode hiccup, or hls.js's own "playhead still not moving" stall (fatal too): hls.js rebuilds the decoder in
   *  place. False: it is the second one soon after, or this browser cannot show the camera (start again, or say so). */
  private rebuild(): boolean {
    const now = Date.now();
    if (now - this.mediaErrAt <= MEDIA_RECOVER_GAP_MS || cannotShow(this.src)) return false;
    this.mediaErrAt = now;
    // A tile of the instant replay leaves it first: the rebuilt decoder starts from an empty buffer, so the
    // rewound moment is gone, and hls.js loads from where the picture was or, when the live playlist no longer
    // lists that (a rewind past its 7 segments), from live. Left in the rewind, a tile paused 30 s back was playing
    // live 6 s later beside the others, uncovered, and as the lead it set the strip and the Replay moment (review
    // 2026-12-12, Chrome, hls.js 1.7.5). clock(null) takes it out (the page covers it: "Live picture, not in this
    // replay"); its clock comes back at once, out of the rewind, and LIVE brings it back with the others.
    const rewound = this.h.rewound();
    if (rewound) this.h.clock(null);
    this.hls?.recoverMediaError();
    if (rewound) this.h.clock(this.clock);
    // (a tile coming back plays once its playlist came, see resume)
    if (!this.parked && !this.away && !this.resuming) this.play();
    return true;
  }

  /** Starts a tile again that is stuck (lib/live-transport.ts), as after an error. */
  private watch = () => {
    const v = this.video;
    const b = v.buffered;
    const idle = v.paused || document.hidden || this.parked || this.away || !!this.resuming || !!this.retry || this.h.rewound();
    const seen = {
      at: v.currentTime,
      ahead: b.length ? b.end(b.length - 1) - v.currentTime : 0,
      bytes: this.hls?.inFlightFragments.main?.frag?.stats.loaded ?? 0,
      sn: this.hls?.latestLevelDetails?.endSN ?? null,
    };
    if (this.stuck.look(idle, seen, Date.now())) this.fail(DROPPED);
  };

  private fail(message: Key) {
    if (cannotShow(this.src)) {
      message = NO_FORMAT;
      this.hls?.stopLoad(); // nothing more to download for it
    }
    this.h.error(message);
    this.h.playing(false);
    const wait = message === NO_FORMAT ? FORMAT_RETRY_MS : RETRY_MS[Math.min(this.fails, RETRY_MS.length - 1)];
    this.fails++;
    this.restart(wait);
  }

  private teardown() {
    this.gen++;
    this.hasPlayed = false;
    this.cancelResume();
    this.h.clock(null);
    this.unwatchFormat?.();
    this.unwatchFormat = null;
    if (this.hls) {
      this.hls.destroy();
      this.hls = null;
    }
    if (this.native) {
      this.native = false;
      this.video.removeAttribute("src");
      this.video.load();
    }
    this.parked = false;
    this.setBlocked(false);
    this.video.playbackRate = 1;
    this.clearWaiting();
    this.h.playing(false);
  }

  /** Hidden: no more downloads ("hidden cameras are not loaded" holds), the picture paused, the player kept. */
  private park() {
    this.cancelResume();
    if (this.hls) {
      if (!this.parked) this.hls.stopLoad();
    } else if (this.native) {
      // Safari's own HLS goes on fetching a paused live stream: let it go; shown again, it starts afresh
      this.teardown();
      return;
    } else {
      this.gen++; // a start on its way gives up
      return;
    }
    this.parked = true;
    this.video.pause();
    this.video.playbackRate = 1;
    // hidden in the middle of a rewind, it leaves it (the page forgets a tile without a clock): back to what live keeps
    this.clock.setBackBuffer(BACK_BUFFER_S);
    this.h.clock(null);
    this.h.playing(false);
    this.clearWaiting();
  }

  /** Shown again (or tapped): back to where live is now, less this tile's delay (with the other tiles), and play.
   *  Left where it stopped, hls.js would load from a moment that has left the playlist and play the old buffer first.
   *
   *  Where live is now is the newest playlist's edge plus the time since it came (a live stream's video time keeps
   *  the server's pace). But nothing loads while a tile is hidden, so that playlist is as old as the hide, and the
   *  picture's duration is still its end (hls.js sets it from each playlist): a seek past it stops there. Chrome then
   *  fetched and showed video from the old end, seconds behind the others, until the sync's far jump; WebKit (the
   *  iPads) takes the play() right after for an ended video and starts it from the oldest moment. That was every
   *  hide longer than ~1-3 s: leaving full screen, another camera choice, "Tap to start live" (review 2026-12-11).
   *  So a jump only lands on a moment the playlist lists, inside the picture's duration; when live has moved past
   *  that, the tile stays paused, loads, and the next playlist decides (awaitPlaylist). */
  private resume() {
    this.cancelResume();
    const hls = this.hls;
    const v = this.video;
    if (!hls) {
      // Safari's own HLS: only "Tap to start live" comes here (hidden, it is let go and starts afresh, see park). It
      // keeps its playlist fresh by itself, paused or not: live now is the end of `seekable`.
      if (!this.native) return;
      const r = v.seekable;
      if (r.length) {
        const at = Math.max(r.start(r.length - 1), r.end(r.length - 1) - this.h.delay());
        if (at > v.currentTime + RESUME_JUMP_S) v.currentTime = at;
      }
      this.h.clock(this.clock);
      this.play();
      return;
    }
    this.parked = false;
    const d = hls.latestLevelDetails;
    // a tile that never had a picture is placed by hls.js itself (liveSyncDuration)
    if (d?.live && v.readyState >= 1) {
      const at = this.target(d);
      if (at > v.currentTime + RESUME_JUMP_S) {
        if (!(at <= this.reach(d))) return this.awaitPlaylist(hls);
        // a short hide: the playlist it has still lists that moment. Seek first, then load, or hls.js fetches the
        // old position.
        v.currentTime = at;
      }
    }
    hls.startLoad(-1);
    this.h.clock(this.clock);
    this.play();
  }

  /** Live has moved past what the tile's playlist lists: load (the first reload asks for the playlist as it is), keep
   *  the picture paused, and when the next playlist comes, jump to where the tile belongs by it (if RESUME_JUMP_S or
   *  more ahead, inside what it lists) and play. hls.js stretches the picture's duration to a new playlist as soon as
   *  its buffers are idle; one still busy then (rare) makes the jump wait for that (durationchange). After
   *  RESUME_WAIT_MS without a playlist it lands on the furthest moment the old one lists and plays: a tile never
   *  stays paused. A fatal error meanwhile restarts the player, as anywhere (restart cancels this). */
  private awaitPlaylist(hls: Hls) {
    const v = this.video;
    const H = this.H; // set with the first player
    let fresh = false;
    const finish = (final: boolean) => {
      if (hls !== this.hls) return;
      const d = hls.latestLevelDetails;
      if (d?.live && v.readyState >= 1) {
        const at = Math.min(this.target(d), this.endOf(d) - JUMP_LANDING_S);
        if (at > v.currentTime + RESUME_JUMP_S) {
          if (!final && !(at <= v.duration - JUMP_LANDING_S)) return; // the duration is not stretched yet
          const to = Math.min(at, v.duration - JUMP_LANDING_S);
          if (to > v.currentTime + RESUME_JUMP_S) v.currentTime = to;
        }
      }
      this.cancelResume();
      this.h.clock(this.clock);
      this.play();
    };
    const onPlaylist = () => {
      fresh = true;
      finish(false);
    };
    const onDuration = () => {
      if (fresh) finish(false);
    };
    if (H) hls.once(H.Events.LEVEL_UPDATED, onPlaylist);
    v.addEventListener("durationchange", onDuration);
    const timer = setTimeout(() => finish(true), RESUME_WAIT_MS);
    this.resuming = () => {
      clearTimeout(timer);
      if (H) hls.off(H.Events.LEVEL_UPDATED, onPlaylist);
      v.removeEventListener("durationchange", onDuration);
    };
    hls.startLoad(-1);
  }

  private cancelResume() {
    const cancel = this.resuming;
    this.resuming = null;
    cancel?.();
  }

  /** Where this tile belongs now by playlist `d` (video time, s): live now, the playlist's edge plus the time since
   *  it came, less the tile's delay. */
  private target(d: LevelDetails): number {
    return d.edge + d.age - this.h.delay();
  }

  private endOf(d: LevelDetails): number {
    return this.hls?.lowLatencyMode ? d.edge : d.fragmentEnd;
  }

  /** The furthest a jump can land inside the playlist and the video's duration. */
  private reach(d: LevelDetails): number {
    return Math.min(this.endOf(d), this.video.duration) - JUMP_LANDING_S;
  }

  private play() {
    this.video.play()?.catch((e: unknown) => {
      if (this.disposed || (e as { name?: string } | null)?.name !== "NotAllowedError") return;
      // The browser wants a tap before any video plays (an iPad in Low Power Mode). The tile used to say
      // "Connecting" for ever while downloading into a picture that could not move: stop, and let the page offer
      // the tap.
      if (this.hls) {
        this.hls.stopLoad();
        this.parked = true;
      }
      this.setBlocked(true);
    });
  }

  private setBlocked(on: boolean) {
    if (this.blocked === on) return;
    this.blocked = on;
    this.h.blocked(on);
  }

  private useWholeSegments() {
    this.wholeSegments = true;
    if (this.hls) this.hls.lowLatencyMode = false;
  }

  private onWaiting = () => {
    if (this.parked) return;
    this.waiting = true;
    // a short wait (a jump inside the buffer) shows nothing; a stall shows the loader, so a frozen picture no
    // longer passes for live
    this.waitTimer ??= setTimeout(() => {
      this.waitTimer = null;
      if (!this.waiting) return;
      this.h.stalled(true);
      // Exclude startup, seeks, backgrounding and instant replay. Two genuine
      // playback stalls within 20 s lower the whole grid's request rate.
      if (this.hasPlayed && this.hls?.lowLatencyMode && !this.h.rewound() &&
          !this.video.seeking && !this.video.paused && !document.hidden && !this.resuming) {
        const now = performance.now();
        if (now - this.lastStall < 20_000) this.useWholeSegments();
        this.lastStall = now;
      }
    }, STALL_SHOW_MS);
  };

  private onPlaying = () => {
    // queued before a pause (the page's "Tap to start live" plays the hidden tiles for an instant): not live
    if (this.video.paused) return;
    this.hasPlayed = true;
    this.clearWaiting();
    this.fails = 0;
    this.h.error(null);
    this.h.playing(true);
  };

  /** Safari's own HLS failed (a camera not streaming, a dropped stream): try again as after hls.js's errors, which
   *  hls.js reports itself. */
  private onVideoError = () => {
    if (this.native && !this.disposed) this.fail(DROPPED);
  };

  private clearWaiting() {
    this.waiting = false;
    if (this.waitTimer) clearTimeout(this.waitTimer);
    this.waitTimer = null;
    this.h.stalled(false);
  }

  private onVisibility = () => {
    if (this.disposed) return;
    if (document.hidden) {
      this.hiddenAt = Date.now();
      this.awayTimer ??= setTimeout(this.goAway, AWAY_MS);
      return;
    }
    if (this.awayTimer) clearTimeout(this.awayTimer);
    this.awayTimer = null;
    // a background page's timers run late or not at all (iOS): the time it was hidden decides as well
    const away = this.away || (this.hiddenAt !== null && Date.now() - this.hiddenAt >= AWAY_MS);
    this.hiddenAt = null;
    this.away = false;
    const player = this.hls !== null || this.native;
    if (away) {
      // its session may be gone and its picture is old: start afresh (a tile on a page opened hidden starts now)
      if (player || this.h.active()) this.restart(0);
      return;
    }
    // the browser paused it in the background (one coming back plays once its playlist came, see resume)
    if (player && this.h.active() && !this.parked && !this.blocked && !this.resuming && this.video.paused) this.play();
  };

  /** Half a minute in the background: stop downloading a picture nobody sees, and start nothing until the page is
   *  back (the away flag holds off a retry that comes due, a first playlist, a tile the camera choice shows). */
  private goAway = () => {
    this.awayTimer = null;
    if (this.disposed) return;
    this.away = true;
    this.cancelResume();
    if (this.native) {
      // Safari's own HLS goes on fetching a paused live stream (see park): let it go
      this.teardown();
    } else {
      this.hls?.stopLoad();
      this.video.pause();
    }
  };

  private latency(): number | null {
    let behind: number | null = null;
    if (this.hls) {
      const d = this.hls.latestLevelDetails;
      // what hls.js's `latency` computes, read now rather than at the last timeupdate
      behind = d?.live ? d.edge + d.age - this.video.currentTime : this.hls.latency;
    } else if (this.native) {
      // Safari's own HLS: the distance from the end of the seekable range
      const r = this.video.seekable;
      if (r.length) behind = r.end(r.length - 1) - this.video.currentTime;
    }
    return behind !== null && Number.isFinite(behind) && behind > 0 ? behind : null;
  }

  private listedEnd(): number | null {
    if (this.hls) {
      const d = this.hls.latestLevelDetails;
      return d ? this.endOf(d) : null;
    }
    const r = this.video.seekable;
    return this.native && r.length ? r.end(r.length - 1) : null;
  }
}

/** Live view of one camera over the proxied HLS stream. Latency is a few seconds; the point of the product is
 *  replay, and the live tile is there to confirm the cameras are up. */
export function HlsPlayer({
  src,
  active,
  delay,
  rewound,
  kick,
  gone = false,
  quiet = false,
  className,
  onClock,
  onLive,
  onDown,
  onBlocked,
}: {
  src: string;
  /** Shown and allowed to load. A tile that turns inactive keeps its player: downloads stop, the picture pauses. */
  active: boolean;
  /** This tile's delay behind live now (s): where it starts, and where it rejoins live after being hidden. */
  delay: () => number;
  /** Whether this tile is rewound in place now (hls.js then leaves the picture where the page put it). */
  rewound?: () => boolean;
  /** Bumped by the page's "Tap to start live": a player whose play() was refused loads and plays again. */
  kick: number;
  /** The camera left the publishing list a moment ago: the tile stays a few seconds, reconnecting. */
  gone?: boolean;
  /** The page itself says that this browser cannot show the cameras (none of those on screen): not the tile too. */
  quiet?: boolean;
  className?: string;
  /** Hands the live grid this tile's clock while it is on screen and playing (null otherwise). */
  onClock?: (clock: LiveClock | null) => void;
  /** Whether the tile shows a moving picture (the page's "Live" reads it). */
  onLive?: (live: boolean) => void;
  /** Whether it failed to get one (not merely still connecting), and why. */
  onDown?: (down: Down) => void;
  /** Whether the browser refused to play without a tap. */
  onBlocked?: (blocked: boolean) => void;
}) {
  const ref = useRef<HTMLVideoElement>(null);
  const tile = useRef<LiveTile | null>(null);
  const T = useT();
  const [err, setErr] = useState<Key | null>(null);
  const [playing, setPlaying] = useState(false);
  const [stalled, setStalled] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const latest = useRef({ active, delay, rewound, onClock, onLive, onDown, onBlocked });
  useEffect(() => {
    latest.current = { active, delay, rewound, onClock, onLive, onDown, onBlocked };
  });
  const live = active && playing && !stalled && !err && !blocked;
  // a camera that left the list says it reconnects (unless its picture still moves)
  const message: Key | null = gone && (!playing || err) ? "lg.reconnecting" : err;
  useEffect(() => {
    latest.current.onLive?.(live);
  }, [live]);
  useEffect(() => () => latest.current.onLive?.(false), []);
  // the page says "No signal" only for a tile that reported a failure, or that has been trying for a while: every
  // opening used to flash it in red while the pictures were still on their way
  useEffect(() => {
    const report = (down: Down) => latest.current.onDown?.(down);
    if (!active || live || blocked) return report(false);
    if (message) return report(message === NO_FORMAT ? "format" : "signal");
    // (no "false" here: a tile that failed stays failed while it retries, until its picture moves)
    const t = setTimeout(report, CONNECT_GRACE_MS, "signal");
    return () => clearTimeout(t);
  }, [active, live, message, blocked]);

  useEffect(() => {
    const video = ref.current;
    if (!video) return;
    const t = new LiveTile(video, src, {
      active: () => latest.current.active,
      delay: () => latest.current.delay(),
      clock: (c) => latest.current.onClock?.(c),
      playing: setPlaying,
      stalled: setStalled,
      error: setErr,
      blocked: (on) => {
        setBlocked(on);
        latest.current.onBlocked?.(on);
      },
      rewound: () => latest.current.rewound?.() ?? false,
    });
    tile.current = t;
    t.setActive(latest.current.active);
    return () => {
      t.dispose();
      tile.current = null;
    };
  }, [src]);
  useEffect(() => {
    tile.current?.setActive(active);
  }, [active]);
  useEffect(() => {
    if (kick) tile.current?.kick();
  }, [kick]);

  return (
    <div className="relative w-full h-full">
      <video
        ref={ref}
        muted
        playsInline
        disablePictureInPicture
        // after hls.js rebuilds the decoder (recoverMediaError) the element plays on by itself
        autoPlay
        className={className ?? "w-full h-full object-contain bg-black"}
      />
      {quiet && message === NO_FORMAT ? null : message ? (
        <div className="absolute inset-0 grid place-items-center content-center gap-1 text-sm bg-black/60 p-4 text-center pointer-events-none">
          <span className="muted">{T(message)}</span>
          {message !== NO_HLS && message !== NO_FORMAT && <span className="text-xs muted opacity-70">{T("lg.retry")}</span>}
        </div>
      ) : blocked ? null : !playing || stalled ? (
        <div className="absolute inset-0 grid place-items-center pointer-events-none">
          <BallLoader label={T(playing ? "c.loading" : "c.connecting")} className="tile-loading" />
        </div>
      ) : null}
    </div>
  );
}

/** `club`: on a court's own computer more than six cameras are the rule (four to six security cameras and the line
 *  cameras), and three columns left half of the screen empty there: four on a wide one, two on an upright one, and on
 *  a very upright one (the court's own touch screen, a phone: --ls-slim) two for ten cameras too. */
function liveGridFor(n: number, club: boolean): CSSProperties {
  const many = club && n > 6;
  const wide = n <= 1 ? 1 : n <= 4 ? 2 : many && n !== 9 ? 4 : 3;
  const tall = n <= 2 ? 1 : n <= (club ? 8 : 6) ? 2 : 3;
  return {
    "--ls-wide": wide, "--ls-tall": tall,
    "--ls-wide-rows": Math.max(1, Math.ceil(n / wide)),
    "--ls-tall-rows": Math.max(1, Math.ceil(n / tall)),
    ...(many && n <= 10 ? { "--ls-slim": 2, "--ls-slim-rows": Math.ceil(n / 2) } : null),
  } as CSSProperties;
}

/** Focus, as on the replay page: "all", "group:<var|detector>", or one camera's path. */
function liveShown(focus: string, cam: CameraConfig): boolean {
  if (focus === "all" || focus === cam.path) return true;
  return focus.startsWith("group:") && (cam.group ?? "var") === focus.slice(6);
}

const isClub = (c: CameraConfig) => (c.group ?? "var") === "var";

/** Moves one playing tile toward its delay. `behind` (s): how much later than its target the picture is (negative:
 *  ahead of it). `jumped`: when each tile last jumped. */
function steer(c: LiveClock, behind: number, jumped: Map<HTMLVideoElement, number>, now: number) {
  const v = c.video;
  if (Math.abs(behind) >= JUMP_IN_BUFFER_S && now - (jumped.get(v) ?? 0) > JUMP_GAP_MS) {
    const to = v.currentTime + behind;
    // already downloaded: a jump costs no download; far behind: worth one, if the server has that moment yet
    const far = behind > JUMP_FORWARD_S && to < (c.listedEnd() ?? -Infinity);
    if (far || downloaded(v, to)) {
      jumped.set(v, now);
      if (v.playbackRate !== 1) v.playbackRate = 1;
      v.currentTime = to;
      return;
    }
  }
  let rate = 1;
  if (behind > SYNC_EASE_S) {
    if (bufferedAhead(v) >= SPEEDUP_BUFFER_S) rate = 1 + Math.min(RATE_STEP_MAX, behind * RATE_GAIN);
  } else if (behind < -SYNC_EASE_S) {
    rate = 1 - Math.min(RATE_STEP_MAX, -behind * RATE_GAIN);
  }
  rate = Math.round(rate * 100) / 100;
  if (v.playbackRate !== rate) v.playbackRate = rate;
}

/** Seconds of video downloaded after the playhead, in the range that holds it. */
function bufferedAhead(v: HTMLVideoElement): number {
  const b = v.buffered;
  const t = v.currentTime;
  for (let i = 0; i < b.length; i++) if (b.start(i) <= t + 0.1 && t < b.end(i)) return b.end(i) - t;
  return 0;
}

/** Whether the moment `t` and the landing room after it are downloaded. */
function downloaded(v: HTMLVideoElement, t: number): boolean {
  const b = v.buffered;
  for (let i = 0; i < b.length; i++) if (b.start(i) <= t && t + JUMP_LANDING_S <= b.end(i)) return true;
  return false;
}

/** One tile back where live sync wants it, `delay` s behind live, playing, with what live keeps behind the picture:
 *  a seek inside its buffer (a tile of a rewind kept loading the live edge all along), else to a moment its playlist
 *  lists (the steering's far jump, at once). Less than the steering's own jump (a tile a few hundred ms off) is left
 *  to its rate nudges: a seek costs a decode from the keyframe. */
function toLive(c: LiveClock, delay: number) {
  c.setBackBuffer(BACK_BUFFER_S);
  const v = c.video;
  v.playbackRate = 1;
  const latency = c.latency();
  if (latency !== null) {
    const to = v.currentTime + latency - delay;
    if (Math.abs(to - v.currentTime) >= JUMP_IN_BUFFER_S && (downloaded(v, to) || to < (c.listedEnd() ?? -Infinity))) {
      v.currentTime = to;
    }
  }
  if (v.paused) v.play()?.catch(() => {});
}

/** The instant replay in place (2026-12-12, components/live-rewind.ts): the tiles shown back from live inside what
 *  they hold. While it lasts the live steering stops (no 0.9-1.1x nudges, no jumps to the common delay): the tiles
 *  play at 1x from where the rewind put them, a fixed distance behind live, and keep loading the live edge so LIVE
 *  is a seek inside their buffers. */
type Rewind = {
  /** The tiles in it: on screen with a picture when it began. A tile whose player stops (hidden by full screen or
   *  the camera choice, dropped and restarted) leaves it: a new player starts at live, with nothing of that moment.
   *  So does one whose decoder hls.js rebuilds (its buffer goes with it), and one thrown ahead of the others that no
   *  longer holds their moment (keepInStep). */
  tiles: Set<string>;
  /** Paused by the person. */
  paused: boolean;
};

/** A tile of a rewind with a settled picture (not seeking, not waiting for data), as the sync loop read it. */
type Settled = { path: string; clock: LiveClock; behind: number; delay: number };

/** Keeps the tiles of a rewind on one moment (the sync loop, every SYNC_EVERY_MS). Nothing steers them while
 *  rewound, but a tile can still fall out of step: a stall, a hole hls.js skipped, a decoder rebuilt. One that is
 *  JUMP_IN_BUFFER_S or more off the moment most of them show (consensus) jumps to it when it holds it (a seek, no
 *  download, at most every JUMP_GAP_MS, as live sync's own jumps); one thrown ahead that no longer holds it leaves
 *  the rewind and goes back to live, where the page covers it ("Live picture, not in this replay"). Without this, such
 *  a tile stayed seconds off beside the others, uncovered, until LIVE (review 2026-12-12). A tile waiting for data
 *  is not in `settled` (as at live: it falls behind until it plays again, then jumps forward). */
function keepInStep(rewind: Rewind, settled: Settled[], jumped: Map<HTMLVideoElement, number>, now: number) {
  const ref = consensus(settled.map((s) => s.behind), JUMP_IN_BUFFER_S);
  if (ref === null) return;
  for (const s of settled) {
    const v = s.clock.video;
    const to = realign(spansOf(v.buffered), v.currentTime, s.behind - ref, JUMP_IN_BUFFER_S, JUMP_LANDING_S);
    if (to === "drop") {
      rewind.tiles.delete(s.path);
      toLive(s.clock, s.delay);
    } else if (to !== null && now - (jumped.get(v) ?? 0) > JUMP_GAP_MS) {
      jumped.set(v, now);
      // set before the seek, for where it lands: hls.js trims to it on the seek itself (LiveGrid move)
      s.clock.setBackBuffer(keptBehind(ref));
      v.currentTime = to;
    }
  }
}

/** What the instant-replay row shows while rewound. */
type RewindUi = {
  /** How far the pictures are behind LIVE (s, the lead tile's). */
  depth: number;
  /** How far back every tile in the rewind holds video (s behind LIVE). */
  held: number;
  paused: boolean;
  tiles: string[];
};

/** The tiles in the rewind among `order` (the cameras on screen, in their order), with the lead first. */
function rewindPaths(rewind: Rewind, order: string[], clocks: Record<string, LiveClock>): string[] {
  return order.filter((p) => rewind.tiles.has(p) && clocks[p]);
}

/** The first of `paths` whose picture is dated: the tile the strip and the hand-off read. The camera in full screen,
 *  else the first camera on screen (the club's angles come first, as the replay page's leader does). Every tile
 *  keeps the same moment of the court clock within a few hundred ms, so any would do; one rule keeps it steady. */
function leadOf(paths: string[], clocks: Record<string, LiveClock>): { path: string; clock: LiveClock; latency: number } | null {
  for (const path of paths) {
    const clock = clocks[path];
    const latency = clock?.latency() ?? null;
    if (clock && latency !== null) return { path, clock, latency };
  }
  return null;
}

/** Where the rewound tiles are, for the strip, or null while none of them has a dated picture (a moment: seeking). */
function rewindReading(rewind: Rewind, order: string[], clocks: Record<string, LiveClock>, plan: Plan): RewindUi | null {
  const paths = rewindPaths(rewind, order, clocks);
  const lead = leadOf(paths, clocks);
  if (!lead) return null;
  const depth = depthOf(lead.latency, plan.delay[lead.path] ?? plan.common);
  let held = Infinity;
  for (const p of paths) {
    const c = clocks[p];
    const latency = c.latency();
    if (latency === null) continue;
    held = Math.min(held, depthOf(latency, plan.delay[p] ?? plan.common) + heldBehind(spansOf(c.video.buffered), c.video.currentTime));
  }
  // rounded, so the row re-renders only when what it shows changes
  return {
    depth: Math.round(depth * 10) / 10,
    held: Math.round((Number.isFinite(held) ? held : depth) * 2) / 2,
    paused: rewind.paused,
    tiles: [...rewind.tiles],
  };
}

const sameUi = (a: RewindUi | null, b: RewindUi | null) =>
  a === b ||
  (!!a && !!b && a.depth === b.depth && a.held === b.held && a.paused === b.paused && a.tiles.join() === b.tiles.join());

/** A camera that left the publishing list, and where it was in the list. */
type Leaving = { cam: CameraConfig; at: number };

/** The server's camera list plus the cameras still lingering after leaving it, in their places. */
function withLeaving(list: CameraConfig[], leaving: Record<string, Leaving>): CameraConfig[] {
  const out = [...list];
  for (const { cam, at } of Object.values(leaving).sort((a, b) => a.at - b.at)) {
    if (!out.some((c) => c.path === cam.path)) out.splice(Math.min(at, out.length), 0, cam);
  }
  return out;
}

type FsDoc = Document & { webkitFullscreenElement?: Element | null; webkitExitFullscreen?: () => Promise<void> | void };
type FsEl = HTMLElement & { webkitRequestFullscreen?: () => Promise<void> | void };

export function LiveGrid({
  court,
  offsets,
  choice,
}: {
  court: CourtConfig;
  offsets: Record<string, number>;
  /** Only for a visitor outside the club (lib/chosen-cameras.ts): every camera he may choose from now. `court` then has
   *  the one or two he chose, and nothing here plays any other. */
  choice?: CameraConfig[];
}) {
  const T = useT();
  const lang = useLang();
  const router = useRouter();
  /** The court's own touch screen: no way to other courts, and its bar stays over a camera in full screen. */
  const { screen, club } = useSiteMode();
  /** The tiles on screen and playing, by camera path (`window.__live` with ?debug). */
  const clocks = useRef<Record<string, LiveClock>>({});
  // which cameras are on screen (hidden ones keep their players but load nothing), and one of them full screen
  const [focus, setFocus] = useState("all");
  const [fullCam, setFullCam] = useState<string | null>(null);
  const focusBeforeFull = useRef<string | null>(null);
  const pageRef = useRef<HTMLDivElement | null>(null);
  // the tiles showing a moving picture now
  const [liveSet, setLiveSet] = useState<Record<string, boolean>>({});
  const liveNow = useRef<Record<string, boolean>>({});
  // the tiles that reported no signal (a failure, or too long without a picture), or a camera this browser cannot show
  const [downSet, setDownSet] = useState<Record<string, Down>>({});
  // the tiles whose browser wants a tap before playing, and the page's answer to that tap
  const [blockedSet, setBlockedSet] = useState<Record<string, boolean>>({});
  const [kick, setKick] = useState(0);
  /** Spread between the tiles' pictures (ms), null while fewer than two play. */
  const [spread, setSpread] = useState<number | null>(null);
  const [detectorsGo, setDetectorsGo] = useState(false);
  const [leaving, setLeaving] = useState<Record<string, Leaving>>({});
  /** The instant replay in place, or null at live (the players' hooks and the sync loop read the ref). */
  const rewindRef = useRef<Rewind | null>(null);
  const [rw, setRw] = useState<RewindUi | null>(null);
  const [liveHeld, setLiveHeld] = useState(0);
  const [gesture, setGesture] = useState<{ path: string; seconds: number; label: string; id: number } | null>(null);
  // Outside the club: the cameras to choose from (the poll below hears of new ones), the ones chosen, and whether the
  // pictures wait for the club's internet line. Other cameras came: both of them show, and one that had left with the
  // old ones does not linger as a third.
  const outside = !!choice;
  const [heard, setHeard] = useState<CameraConfig[] | null>(null);
  const all = choice ? (heard ?? choice) : [];
  const choosing = all.length > 1; // (a court with one camera: nothing to choose)
  const served = court.cameras.map((c) => c.path);
  const pick = useCameraChoice(court.slug, served, outside ? () => { setFocus("all"); setLeaving({}); } : undefined);
  useStayAwake();
  const [slow, setSlow] = useState(false);
  const still = useRef(new StandStill());
  const servedKey = served.join();
  useEffect(() => {
    still.current.again();
  }, [servedKey]);

  const cams = withLeaving(court.cameras, leaving);
  // what the sync loop, the camera poll and the players read between renders
  const camsRef = useRef(cams);
  const listedRef = useRef(court.cameras);
  const named = useRef({ what: "", at: 0 });
  const leavingRef = useRef(leaving);
  const offsetsRef = useRef(offsets);
  const segsRef = useRef<Record<string, Cadence>>({});
  /** The cameras on screen now, in their order (the one in full screen alone): where the lead tile is chosen. */
  const orderRef = useRef<string[]>([]);
  /** The latest goLive / publishRewind / run-out hand-off, for the sync loop and the page's visibility handler. */
  const goLiveRef = useRef<() => void>(() => {});
  const publishRef = useRef<() => void>(() => {});
  const runOutRef = useRef<() => void>(() => {});
  /** The replay page has been asked for (the page is about to go): nothing hands off twice. */
  const handedOff = useRef(false);
  const prefetched = useRef(false);
  useEffect(() => {
    camsRef.current = cams;
    listedRef.current = court.cameras;
    leavingRef.current = leaving;
  });
  useEffect(() => {
    offsetsRef.current = offsets;
  }, [offsets]);
  /** A tile's delay behind live now (s). */
  const delayOf = (path: string) => {
    const plan = livePlan(camsRef.current, offsetsRef.current, segsRef.current);
    return plan.delay[path] ?? plan.common;
  };

  useEffect(() => {
    // The cameras to show, and the Align offsets (they used to come from /api/replay/state every 30 s, which also
    // brought six replay indexes up to date for six numbers). A high-speed camera that starts: the server page has
    // its name, so the page refreshes (the tiles already playing keep playing: same keys). One that stops keeps its
    // tile LINGER_MS, reconnecting, and only then goes.
    const timers = new Map<string, ReturnType<typeof setTimeout>>();
    const expire = (path: string) => {
      timers.delete(path);
      setLeaving((m) => {
        if (!(path in m)) return m;
        const next = { ...m };
        delete next[path];
        return next;
      });
      // the server page may still list it (nothing refreshed it since): drop it there too
      if (listedRef.current.some((c) => c.path === path)) router.refresh();
    };
    const check = async () => {
      if (document.hidden) return;
      try {
        // outside the club the answer is about the cameras this address asks for (as the page itself was)
        const asked = listedRef.current;
        const cams = outside ? new URLSearchParams(window.location.search).get("cams") : null;
        const res = await fetch(`/api/live/cameras?court=${encodeURIComponent(court.slug)}${cams ? `&cams=${encodeURIComponent(cams)}` : ""}`, { cache: "no-store" });
        if (!res.ok) return;
        const data = (await res.json()) as { cameras?: unknown; names?: Record<string, string>; all?: unknown; offsets?: unknown };
        if (data.offsets && typeof data.offsets === "object") offsetsRef.current = data.offsets as Record<string, number>;
        if (!Array.isArray(data.cameras)) return;
        if (outside) {
          if (Array.isArray(data.all)) setHeard(data.all as CameraConfig[]);
          // others were chosen while it was on its way: it is about the ones before
          if (listedRef.current !== asked) return;
        }
        const listed = new Set(data.cameras as string[]);
        const server = listedRef.current;
        const onServer = (p: string) => server.some((c) => c.path === p);
        const left = server.filter((c) => !listed.has(c.path));
        setLeaving((m) => {
          let next = m;
          const edit = () => (next === m ? (next = { ...m }) : next);
          // back, and on the server page again
          for (const p of Object.keys(m)) if (listed.has(p) && onServer(p)) delete edit()[p];
          for (const c of left) if (!(c.path in next)) edit()[c.path] = { cam: c, at: server.indexOf(c) };
          return next;
        });
        const out = new Set([...left.map((c) => c.path), ...Object.keys(leavingRef.current)].filter((p) => !listed.has(p)));
        for (const [p, t] of timers) {
          if (!out.has(p)) {
            clearTimeout(t);
            timers.delete(p);
          }
        }
        for (const p of out) if (!timers.has(p)) timers.set(p, setTimeout(() => expire(p), LINGER_MS));
        // (its name comes some seconds after the camera itself: at which glass it stands, lib/glass.ts. Not asked for again and again when it does not come)
        const renamed = server.filter((c) => data.names?.[c.path] && data.names[c.path] !== c.label).map((c) => `${c.path} ${data.names![c.path]}`).join();
        const news = renamed !== "" && (renamed !== named.current.what || performance.now() - named.current.at > 30_000);
        if (news) named.current = { what: renamed, at: performance.now() };
        if (news || (data.cameras as string[]).some((p) => !onServer(p))) router.refresh();
      } catch {
        // offline for a moment: ask again next time
      }
    };
    const t = setInterval(() => void check(), CAMERAS_EVERY_MS);
    return () => {
      clearInterval(t);
      for (const x of timers.values()) clearTimeout(x);
    };
  }, [court.slug, router, outside]);

  useEffect(() => {
    // the detector tiles start after a second at the latest (a club camera that is down must not hold them)
    // Start their own playlist handshake sooner over multiplexed HTTP.
    const t = setTimeout(() => setDetectorsGo(true), preferParts() ? 250 : DETECTOR_HEAD_START_MS);
    return () => clearTimeout(t);
  }, []);

  useEffect(() => {
    // browser tests (and ?debug on any build) can read the tiles' clocks
    if (process.env.NODE_ENV !== "production" || new URLSearchParams(window.location.search).has("debug")) {
      Object.assign(window, { __live: clocks.current });
    }
    const jumped = new Map<HTMLVideoElement, number>();
    const sync = setInterval(() => {
      if (document.hidden) return;
      const now = Date.now();
      const offs = offsetsRef.current;
      const tiles = Object.entries(clocks.current);
      for (const [path, c] of tiles) {
        const s = c.cadence();
        if (s) segsRef.current[path] = s;
      }
      const plan = livePlan(camsRef.current, offs, segsRef.current);
      const rewind = rewindRef.current;
      if (outside) {
        // a picture on screen that waits for its data: its playlist came, so the camera is there (one that is off has
        // none, and says so itself)
        const waits = !rewind?.paused && orderRef.current.some((p) => {
          const c = clocks.current[p];
          return !!c?.cadence() && (c.stalled() || c.video.readyState < 2);
        });
        if (still.current.look(waits, performance.now())) setSlow(still.current.slow);
      }
      let runOut = false;
      const settled: Settled[] = [];
      // the moment on screen of each tile that plays, on the court clock
      const at: number[] = [];
      let held = REWIND_RANGE_S;
      for (const [path, c] of tiles) {
        const target = plan.delay[path] ?? plan.common;
        c.setTarget(target, plan.parts);
        const v = c.video;
        const latency = c.latency();
        if (rewind) {
          // Rewound in place: no steering, the tiles play at 1x from where the rewind put them (keepInStep, below,
          // only brings back one that fell out of step). The spread is still read, over the tiles in the rewind,
          // paused ones too (a pause holds every tile on its frame).
          if (latency === null || !rewind.tiles.has(path) || v.seeking || v.readyState < 2) continue;
          at.push(now - latency * 1000 + (offs[path] ?? 0));
          const depth = depthOf(latency, target);
          // behind the picture only what the strip reaches (live-rewind keptBehind); LIVE puts BACK_BUFFER_S back
          c.setBackBuffer(keptBehind(depth));
          if (!rewind.paused && !v.paused && runningOut(spansOf(v.buffered), v.currentTime, depth)) runOut = true;
          if (!c.stalled()) settled.push({ path, clock: c, behind: latency - target, delay: target });
          continue;
        }
        // a tile waiting for data, jumping, or not started yet is left out until it plays again
        if (latency === null || v.paused || v.seeking || v.readyState < 3 || c.stalled()) continue;
        held = Math.min(held, c.native() ? 0 : heldBehind(spansOf(v.buffered), v.currentTime));
        at.push(now - latency * 1000 + (offs[path] ?? 0));
        steer(c, latency - target, jumped, now);
      }
      if (rewind) keepInStep(rewind, settled, jumped, now);
      else setLiveHeld(at.length ? Math.floor(held) : 0);
      // round, so the header re-renders only when the reading changes
      const worst = at.length > 1 ? Math.round((Math.max(...at) - Math.min(...at)) / 20) * 20 : null;
      setSpread((s) => (s === worst ? s : worst));
      if (rewind) {
        // every tile of the rewind lost its player (hidden, dropped): nothing is rewound any more
        if (!rewind.tiles.size) goLiveRef.current();
        else if (runOut) runOutRef.current();
        else publishRef.current();
      }
    }, SYNC_EVERY_MS);
    return () => clearInterval(sync);
  }, [outside]);

  useEffect(() => {
    // A page hidden (another app, the screen off) leaves the rewind: in the background the browser pauses or slows the
    // pictures, each its own way, and after AWAY_MS the players stop and start afresh, so the tiles could not come
    // back on one moment. Back at live, the steering keeps them in step when the page is shown again.
    const h = () => {
      if (document.hidden && rewindRef.current) goLiveRef.current();
    };
    document.addEventListener("visibilitychange", h);
    return () => document.removeEventListener("visibilitychange", h);
  }, []);

  const groups = [...new Set(cams.map((c) => c.group ?? "var"))];
  const focusNow = cams.some((c) => liveShown(focus, c)) ? focus : "all";
  const shownCams = cams.filter((c) => liveShown(focusNow, c));
  const fullShown = fullCam !== null && cams.some((c) => c.path === fullCam);
  const onScreen = fullShown ? cams.filter((c) => c.path === fullCam) : shownCams;
  const onScreenPaths = new Set(onScreen.map((c) => c.path));
  const clubOnScreen = onScreen.filter(isClub).map((c) => c.path);
  // with no club tile on screen there is nobody to wait for
  const detectorsMayStart = detectorsGo || clubOnScreen.length === 0;
  // of the cameras on screen (a hidden one is not counted against the page)
  const liveCount = onScreen.filter((c) => liveSet[c.path]).length;
  const blocked = onScreen.some((c) => blockedSet[c.path]);
  const anyLive = liveCount > 0;
  // red "No signal" only when every tile on screen reported it; until then they are connecting
  const allDown = onScreen.every((c) => downSet[c.path]);
  // cameras this browser cannot show: the page says it once, and "No signal" would blame the cameras
  const noFormat = onScreen.filter((c) => downSet[c.path] === "format").length;

  const tileLive =(path: string, club: boolean, on: boolean) => {
    liveNow.current[path] = on;
    setLiveSet((m) => (!!m[path] === on ? m : { ...m, [path]: on }));
    // the club's angles had the line to themselves until their first pictures: now the high-speed cameras start
    if (on && club && clubOnScreen.every((p) => liveNow.current[p])) setDetectorsGo(true);
  };

  useEffect(() => {
    if (!anyLive || prefetched.current) return;
    // the replay page, once the pictures are up (the links' own prefetches are off: 10-16 of them fired while the
    // page hydrated, next to the first video bytes)
    const t = setTimeout(() => {
      prefetched.current = true;
      router.prefetch(`/courts/${court.slug}`);
    }, REPLAY_PREFETCH_MS);
    return () => clearTimeout(t);
  }, [anyLive, court.slug, router]);

  useEffect(() => {
    orderRef.current = onScreen.map((c) => c.path);
  });

  // ---- instant replay in place (components/live-rewind.ts) ----

  /** The tiles that can join a rewind starting now: on screen, with a picture, not waiting for a tap. A camera that
   *  is down or still connecting has nothing to rewind (and the replay page has nothing of that moment either). */
  const rewindable = () =>
    orderRef.current.filter((p) => {
      const c = clocks.current[p];
      return !!c && !blockedSet[p] && c.video.readyState >= 2 && c.latency() !== null;
    });
  /** The tiles a move acts on: the rewind's, or the ones that can start one. */
  const moving = () => {
    const rewind = rewindRef.current;
    return rewind ? rewindPaths(rewind, orderRef.current, clocks.current) : rewindable();
  };

  const publishRewind = () => {
    const rewind = rewindRef.current;
    if (!rewind) return setRw(null);
    const r = rewindReading(rewind, orderRef.current, clocks.current, livePlan(camsRef.current, offsetsRef.current, segsRef.current));
    if (r) setRw((u) => (sameUi(u, r) ? u : r));
  };

  /** To the replay page, `back` s before the frame on the lead tile, paused there or playing. `ago` is resolved
   *  there against the server's clock: a live frame is dated by its distance behind live, and a tablet's own clock
   *  may be seconds off. With no tile to read: `back` s behind where live sync would be, or (for "Replay") the
   *  replay's usual opening. */
  const handOff = (paths: string[], back: number, paused: boolean) => {
    const lead = leadOf(paths, clocks.current);
    const common = livePlan(camsRef.current, offsetsRef.current, segsRef.current).common;
    const ago = lead ? handoffAgo(lead.latency, offsetsRef.current[lead.path] ?? 0, back) : back > 0 ? handoffAgo(common, 0, back) : null;
    handedOff.current = true;
    router.push(replayHref(court.slug, ago, paused, onScreen.length === 1 ? lead?.path : undefined));
  };
  /** A rewound tile about to run out of what it can play (runningOut): the replay page plays on from the frame on
   *  screen, once. */
  const runOut = () => {
    const rewind = rewindRef.current;
    if (!rewind || handedOff.current) return;
    handOff(rewindPaths(rewind, orderRef.current, clocks.current), 0, false);
  };

  /** How far a tile's picture is behind where live sync puts it (s, latency less its delay; negative: ahead of it),
   *  or null without a dated picture. */
  const behindOf = (path: string): number | null => {
    const latency = clocks.current[path]?.latency() ?? null;
    return latency === null ? null : latency - delayOf(path);
  };

  /** -10 s, -30 s and the strip: every tile of the rewind (the tiles on screen with a picture, when it starts) moves
   *  to `toDepth(from)` s behind LIVE, `from` being where the pictures are now, inside what it holds -- a seek, nothing
   *  to download -- and plays on at 1x (or stays paused). The tiles in step move by the same amount, so they stay as
   *  close together as live sync had them (120-320 ms); one out of step (a stall, a jump live sync had not made yet:
   *  up to 1-3 s) lands on the others' moment instead, rather than staying that far off beside them for the whole
   *  rewind (review 2026-12-12). When any of them does not hold that moment, the replay page opens there instead,
   *  paused if the rewind was (a referee stopped on a frame goes on looking from there): a tile left out would show
   *  another moment beside the others. */
  const move = (toDepth: (from: number) => number) => {
    const rewind = rewindRef.current;
    const paths = moving();
    const behind: Record<string, number | null> = {};
    for (const p of paths) behind[p] = behindOf(p);
    // Where the pictures are: the moment most of them show, so that one tile out of step moves alone; at live
    // without a majority, where live sync puts them; rewound without one (two tiles apart), the lead's.
    const ref = consensus(paths.flatMap((p) => behind[p] ?? []), JUMP_IN_BUFFER_S) ?? (rewind ? null : 0);
    const lead = leadOf(paths, clocks.current);
    const leadBehind = lead ? (behind[lead.path] ?? 0) : 0;
    const from = Math.max(0, ref ?? leadBehind);
    const to = toDepth(from);
    // forward to LIVE (or so close to it that it is LIVE)
    if (rewind && to <= LIVE_SNAP_S) return goLive();
    const by = to - from;
    const tiles = paths.map((path) => {
      const c = clocks.current[path];
      const v = c.video;
      return { path, now: v.currentTime, spans: spansOf(v.buffered), native: c.native(), by: landingBy(behind[path], ref, by, JUMP_IN_BUFFER_S) };
    });
    const plan = to <= MAX_DEPTH_S ? planRewind(tiles, by, JUMP_LANDING_S) : null;
    // forward past what is downloaded is next to LIVE; back past it, the replay page (from the lead's frame to `to`)
    if (!plan) return rewind && by < 0 ? goLive() : handOff(paths, to - leadBehind, rewind?.paused ?? false);
    const next = rewind ?? { tiles: new Set(paths), paused: false };
    rewindRef.current = next;
    for (const t of tiles) {
      const c = clocks.current[t.path];
      const v = c.video;
      // What hls.js keeps behind the picture, for where the tile lands, set BEFORE it moves: hls.js trims to it on
      // the seek itself (FRAG_CHANGED on "seeked"), before the sync loop's next tick would set it. Set after, a move
      // forward from 30 s back to 10 s back kept 5 s behind the picture instead of 25 -- the stretch the strip shows
      // -- and the next -10 s went to the replay page (measured 2026-12-12, Chrome, hls.js 1.7.5).
      c.setBackBuffer(keptBehind((behind[t.path] ?? from) + t.by));
      v.playbackRate = 1;
      v.currentTime = plan[t.path];
      if (!next.paused && v.paused) v.play()?.catch(() => {});
    }
    publishRewind();
  };
  /** -10 s / -30 s (J): `by` s further back (negative: forward). */
  const rewindBy = (by: number) => move((from) => from + by);

  /** "Replay last 10 s" / "-30 s" (2026-12-21, the owner: it should open the replay page): the replay page, `back` s before
   *  the frame on screen, playing. It used to rewind the live tiles in place; that is still the J key and the strip. */
  const skip = (seconds: number, path?: string) => {
    // Forward from the live edge must never open the archive with a future date.
    const atLive = seconds > 0 && !rewindRef.current;
    if (!atLive) rewindBy(-seconds);
    if (path) {
      const label = seconds > 0 && !rewindRef.current ? T("c.live") : seconds > 0 ? T("lg.plus3") : T("lg.minus3");
      setGesture(previous => ({ path, seconds, label, id: (previous?.id ?? 0) + 1 }));
    }
  };

  /** A tap or a release on the strip, `depth` s behind LIVE. */
  const seekDepth = (depth: number) => {
    if (!leadOf(moving(), clocks.current) || depth < LIVE_SNAP_S) return goLive();
    move(() => depth);
  };

  /** Play / Pause on the rewound tiles. A picture paused until it is MAX_DEPTH_S behind live cannot play on here (the
   *  live playlist would no longer list what follows what the tiles hold): Play opens that frame on the replay page,
   *  playing. */
  const togglePause = () => {
    const rewind = rewindRef.current;
    if (!rewind) {
      const paths = rewindable();
      if (!paths.length) return;
      // Native HLS has no reliable DVR buffer. The archive can hold this frame.
      if (paths.some(p => clocks.current[p].native())) return openReplay();
      rewindRef.current = { tiles: new Set(paths), paused: true };
      for (const p of paths) clocks.current[p].video.pause();
      publishRewind();
      return;
    }
    const paths = rewindPaths(rewind, orderRef.current, clocks.current);
    if (rewind.paused) {
      const lead = leadOf(paths, clocks.current);
      if (lead && depthOf(lead.latency, delayOf(lead.path)) <= LIVE_SNAP_S) return goLive();
      if (lead && depthOf(lead.latency, delayOf(lead.path)) > MAX_DEPTH_S) return handOff(paths, 0, false);
      for (const p of paths) {
        const v = clocks.current[p].video;
        v.playbackRate = 1;
        v.play()?.catch(() => {});
      }
    } else {
      for (const p of paths) clocks.current[p].video.pause();
    }
    rewindRef.current = { ...rewind, paused: !rewind.paused };
    publishRewind();
  };

  /** LIVE: every tile back where live sync wants it (its delay behind live, toLive), the steering on again. A tile of
   *  the rewind kept loading the live edge all along, so that moment is downloaded: a seek inside its buffer. */
  const goLive = () => {
    const rewind = rewindRef.current;
    rewindRef.current = null;
    setRw(null);
    if (!rewind) return;
    for (const [path, c] of Object.entries(clocks.current)) {
      if (blockedSet[path]) {
        c.setBackBuffer(BACK_BUFFER_S);
        continue; // "Tap to start live" starts it
      }
      toLive(c, delayOf(path));
    }
  };

  /** "Replay": the replay page, paused on the frame on screen. The tiles stop on that frame first (a paused rewind,
   *  with LIVE and Play at hand), so the picture holds still while the replay page comes, and opens on it. */
  const openReplay = () => {
    const paths = moving();
    const lead = leadOf(paths, clocks.current);
    if (!lead) return router.push(`/courts/${court.slug}`);
    const ago = handoffAgo(lead.latency, offsetsRef.current[lead.path] ?? 0);
    rewindRef.current = { tiles: rewindRef.current?.tiles ?? new Set(paths), paused: true };
    for (const p of paths) clocks.current[p].video.pause();
    publishRewind();
    handedOff.current = true;
    router.push(replayHref(court.slug, ago, true, onScreen.length === 1 ? lead.path : undefined));
  };
  /** The one Replay key (there were three, and nobody could say how they differ, 2026-12-26): from the live picture ten seconds back, playing; from
   *  a moment somebody has gone back to here, that moment. */
  const onReplay = () => (rewindRef.current || !leadOf(moving(), clocks.current) ? openReplay() : handOff(moving(), 10, false));

  /** The cameras on screen under a camera choice (all of them when it matches none). */
  const shownFor = (f: string) => {
    const choice = cams.some((c) => liveShown(f, c)) ? f : "all";
    return cams.filter((c) => liveShown(choice, c)).map((c) => c.path);
  };
  /** Before cameras are shown: one not on screen now has nothing of the rewound moment (a hidden tile loads nothing,
   *  and MediaMTX's live playlist lists only its last seconds), so the rewind ends and every tile goes back to LIVE.
   *  Hiding cameras (full screen on one, fewer cameras) keeps it on the ones still shown. */
  const showing = (next: string[]) => {
    if (rewindRef.current && next.some((p) => !onScreenPaths.has(p))) goLive();
  };
  const chooseFocus = (f: string) => {
    showing(shownFor(f));
    setFocus(f);
  };
  /** Outside the club, a tap in the list of cameras. */
  const pickCamera = (path: string) => {
    if (!pick.picked.includes(path)) showing([path]);
    pick.tap(path);
  };

  useEffect(() => {
    goLiveRef.current = goLive;
    publishRef.current = publishRewind;
    runOutRef.current = runOut;
  });

  const startAll = () => {
    if (rewindRef.current) goLive();
    // In the tap itself: one play() per video lets each of them play from now on (WebKit lifts its tap rule per
    // element); the hidden ones stop again at once. The tiles then load and play (kick).
    for (const v of pageRef.current?.querySelectorAll("video") ?? []) {
      v.play()?.catch(() => {});
      if (v.closest("[hidden]")) v.pause();
    }
    setDetectorsGo(true);
    setKick((k) => k + 1);
  };

  const leaveFull = () => {
    const doc = document as FsDoc;
    if (!screen && (doc.fullscreenElement ?? doc.webkitFullscreenElement)) void (doc.exitFullscreen ?? doc.webkitExitFullscreen)?.call(doc);
    showing(shownFor(focusBeforeFull.current ?? focus));
    setFullCam(null);
    if (focusBeforeFull.current !== null) setFocus(focusBeforeFull.current);
    focusBeforeFull.current = null;
  };
  const leaveRef = useRef(leaveFull);
  useEffect(() => {
    leaveRef.current = leaveFull;
  });
  const toggleFull = (path: string) => {
    if (fullCam !== null) return leaveFull();
    focusBeforeFull.current = focusNow;
    setFullCam(path);
    const el = screen ? null : (pageRef.current as FsEl | null);
    const req = el?.requestFullscreen ?? el?.webkitRequestFullscreen;
    if (el && req) {
      try {
        const full = Promise.resolve(req.call(el));
        layOnItsSide(full);
        void full.catch(() => {});
      } catch {
        // no element full screen (an iPhone): the page covers the screen instead
      }
    }
  };
  // the phone's Back (an iPhone's swipe): out of the large picture, and only then out of the page
  useBackCloses([{ open: fullCam !== null, close: leaveFull }, { open: pick.open && fullCam === null, close: pick.close }], cams.map((c) => c.path).join());
  const switchFull = (dir: -1 | 1) => {
    const list = cams.map((c) => c.path);
    if (fullCam === null || list.length < 2) return;
    const next = list[(list.indexOf(fullCam) + dir + list.length) % list.length];
    showing([next]);
    setFullCam(next);
  };
  useEffect(() => {
    const h = () => {
      const doc = document as FsDoc;
      if (!(doc.fullscreenElement ?? doc.webkitFullscreenElement)) leaveRef.current();
    };
    document.addEventListener("fullscreenchange", h);
    document.addEventListener("webkitfullscreenchange", h);
    return () => {
      document.removeEventListener("fullscreenchange", h);
      document.removeEventListener("webkitfullscreenchange", h);
    };
  }, []);
  // F toggles full screen, comma/period switch cameras, J rewinds 10 s,
  // arrows move 3 s, K/space pause and End returns to live.
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || e.ctrlKey || e.metaKey || e.altKey) return;
      const k = e.key.toLowerCase();
      if (k === "f") {
        const target = fullCam ?? shownCams[0]?.path;
        if (target) toggleFull(target);
      } else if (fullCam !== null && (k === "," || k === ".")) switchFull(k === "," ? -1 : 1);
      else if (e.key === "Escape" && fullCam !== null) leaveFull();
      else if (k === "j") rewindBy(10);
      else if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
        e.preventDefault();
        skip(e.key === "ArrowLeft" ? -3 : 3);
      } else if ((e.code === "Space" && tag !== "BUTTON" && tag !== "A") || k === "k") {
        // (or a focused button takes the space too)
        e.preventDefault();
        togglePause();
      } else if (rewindRef.current && e.key === "End") goLive();
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  });

  return (
    <div
      ref={pageRef}
      className={`live-page live-station ${fullShown && !screen ? "ls-full" : ""}`}
      style={{ height: fullShown && !screen ? "100dvh" : "calc(100dvh - var(--chrome-top))" }}
    >
      <div className="ls-bar">
        <div className={`ls-title${screen ? " !ml-0" : ""}`}>
          {!screen && <Link href="/courts" prefetch={false} aria-label={T("c.backToCourts")}><ArrowLeft aria-hidden /></Link>}
          <h1><CourtSwitch court={court} page="live" /></h1>
        </div>
        {(cams.length > 1 || choosing) && !fullShown && (
          <div className="ls-views" role="group" aria-label={T("lg.cameraShown")}>
            {choosing && <CameraButton choice={pick} all={all} />}
            {cams.length > 1 && <button aria-pressed={focusNow === "all"} onClick={() => chooseFocus("all")}>
              <Grid2X2 aria-hidden />{cams.length === 2 ? T("lg.both") : T("lg.all")}
              {cams.length > 2 && <span>{cams.length}</span>}
            </button>}
            {!outside && groups.length > 1 && groups.map(g => (
              <button key={g} aria-pressed={focusNow === `group:${g}`} onClick={() => chooseFocus(`group:${g}`)}>
                {g === "var" ? <Columns2 aria-hidden /> : <Gauge aria-hidden />}
                {g === "var" ? "VAR" : T("c.highSpeed")}
              </button>
            ))}
            {cams.length > 1 && <label className="ls-focus" data-focus={cams.some(c => c.path === focusNow)}>
              <Focus aria-hidden />
              <span>{camLabel(lang, cams.find(c => c.path === focusNow)?.label) ?? T("lg.focus")}</span>
              <ChevronDown aria-hidden />
              <select
                aria-label={`${T("lg.focus")}: ${T("lg.showOne")}`}
                value={cams.some(c => c.path === focusNow) ? focusNow : ""}
                onChange={e => { chooseFocus(e.target.value || "all"); e.target.blur(); }}
              >
                <option value="">{T("c.allCameras")}</option>
                {cams.map(c => <option key={c.path} value={c.path}>{camLabel(lang, c.label)}</option>)}
              </select>
            </label>}
          </div>
        )}
        <div className="ls-status">
          {/* the game's score while the court computer records one on this court: +1 / Undo from here */}
          <CourtScore court={court.slug} variant="live" />
          {spread !== null && (
            <span className="ls-sync" title={T("lg.syncTip")}>
              {spread <= SYNC_OK_MS ? T("lg.inSync") : T("lg.syncing", { n: (spread / 1000).toFixed(1) })}
            </span>
          )}
          {rw ? (
            <span className="pill ls-delayed">
              {rw.paused ? <Pause fill="currentColor" aria-hidden /> : <RotateCcw aria-hidden />}
              {rw.paused ? T("lg.paused") : T("c.replay")}{rw.depth >= .5 && ` · ${fmtDepth(rw.depth, T("u.s"))}`}
            </span>
          ) : allDown && noFormat ? null : (
            <span className={`pill ${liveCount ? "pill-live" : allDown ? "pill-bad" : "pill-quiet"}`} title={T("lg.camsTip", { k: liveCount, n: onScreen.length })}>
              {liveCount > 0 && <span className="dot live" />}
              {liveCount
                ? liveCount < onScreen.length ? T("lg.liveK", { k: liveCount, n: onScreen.length }) : T("c.live")
                : allDown ? T("lg.noSignal") : `${T("c.connecting")}…`}
            </span>
          )}
        </div>
      </div>
      <div className="ls-view">
        <div className="tiles ls-tiles" style={liveGridFor(onScreen.length, club)}>
          {/* Keep every decoder mounted. The active flag gates the network for hidden tiles. */}
          {cams.map((cam, i) => {
            const shown = onScreenPaths.has(cam.path);
            const club = isClub(cam);
            return (
              <div key={cam.path} hidden={!shown} className="tile ls-tile">
                {shown && (
                  <div className="ls-caption">
                    {fullShown && cams.length > 1 && (
                      <button onClick={() => switchFull(-1)} aria-label={T("c.prevCamera")} title={T("c.prevCameraTip")}>
                        <ChevronLeft aria-hidden />
                      </button>
                    )}
                    <span className="ls-key" aria-hidden>{String.fromCharCode(65 + i)}</span>
                    {choosing && !fullShown
                      ? <CameraName choice={pick} cam={cam} className="ls-pick" />
                      : <span className="ls-name" title={camLabel(lang, cam.label)}>{camLabel(lang, cam.label.replace(/^Detector\s*·\s*/, ""))}</span>}
                    <span className="ls-fps">{cam.fps} fps</span>
                    {fullShown && cams.length > 1 && (
                      <button onClick={() => switchFull(1)} aria-label={T("c.nextCamera")} title={T("c.nextCameraTip")}>
                        <ChevronRight aria-hidden />
                      </button>
                    )}
                    <button
                      className="tile-full"
                      aria-label={fullShown ? T("c.leaveFull") : T("c.fullOf", { label: camLabel(lang, cam.label) })}
                      title={fullShown ? T("c.leaveFullTip") : T("c.fullTip")}
                      onClick={() => toggleFull(cam.path)}
                    >
                      {fullShown ? <Minimize2 aria-hidden /> : <Maximize2 aria-hidden />}
                    </button>
                  </div>
                )}
                <ZoomPan className="ls-video" skip={seconds => skip(seconds, cam.path)} label={camLabel(lang, cam.label)}>
                  <HlsPlayer
                    src={`/api/video/hls/${encodeURIComponent(cam.path)}/index.m3u8`}
                    active={shown && (club || detectorsMayStart)}
                    delay={() => delayOf(cam.path)}
                    rewound={() => !!rewindRef.current?.tiles.has(cam.path)}
                    kick={kick}
                    gone={cam.path in leaving}
                    quiet={noFormat === onScreen.length}
                    onClock={(c) => {
                      if (c) clocks.current[cam.path] = c;
                      else {
                        delete clocks.current[cam.path];
                        // its player stopped (hidden, dropped): whatever it starts again at is not the rewound moment
                        rewindRef.current?.tiles.delete(cam.path);
                      }
                    }}
                    onLive={(on) => tileLive(cam.path, club, on)}
                    onDown={(why) => setDownSet((m) => ((m[cam.path] ?? false) === why ? m : { ...m, [cam.path]: why }))}
                    onBlocked={(on) => setBlockedSet((m) => (!!m[cam.path] === on ? m : { ...m, [cam.path]: on }))}
                  />
                </ZoomPan>
                {shown && gesture?.path === cam.path && (
                  <span key={gesture.id} className={`ls-gesture ${gesture.seconds > 0 ? "is-right" : ""}`} aria-hidden
                    onAnimationEnd={() => setGesture(g => g?.id === gesture.id ? null : g)}>
                    {gesture.seconds > 0 ? <RotateCw /> : <RotateCcw />}{gesture.label}
                  </span>
                )}
                {shown && rw && !rw.tiles.includes(cam.path) && liveSet[cam.path] && (
                  <div className="ls-excluded">
                    <span>{T("lg.excluded")}</span>
                    <button onClick={goLive}>{T("lg.backLive")}</button>
                  </div>
                )}
              </div>
            );
          })}
          {blocked && (
            <button type="button" className="ls-blocked" onClick={startAll}>
              <span className="btn btn-accent"><Play aria-hidden />{T("lg.tapStart")}</span>
            </button>
          )}
        </div>
        {fullShown && !screen && <TurnHint />}
        {outside && pick.open && !fullShown && <CameraSheet choice={pick} all={all} at={null} onTap={pickCamera} />}
        {noFormat > 0 && !pick.open && <CannotShow all={noFormat === onScreen.length} />}
        {slow && !noFormat && !pick.open && !blocked && <SlowLine onKeep={onScreen.length > 1 ? () => pick.only(onScreen[0].path) : null} />}
      </div>
      <div className="ls-deck">
        <div className="ls-position">
          <span className="ls-time">{rw ? fmtDepth(rw.depth, T("u.s")) : T("lg.lastN", { n: REWIND_RANGE_S })}</span>
          <LiveRewindBar depth={rw?.depth ?? 0} held={rw?.held ?? liveHeld} onSeek={seekDepth} className="ls-rail" />
          <button className="ls-return" onClick={goLive} title={T("lg.backLiveTip")} disabled={!rw}>
            {/* red only while there is a live picture to speak of */}
            <span className={`dot ${anyLive || rw ? "live" : ""}`} aria-hidden />{rw ? T("lg.backLive") : T("c.live")}
          </button>
        </div>
        <div className="instant-row ls-actions">
          <div className="ls-jumps">
            <button className="ls-last" onClick={onReplay} title={T(rw ? "lg.fullTip" : "lg.back10Tip")}>
              <History aria-hidden />{T("c.replay")}
            </button>
          </div>
          <div className="ls-transport" role="group" aria-label={T("lg.playback")}>
            <button onClick={() => skip(-3)} aria-label={T("lg.back3")} title={T("lg.back3Tip")}>
              <RotateCcw aria-hidden /><span>3</span>
            </button>
            <button className="ls-play" onClick={togglePause} disabled={!rw && !anyLive} aria-label={rw?.paused ? T("c.play") : T("c.pause")}
              title={rw?.paused ? T("lg.playTip") : T("lg.pauseTip")}>
              {rw?.paused ? <Play fill="currentColor" aria-hidden /> : <Pause fill="currentColor" aria-hidden />}
            </button>
            <button onClick={() => skip(3)} aria-label={T("lg.fwd3")} title={T("lg.fwd3Tip")} disabled={!rw}>
              <RotateCw aria-hidden /><span>3</span>
            </button>
          </div>
          <div className="ls-open">
            <span className="ls-hint">{T("lg.hint")}</span>
          </div>
        </div>
        {rw?.paused && rw.depth > MAX_DEPTH_S && (
          <p className="ls-expired">{T("lg.expired")}</p>
        )}
      </div>
    </div>
  );
}

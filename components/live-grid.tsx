"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, History, Maximize2, Minimize2, Play, RotateCcw } from "lucide-react";
import type Hls from "hls.js";
import type { ErrorData, LevelDetails } from "hls.js";
import { hlsWorkerConfig, loadHls } from "@/lib/hls-loader";
import type { CameraConfig, CourtConfig } from "@/lib/types";
import { ZoomPan } from "./zoom-pan";
import { BallLoader } from "./brand";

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
  /** The camera's segment length from its playlist (s), or null before the playlist came. */
  segment: () => number | null;
  /** The end of the last whole segment its playlist lists (video time, s): how far forward a jump can land. */
  listedEnd: () => number | null;
  /** Waiting for data: a stall, or a jump being fetched. */
  stalled: () => boolean;
  /** This tile's delay (s), so hls.js's own re-syncs (a tile that fell out of the playlist) land where the page
   *  wants it. */
  setTarget: (seconds: number) => void;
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
 *  Now: one delay for all (LIVE_DELAY_S, more when a camera's picture arrives late, see livePlan). A tile behind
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
/** The delay every tile keeps behind live (s), when no camera needs more (livePlan). */
const LIVE_DELAY_S = 2.5;
/** A tile plays whole segments (lowLatencyMode off, below), so it must stay behind live by at least one segment
 *  plus the time to fetch the next one: this is that time (s), with room for a busy line. */
const FETCH_MARGIN_S = 1;
/** Segment length by camera system until the camera's playlist says (s): the club's NVR sends a keyframe every 2 s
 *  (measured on the 2 and 4 Dec recordings), the detector PC every 1 s. */
const SEGMENT_S: Record<"var" | "detector", number> = { var: 2, detector: 1 };
/** Segments in a MediaMTX live playlist (infra/mediamtx.yml hlsSegmentCount): a tile cannot sit further back. */
const PLAYLIST_SEGMENTS = 7;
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
/** Video kept behind the playhead (s): enough for the sync's jumps back; six tiles stay in an iPad's memory. */
const BACK_BUFFER_S = 10;
/** Waits before starting a dropped player again (ms): 0.5, 1, 2, 4 s, then every 4 s. It was a flat 5 s, after
 *  hls.js's own retries: ~9-11 s of "Reconnecting" for a tile (readers 2026-12-10). The cap keeps a camera that is
 *  really off at one request every 4 s. */
const RETRY_MS = [500, 1000, 2000, 4000];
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
const NO_HLS = "This browser cannot play the live stream.";
const NOT_STREAMING = "This camera is not streaming right now.";
const DROPPED = "The live picture dropped. Reconnecting…";

type HlsClass = typeof Hls;

/** What a tile's player tells the component around it. */
type TileHooks = {
  /** Shown and allowed to load, now. */
  active: () => boolean;
  /** This tile's delay behind live now (s). */
  delay: () => number;
  clock: (clock: LiveClock | null) => void;
  playing: (on: boolean) => void;
  stalled: (on: boolean) => void;
  error: (message: string | null) => void;
  blocked: (on: boolean) => void;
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
  private waitTimer: ReturnType<typeof setTimeout> | null = null;
  private hiddenAt: number | null = null;
  private awayTimer: ReturnType<typeof setTimeout> | null = null;
  /** Nothing loads: the page has been hidden AWAY_MS, or was opened hidden (a background tab). Shown again, the
   *  player starts afresh (onVisibility). */
  private away = document.hidden;
  /** Coming back, waiting for a fresh playlist before it jumps and plays (awaitPlaylist): this cancels the wait. */
  private resuming: (() => void) | null = null;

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
      segment: () => this.hls?.latestLevelDetails?.targetduration ?? null,
      listedEnd: () => this.listedEnd(),
      stalled: () => this.waiting,
      setTarget: (seconds) => {
        const hls = this.hls;
        if (hls && Math.abs((hls.config.liveSyncDuration ?? 0) - seconds) > 0.05) hls.targetLatency = seconds;
      },
    };
    video.addEventListener("waiting", this.onWaiting);
    video.addEventListener("playing", this.onPlaying);
    video.addEventListener("error", this.onVideoError);
    document.addEventListener("visibilitychange", this.onVisibility);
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
      // Whole segments, one playlist reload per segment: MediaMTX's low-latency playlists still play this way.
      // With low-latency mode on, hls.js held a playlist request open and fetched every 200 ms part of every
      // camera, 5-6 requests a second per camera (31-60 per iPad), for a latency the page never used (it sat
      // 3-6 s back); off: ~2.5 a second per camera, the same picture and first frame (measured 2026-12-10).
      lowLatencyMode: false,
      // where it starts: the same moment of the court clock as every other tile (livePlan)
      liveSyncDuration: this.h.delay(),
      backBufferLength: BACK_BUFFER_S,
      // the page alone sets playbackRate (the sync below); hls.js never speeds a tile up by itself
      maxLiveSyncPlaybackRate: 1,
      // Loading starts here, below, and only for a tile on screen: on its own hls.js starts it when the
      // playlist arrives (and again when it re-attaches the picture), so a tile hidden in the meantime downloaded
      // anyway.
      autoStartLoad: false,
    });
    this.hls = hls;
    this.H = H;
    hls.on(H.Events.ERROR, (_e, data) => {
      if (hls === this.hls) this.onError(H, data);
    });
    hls.on(H.Events.MANIFEST_PARSED, () => {
      if (hls !== this.hls) return;
      this.h.error(null);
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
    if (!data.fatal || this.disposed) return;
    const now = Date.now();
    if (data.type === H.ErrorTypes.MEDIA_ERROR && now - this.mediaErrAt > MEDIA_RECOVER_GAP_MS) {
      // a decode hiccup: hls.js rebuilds the decoder in place (a second one soon after: start again, below)
      this.mediaErrAt = now;
      this.hls?.recoverMediaError();
      // (a tile coming back plays once its playlist came, see resume)
      if (!this.parked && !this.away && !this.resuming) this.play();
      return;
    }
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

  private fail(message: string) {
    this.h.error(message);
    this.h.playing(false);
    const wait = RETRY_MS[Math.min(this.fails, RETRY_MS.length - 1)];
    this.fails++;
    this.restart(wait);
  }

  private teardown() {
    this.gen++;
    this.cancelResume();
    this.h.clock(null);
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
        const at = Math.min(this.target(d), d.fragmentEnd - JUMP_LANDING_S);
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

  /** The furthest a jump can land by playlist `d` (video time, s): JUMP_LANDING_S before the end of the whole
   *  segments it lists and of the picture's duration. NaN while the picture has no duration. */
  private reach(d: LevelDetails): number {
    return Math.min(d.fragmentEnd, this.video.duration) - JUMP_LANDING_S;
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

  private onWaiting = () => {
    if (this.parked) return;
    this.waiting = true;
    // a short wait (a jump inside the buffer) shows nothing; a stall shows the loader, so a frozen picture no
    // longer passes for live
    this.waitTimer ??= setTimeout(() => {
      this.waitTimer = null;
      if (this.waiting) this.h.stalled(true);
    }, STALL_SHOW_MS);
  };

  private onPlaying = () => {
    // queued before a pause (the page's "Tap to start live" plays the hidden tiles for an instant): not live
    if (this.video.paused) return;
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
    if (this.hls) return this.hls.latestLevelDetails?.fragmentEnd ?? null;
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
  kick,
  gone = false,
  className,
  onClock,
  onLive,
  onBlocked,
}: {
  src: string;
  /** Shown and allowed to load. A tile that turns inactive keeps its player: downloads stop, the picture pauses. */
  active: boolean;
  /** This tile's delay behind live now (s): where it starts, and where it rejoins live after being hidden. */
  delay: () => number;
  /** Bumped by the page's "Tap to start live": a player whose play() was refused loads and plays again. */
  kick: number;
  /** The camera left the publishing list a moment ago: the tile stays a few seconds, reconnecting. */
  gone?: boolean;
  className?: string;
  /** Hands the live grid this tile's clock while it is on screen and playing (null otherwise). */
  onClock?: (clock: LiveClock | null) => void;
  /** Whether the tile shows a moving picture (the page's "Live" reads it). */
  onLive?: (live: boolean) => void;
  /** Whether the browser refused to play without a tap. */
  onBlocked?: (blocked: boolean) => void;
}) {
  const ref = useRef<HTMLVideoElement>(null);
  const tile = useRef<LiveTile | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [playing, setPlaying] = useState(false);
  const [stalled, setStalled] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const latest = useRef({ active, delay, onClock, onLive, onBlocked });
  useEffect(() => {
    latest.current = { active, delay, onClock, onLive, onBlocked };
  });
  const live = active && playing && !stalled && !err && !blocked;
  useEffect(() => {
    latest.current.onLive?.(live);
  }, [live]);
  useEffect(() => () => latest.current.onLive?.(false), []);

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

  // a camera that left the list says it reconnects (unless its picture still moves)
  const message = gone && (!playing || err) ? "Reconnecting…" : err;
  return (
    <div className="relative w-full h-full">
      <video
        ref={ref}
        muted
        playsInline
        // after hls.js rebuilds the decoder (recoverMediaError) the element plays on by itself
        autoPlay
        className={className ?? "w-full h-full object-contain bg-black"}
      />
      {message ? (
        <div className="absolute inset-0 grid place-items-center content-center gap-1 text-sm bg-black/60 p-4 text-center pointer-events-none">
          <span className="muted">{message}</span>
          {message !== NO_HLS && <span className="text-xs muted opacity-70">Trying again every few seconds</span>}
        </div>
      ) : blocked ? null : !playing || stalled ? (
        <div className="absolute inset-0 grid place-items-center pointer-events-none">
          <BallLoader label={playing ? "Loading" : "Connecting"} className="scale-75" />
        </div>
      ) : null}
    </div>
  );
}

/** Same tiling as the replay page: two side by side (stacked in portrait),
 *  then 2 x 2, then 3 x 2. */
function liveGridFor(n: number): string {
  if (n <= 1) return "grid-cols-1 grid-rows-1";
  if (n === 2) return "portrait:grid-rows-2 portrait:grid-cols-1 landscape:grid-cols-2 landscape:grid-rows-1";
  if (n <= 4) return "grid-cols-2 grid-rows-2";
  if (n <= 6) return "portrait:grid-cols-2 portrait:grid-rows-3 landscape:grid-cols-3 landscape:grid-rows-2";
  // the club's two and up to seven high-speed cameras of the whole court
  return "portrait:grid-cols-2 landscape:grid-cols-3 auto-rows-fr";
}

/** Focus, as on the replay page: "all", "group:<var|detector>", or one camera's path. */
function liveShown(focus: string, cam: CameraConfig): boolean {
  if (focus === "all" || focus === cam.path) return true;
  return focus.startsWith("group:") && (cam.group ?? "var") === focus.slice(6);
}

const isClub = (c: CameraConfig) => (c.group ?? "var") === "var";

type Plan = { common: number; delay: Record<string, number> };

/** The delay behind live (s) of every camera on the page, so that all of them show the same moment of the court
 *  clock. A camera's Align offset is added to its times (a picture that arrives 1.4 s late has -1400): it needs that
 *  much less delay for the same moment. Each camera also has a floor, a whole segment plus the time to fetch the
 *  next one, and a ceiling, the playlist it can reach. The common delay is the least that gives every camera its
 *  floor: 2.5 s, or 3 s with a club camera and its 2 s segments; more when a club picture arrives late. Over every
 *  camera on the page, shown or not, so a camera shown again rejoins the same moment. `segs`: the segment lengths
 *  the players have read from their playlists. */
function livePlan(cams: CameraConfig[], offsets: Record<string, number>, segs: Record<string, number>): Plan {
  const need = cams.map((c) => {
    const seg = Math.max(SEGMENT_S[c.group ?? "var"], segs[c.path] ?? 0);
    const min = seg + FETCH_MARGIN_S;
    return { path: c.path, off: (offsets[c.path] ?? 0) / 1000, min, max: Math.max(min, seg * (PLAYLIST_SEGMENTS - 1)) };
  });
  const common = Math.max(LIVE_DELAY_S, ...need.map((n) => n.min - n.off));
  const delay: Record<string, number> = {};
  for (const n of need) delay[n.path] = Math.min(n.max, Math.max(n.min, common + n.off));
  return { common, delay };
}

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

export function LiveGrid({ court, offsets }: { court: CourtConfig; offsets: Record<string, number> }) {
  const router = useRouter();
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
  // the tiles whose browser wants a tap before playing, and the page's answer to that tap
  const [blockedSet, setBlockedSet] = useState<Record<string, boolean>>({});
  const [kick, setKick] = useState(0);
  /** Spread between the tiles' pictures (ms), null while fewer than two play. */
  const [spread, setSpread] = useState<number | null>(null);
  const [detectorsGo, setDetectorsGo] = useState(false);
  const [leaving, setLeaving] = useState<Record<string, Leaving>>({});

  const cams = withLeaving(court.cameras, leaving);
  // what the sync loop, the camera poll and the players read between renders
  const camsRef = useRef(cams);
  const listedRef = useRef(court.cameras);
  const leavingRef = useRef(leaving);
  const offsetsRef = useRef(offsets);
  const segsRef = useRef<Record<string, number>>({});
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
  const delayOf = (path: string) =>
    livePlan(camsRef.current, offsetsRef.current, segsRef.current).delay[path] ?? LIVE_DELAY_S;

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
        const res = await fetch(`/api/live/cameras?court=${encodeURIComponent(court.slug)}`, { cache: "no-store" });
        if (!res.ok) return;
        const data = (await res.json()) as { cameras?: unknown; offsets?: unknown };
        if (data.offsets && typeof data.offsets === "object") offsetsRef.current = data.offsets as Record<string, number>;
        if (!Array.isArray(data.cameras)) return;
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
        if ((data.cameras as string[]).some((p) => !onServer(p))) router.refresh();
      } catch {
        // offline for a moment: ask again next time
      }
    };
    const t = setInterval(() => void check(), CAMERAS_EVERY_MS);
    return () => {
      clearInterval(t);
      for (const x of timers.values()) clearTimeout(x);
    };
  }, [court.slug, router]);

  useEffect(() => {
    // the detector tiles start after a second at the latest (a club camera that is down must not hold them)
    const t = setTimeout(() => setDetectorsGo(true), DETECTOR_HEAD_START_MS);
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
        const s = c.segment();
        if (s) segsRef.current[path] = s;
      }
      const plan = livePlan(camsRef.current, offs, segsRef.current);
      // the moment on screen of each tile that plays, on the court clock
      const at: number[] = [];
      for (const [path, c] of tiles) {
        const target = plan.delay[path] ?? plan.common;
        c.setTarget(target);
        const v = c.video;
        const latency = c.latency();
        // a tile waiting for data, jumping, or not started yet is left out until it plays again
        if (latency === null || v.paused || v.seeking || v.readyState < 3 || c.stalled()) continue;
        at.push(now - latency * 1000 + (offs[path] ?? 0));
        steer(c, latency - target, jumped, now);
      }
      // round, so the header re-renders only when the reading changes
      const worst = at.length > 1 ? Math.round((Math.max(...at) - Math.min(...at)) / 20) * 20 : null;
      setSpread((s) => (s === worst ? s : worst));
    }, SYNC_EVERY_MS);
    return () => clearInterval(sync);
  }, []);

  const groups = [...new Set(cams.map((c) => c.group ?? "var"))];
  const highSpeed = cams.filter((c) => c.group === "detector").length;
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

  const tileLive = (path: string, club: boolean, on: boolean) => {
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

  const startAll = () => {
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
    if (doc.fullscreenElement ?? doc.webkitFullscreenElement) void (doc.exitFullscreen ?? doc.webkitExitFullscreen)?.call(doc);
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
    const el = pageRef.current as FsEl | null;
    const req = el?.requestFullscreen ?? el?.webkitRequestFullscreen;
    if (el && req) {
      try {
        void Promise.resolve(req.call(el)).catch(() => {});
      } catch {
        // no element full screen (an iPhone): the page covers the screen instead
      }
    }
  };
  const switchFull = (dir: -1 | 1) => {
    const list = cams.map((c) => c.path);
    if (fullCam === null || list.length < 2) return;
    setFullCam(list[(list.indexOf(fullCam) + dir + list.length) % list.length]);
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
  // keyboard: F full screen (the first camera on screen), , . other cameras, Esc leaves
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
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  });

  return (
    <div
      ref={pageRef}
      className={`live-page flex flex-col overflow-y-auto fade ${fullShown ? "fixed inset-0 z-[60]" : ""}`}
      style={{
        height: fullShown ? "100dvh" : "calc(100dvh - var(--chrome-top))",
        background: fullShown ? "var(--bg)" : undefined,
        paddingTop: fullShown ? "env(safe-area-inset-top)" : undefined,
      }}
    >
      <div
        className={`shrink-0 flex flex-wrap items-center gap-x-2 gap-y-1 px-2 sm:px-3 py-1.5 ${fullShown ? "short:!hidden" : ""}`}
        style={{ borderBottom: "1px solid var(--line)" }}
      >
        <Link
          href="/courts"
          prefetch={false}
          className="grid place-items-center h-9 w-9 rounded-full muted hover:!text-[var(--accent)]"
          aria-label="back to courts"
        >
          <ChevronLeft className="icon" aria-hidden />
        </Link>
        <h1 className="display text-2xl sm:text-[1.7rem] pt-0.5 truncate min-w-0">{court.name}</h1>
        {/* what is really coming in: "Live" with a moving picture, else said plainly */}
        <span
          className={`pill tabular-nums ${liveCount > 0 ? "pill-live" : "pill-bad"}`}
          title={`${liveCount} of the ${onScreen.length} cameras on screen streaming`}
        >
          {liveCount > 0 && <span className="dot live" />}
          {liveCount > 0 ? (liveCount < onScreen.length ? `Live · ${liveCount}/${onScreen.length}` : "Live") : "No signal"}
        </span>
        {highSpeed > 0 && (
          <span className="pill pill-quiet hidden sm:inline-flex" title="The in/out system's high-speed cameras, sent by the detector PC while it runs">
            +{highSpeed} high-speed
          </span>
        )}
        {spread !== null && (
          <span
            className={`pill tabular-nums ${spread <= SYNC_OK_MS ? "pill-ok" : "pill-quiet"}`}
            title="The cameras are held on the same moment (the time each frame reached the server, with the Align offsets)"
          >
            {spread <= SYNC_OK_MS ? "In sync" : `Syncing ${(spread / 1000).toFixed(1)} s`}
          </span>
        )}
        <Link href={`/courts/${court.slug}`} prefetch={false} className="btn btn-accent ml-auto !min-h-10 text-sm sm:order-last">
          <History className="icon" aria-hidden />
          <span className="hidden sm:inline">Replay</span>
        </Link>
        {cams.length > 1 && !fullShown && (
          // which cameras: as on the replay page; a row of its own on a phone
          <div className="flex gap-1 basis-full sm:basis-auto sm:ml-auto items-center" role="group" aria-label="cameras shown">
            <button
              className="seg !text-xs !min-h-8 px-2 flex-1 sm:flex-none whitespace-nowrap"
              aria-pressed={focusNow === "all"}
              onClick={() => setFocus("all")}
            >
              {cams.length === 2 ? "Both" : "All"}
            </button>
            {groups.length > 1 &&
              groups.map((g) => (
                <button
                  key={g}
                  className="seg !text-xs !min-h-8 px-2 flex-1 sm:flex-none whitespace-nowrap"
                  aria-pressed={focusNow === `group:${g}`}
                  onClick={() => setFocus(`group:${g}`)}
                >
                  {g === "var" ? "VAR" : "High-speed"}
                </button>
              ))}
            <select
              aria-label="show one camera"
              className="!text-xs !min-h-8 px-1 flex-1 sm:flex-none min-w-0 rounded-lg"
              style={
                cams.some((c) => c.path === focusNow)
                  ? { background: "var(--accent)", color: "var(--on-accent)", borderColor: "transparent" }
                  : { background: "transparent" }
              }
              value={cams.some((c) => c.path === focusNow) ? focusNow : ""}
              onChange={(e) => e.target.value && setFocus(e.target.value)}
            >
              <option value="">One camera…</option>
              {cams.map((cam) => (
                <option key={cam.path} value={cam.path}>
                  {cam.label}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>
      <div
        className={`tiles relative flex-1 grid gap-1 p-1 ${liveGridFor(onScreen.length)}`}
        style={{ minHeight: "clamp(200px, 45dvh, 520px)" }}
      >
        {/* Every camera keeps its tile and player; the ones not on screen are hidden (no grid cell) and load
            nothing. Leaving full screen or going back to All used to rebuild five players from nothing. */}
        {cams.map((cam) => {
          const shown = onScreenPaths.has(cam.path);
          const club = isClub(cam);
          return (
            <div
              key={cam.path}
              hidden={!shown}
              className="tile relative min-h-0 rounded-lg overflow-hidden"
              style={{ background: "#000", border: fullShown ? "none" : "1px solid var(--line)" }}
            >
              <ZoomPan className="w-full h-full">
                <HlsPlayer
                  src={`/api/video/hls/${encodeURIComponent(cam.path)}/index.m3u8`}
                  active={shown && (club || detectorsMayStart)}
                  delay={() => delayOf(cam.path)}
                  kick={kick}
                  gone={cam.path in leaving}
                  onClock={(c) => {
                    if (c) clocks.current[cam.path] = c;
                    else delete clocks.current[cam.path];
                  }}
                  onLive={(on) => tileLive(cam.path, club, on)}
                  onBlocked={(on) => setBlockedSet((m) => (!!m[cam.path] === on ? m : { ...m, [cam.path]: on }))}
                />
              </ZoomPan>
              {shown &&
                (fullShown && cams.length > 1 ? (
                  <div className="absolute left-2 top-2 z-10 flex items-center gap-1">
                    <button className="zoom-btn !px-2" onClick={() => switchFull(-1)} aria-label="previous camera" title="Previous camera (,)">
                      <ChevronLeft className="icon" aria-hidden />
                    </button>
                    <div className="tile-label pointer-events-none">{cam.label}</div>
                    <button className="zoom-btn !px-2" onClick={() => switchFull(1)} aria-label="next camera" title="Next camera (.)">
                      <ChevronRight className="icon" aria-hidden />
                    </button>
                  </div>
                ) : (
                  <div className="absolute left-2 top-2 tile-label pointer-events-none">{cam.label}</div>
                ))}
              {shown && (
                <button
                  className="tile-full !min-h-9 !min-w-9 !px-2 absolute right-2 bottom-2 z-10 rounded-full glass inline-flex items-center justify-center"
                  aria-label={fullShown ? "leave full screen" : `${cam.label} full screen`}
                  title={fullShown ? "Leave full screen (Esc or F)" : "Full screen (F)"}
                  onClick={() => toggleFull(cam.path)}
                >
                  {fullShown ? <Minimize2 className="icon" aria-hidden /> : <Maximize2 className="icon" aria-hidden />}
                </button>
              )}
            </div>
          );
        })}
        {blocked && (
          // the browser will not start video without a tap (an iPad in Low Power Mode): one tap starts every tile
          <button type="button" className="absolute inset-0 z-20 grid place-items-center bg-black/50" onClick={startAll}>
            <span className="btn btn-accent pointer-events-none">
              <Play className="icon" aria-hidden />
              Tap to start live
            </span>
          </button>
        )}
      </div>
      {/* instant replay: open the replay that far back, already playing */}
      <div
        className="shrink-0 px-2 sm:px-3 pt-2 space-y-1.5"
        style={{
          borderTop: "1px solid var(--line)",
          background: "var(--panel)",
          paddingBottom: "max(0.5rem, env(safe-area-inset-bottom))",
        }}
      >
        <div className="instant-row flex items-center gap-1.5">
          <span className="eyebrow hidden sm:inline pr-1">Instant replay</span>
          {[10, 30, 60].map((s) => (
            <Link key={s} href={`/courts/${court.slug}?back=${s}`} prefetch={false} className="btn btn-accent flex-1 sm:flex-none !min-h-11">
              <RotateCcw className="icon" aria-hidden />
              {s} s
            </Link>
          ))}
        </div>
        <p className="text-xs muted">Live runs a few seconds behind the court. For anything disputed, use replay.</p>
      </div>
    </div>
  );
}

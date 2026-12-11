/** One camera of the replay console: a <video> playing that camera's whole
 *  replay buffer as one HLS timeline (lib/recordings.ts serves it), plus the
 *  mapping between the video's own time and the wall clock.
 *
 *  hls.js wherever Media Source Extensions exist (desktop, Android, iPad,
 *  iPhone on iOS 17.1+ through ManagedMediaSource); the browser's own HLS
 *  player on an older iPhone. `?engine=native` or `?engine=hls` on the page
 *  URL forces one for testing.
 *
 *  Browser only: import it from client components. */

import type Hls from "hls.js";
import type { ErrorData, Fragment, FragLoadedData, HlsConfig } from "hls.js";
import { hlsWorkerConfig, loadHls } from "./hls-loader";

export type Engine = "hls" | "native";
export type WallRange = [number, number];

/** Seconds of video downloaded ahead of the playhead (hls.js maxBufferLength). The console picks one per camera
 *  from what it is doing (components/replay-console.tsx, applyBudgets): six full-rate cameras share one line, and
 *  every byte fetched ahead competes with the picture someone is waiting for (readers 2026-12-10). */
export const AHEAD = {
  /** playing: the camera the clock follows, and every camera while one or two are shown */
  playing: 10,
  /** playing with more than two cameras shown: the others (six cameras need ~20 Mbit/s at 1x) */
  follower: 4,
  /** paused: the next segment only once the playhead is within a second of the end of the one it is in. A VAR
   *  user jumps around: with 4 s a paused jump moved ~15 MB for six cameras to show 5 MB (readers 2026-12-10) */
  paused: 1,
  /** a jump or the opening, until every shown camera shows its picture there: only the segment holding the
   *  moment, so nobody's lookahead queues ahead of another camera's first picture */
  first: 0.5,
} as const;

/** Seconds kept behind the playhead (hls.js backBufferLength): −10 and a replay of the last 30 s stay downloaded
 *  on the camera the clock follows; the others keep less (six cameras x 60 s was ~180 MB of SourceBuffer on an
 *  iPad, which may evict it and then download it again). */
export const BEHIND = { leader: 30, follower: 20 } as const;

export function playlistUrl(camera: string, epoch: string) {
  return `/api/replay/${encodeURIComponent(camera)}/index.m3u8?e=${encodeURIComponent(epoch)}`;
}

// hls.js starts downloading as soon as this module runs in the browser (with the console's own code, during
// hydration), not when the console's first effect asks for it: that put its 178 KB after hydration, 0.3-0.45 s
// before the first video request on a cold load (readers 2026-12-10). A failure here is reported where it is used.
if (typeof window !== "undefined") void loadHls().catch(() => {});

export async function pickEngine(): Promise<Engine | null> {
  const forced = new URLSearchParams(window.location.search).get("engine");
  if (forced === "native" || forced === "hls") return forced;
  const H = await loadHls();
  if (H.isSupported()) return "hls";
  if (document.createElement("video").canPlayType("application/vnd.apple.mpegurl")) return "native";
  return null;
}

export type PlayerCallbacks = {
  /** The playlist changed (new segments at the live edge, or the first load). */
  onUpdate: () => void;
  /** Unrecoverable: the console starts a fresh player at the same moment. */
  onFatal: (why: string) => void;
  /** A segment arrived, [start, end) in video time: the console lets the cameras that wait for this one go. */
  onFragLoaded?: (start: number, end: number) => void;
};

/** Index of the last element for which `ok` holds, in an array sorted so
 *  that `ok` is true for a prefix. -1 when none. */
function lastWhere<T>(a: readonly T[], ok: (x: T) => boolean): number {
  let lo = 0;
  let hi = a.length - 1;
  let k = -1;
  while (lo <= hi) {
    const m = (lo + hi) >> 1;
    if (ok(a[m])) {
      k = m;
      lo = m + 1;
    } else hi = m - 1;
  }
  return k;
}

export class CameraPlayer {
  hls: Hls | null = null;
  /** Presentation time of the frame on screen (requestVideoFrameCallback),
   *  for exact frame steps. */
  frameTime: number | null = null;
  private disposed = false;
  private pending: number | null = null;
  private inflight: number | null = null;
  /** What the console wants: downloading or stopped. Kept before hls.js exists too: a camera hidden when its
   *  player starts never downloads (that wish used to be dropped while hls.js was still loading, and every
   *  restarted hidden camera fetched its playlist, a segment and its lookahead anyway, readers 2026-12-10). */
  private loading = true;
  /** The first playlist arrived and the opening position was decided: hls.js may be told to load. (A load asked
   *  for before that would start at hls.js's own default, the live edge.) */
  private started = false;
  /** Where to begin when loading is asked for before the start (video time), e.g. a hidden camera shown again. */
  private resumeAt: number | null = null;
  /** hls.js lookahead and back buffer (s), set by the console (AHEAD / BEHIND above). */
  private ahead: number = AHEAD.paused;
  private behind: number = BEHIND.leader;
  /** Seconds this camera's segments took to download lately (smoothed), for a follower's catch-up. */
  private loadEwma: number | null = null;
  private rangesCache: { key: unknown; off: number; ranges: WallRange[] } | null = null;
  /** This camera's clock correction (ms, lib/offsets.ts): added to every
   *  recorded time, so cameras of different systems show the same moment.
   *  Every wall-clock value this class returns or takes is on the court clock. */
  offsetMs = 0;
  /** The 120 fps view (components/hifps-layer.tsx) showing over this camera: the moment of ITS frame (court
   *  clock), so the drawings follow the sharp picture's frames; null when the plain picture shows. */
  hifpsWall: number | null = null;
  /** Where the player was told to open (video time), until it is there.
   *  Before that the element sits at 0 -- the oldest moment of the buffer --
   *  and must not be taken for the position on screen. */
  private openAt: number | null = null;
  private positioned = false;
  private recoveries: number[] = [];

  constructor(
    readonly camera: string,
    readonly epoch: string,
    readonly video: HTMLVideoElement,
    readonly engine: Engine,
    private cb: PlayerCallbacks,
  ) {
    video.addEventListener("seeked", this.onSeeked);
    this.watchFrames();
  }

  /** Starts the player. `startWall` = the moment to open at (ms, court clock), or null for `fallbackLead`
   *  seconds behind the newest recorded moment. Downloading starts there unless setLoading(false) came first. */
  async start(startWall: number | null, fallbackLead: number) {
    try {
      await this.startInner(startWall, fallbackLead);
    } catch (e) {
      if (!this.disposed) this.cb.onFatal((e as Error).message);
    }
  }

  private async startInner(startWall: number | null, fallbackLead: number) {
    const url = playlistUrl(this.camera, this.epoch);
    if (this.engine === "native") {
      this.video.src = url;
      this.video.addEventListener(
        "loadedmetadata",
        () => {
          if (this.disposed) return;
          const t = (startWall !== null ? this.timeAt(startWall, true) : null) ?? this.fallbackStart(fallbackLead);
          if (t !== null) this.video.currentTime = t;
          this.positioned = true;
          this.started = true;
          this.cb.onUpdate();
        },
        { once: true },
      );
      this.video.addEventListener("error", () => !this.disposed && this.cb.onFatal("the browser stopped the stream"));
      return;
    }

    const H = await loadHls();
    if (this.disposed) return;
    const config: Partial<HlsConfig> = {
      autoStartLoad: false,
      // not progressive: hls.js 1.7 copies a half-parsed segment's duration
      // into the refreshed live playlist and the timeline drifts (measured)
      progressive: false,
      lowLatencyMode: false,
      backBufferLength: this.behind,
      maxBufferLength: this.ahead,
      maxMaxBufferLength: 40,
      maxBufferSize: 60 * 1000 * 1000,
      // a replay tool never speeds up to catch the live edge (and hls.js's
      // default liveMaxLatencyDurationCount, Infinity, never jumps there)
      maxLiveSyncPlaybackRate: 1,
      liveDurationInfinity: false,
      startFragPrefetch: false,
      testBandwidth: false,
      capLevelToPlayerSize: false,
      // the transmuxer in a worker where the site ships hls.js's worker file (lib/hls-loader.ts): the ESM build
      // has none of its own, so `enableWorker: true` alone did nothing and every segment of six cameras was
      // demuxed on the main thread, next to React and the drawings (readers 2026-12-10)
      ...hlsWorkerConfig(),
    };
    const hls = new H(config);
    this.hls = hls;
    const onDetails = () => {
      if (this.disposed) return;
      this.rangesCache = null;
      if (!this.started) {
        this.started = true;
        const t = (startWall !== null ? this.timeAt(startWall, true) : null) ?? this.fallbackStart(fallbackLead) ?? -1;
        const at = this.resumeAt ?? t;
        this.resumeAt = null;
        this.openAt = at >= 0 ? at : null;
        if (this.loading) hls.startLoad(at);
      }
      this.cb.onUpdate();
    };
    hls.on(H.Events.LEVEL_LOADED, onDetails);
    hls.on(H.Events.LEVEL_UPDATED, onDetails);
    hls.on(H.Events.FRAG_LOADED, (_e, data: FragLoadedData) => {
      const f = data.frag;
      if (this.disposed || data.part || String(f.type) !== "main") return;
      // how long its segments take to arrive now (the line is shared with the other cameras)
      const sec = (f.stats.loading.end - f.stats.loading.start) / 1000;
      if (sec > 0) this.loadEwma = this.loadEwma === null ? sec : this.loadEwma * 0.5 + sec * 0.5;
      this.cb.onFragLoaded?.(f.start, f.start + f.duration);
    });
    hls.on(H.Events.ERROR, (_e, data) => this.onError(H, data));
    hls.attachMedia(this.video);
    hls.loadSource(url);
  }

  /** A new correction (the Align panel, or someone else's save). */
  setOffset(ms: number) {
    if (ms === this.offsetMs) return;
    this.offsetMs = ms;
    this.rangesCache = null;
  }

  destroy() {
    this.disposed = true;
    this.video.removeEventListener("seeked", this.onSeeked);
    this.hls?.destroy();
    this.hls = null;
    if (this.engine === "native" || this.video.getAttribute("src")) {
      this.video.removeAttribute("src");
      this.video.load();
    }
  }

  private onError(H: typeof Hls, data: ErrorData) {
    if (this.disposed) return;
    const code = (data.response as { code?: number } | undefined)?.code;
    if (code === 410) {
      // the server restarted and renumbered its segments
      this.cb.onFatal("restarted");
      return;
    }
    if (!data.fatal) return;
    if (data.type === H.ErrorTypes.MEDIA_ERROR) {
      // a decode hiccup: hls.js can rebuild the decoder in place, but not
      // for ever (a codec this device cannot play would loop)
      const now = Date.now();
      this.recoveries = this.recoveries.filter((t) => now - t < 10_000);
      if (this.recoveries.length < 2) {
        this.recoveries.push(now);
        this.hls?.recoverMediaError();
        return;
      }
    }
    this.cb.onFatal(data.details);
  }

  // ------------------------------------------------------------- timeline

  private fragments(): Fragment[] {
    const d = this.hls?.levels?.[0]?.details;
    return (d?.fragments as Fragment[] | undefined) ?? [];
  }

  private startDate(): number | null {
    const sd = (this.video as HTMLVideoElement & { getStartDate?: () => Date }).getStartDate?.();
    const ms = sd ? sd.getTime() : NaN;
    return Number.isFinite(ms) ? ms : null;
  }

  /** Wall clock (ms) of video time `t`, or null before the playlist loads. */
  wallAt(t: number): number | null {
    if (this.engine === "native") {
      const d = this.startDate();
      return d === null ? null : d + t * 1000 + this.offsetMs;
    }
    const fs = this.fragments();
    const i = lastWhere(fs, (f) => f.start <= t + 1e-4);
    if (i < 0) return null;
    const f = fs[i];
    if (f.programDateTime === null) return null;
    return f.programDateTime + (t - f.start) * 1000 + this.offsetMs;
  }

  /** Video time showing wall-clock moment `ms`. Null when this camera
   *  recorded nothing then; with `snap`, the next moment it did record. */
  timeAt(ms: number, snap = false): number | null {
    ms -= this.offsetMs; // court clock -> this camera's recorded clock
    if (this.engine === "native") {
      const d = this.startDate();
      if (d === null) return null;
      const t = (ms - d) / 1000;
      const s = this.video.seekable;
      if (!s.length) return t;
      if (t < s.start(0)) return snap ? s.start(0) : null;
      if (t > s.end(s.length - 1)) return snap ? s.end(s.length - 1) : null;
      return t;
    }
    const fs = this.fragments();
    if (!fs.length) return null;
    const i = lastWhere(fs, (f) => f.programDateTime !== null && f.programDateTime <= ms);
    if (i < 0) return snap ? fs[0].start : null;
    const f = fs[i];
    const into = (ms - (f.programDateTime as number)) / 1000;
    if (into <= f.duration + 0.05) return f.start + into;
    if (i + 1 < fs.length) return snap ? fs[i + 1].start : null; // in a gap
    return snap ? f.start + Math.max(0, f.duration - 0.05) : null; // past the newest frame
  }

  /** Newest recorded moment in the playlist (ms). */
  liveEdge(): number | null {
    if (this.engine === "native") {
      const s = this.video.seekable;
      return s.length ? this.wallAt(s.end(s.length - 1)) : null;
    }
    const fs = this.fragments();
    const f = fs[fs.length - 1];
    return f && f.programDateTime !== null ? f.programDateTime + f.duration * 1000 + this.offsetMs : null;
  }

  /** Recorded spans (ms) according to the playlist. */
  ranges(): WallRange[] {
    if (this.engine === "native") {
      const s = this.video.seekable;
      const out: WallRange[] = [];
      for (let i = 0; i < s.length; i++) {
        const a = this.wallAt(s.start(i));
        const b = this.wallAt(s.end(i));
        if (a !== null && b !== null) out.push([a, b]);
      }
      return out;
    }
    const d = this.hls?.levels?.[0]?.details;
    if (this.rangesCache && this.rangesCache.key === d && this.rangesCache.off === this.offsetMs) {
      return this.rangesCache.ranges;
    }
    const out: WallRange[] = [];
    for (const f of this.fragments()) {
      if (f.programDateTime === null) continue;
      const a = f.programDateTime + this.offsetMs;
      const b = a + f.duration * 1000;
      const last = out[out.length - 1];
      if (last && a - last[1] < 1000) last[1] = Math.max(last[1], b);
      else out.push([a, b]);
    }
    this.rangesCache = { key: d, off: this.offsetMs, ranges: out };
    return out;
  }

  /** What is already downloaded, as wall-clock spans. */
  buffered(): WallRange[] {
    const b = this.video.buffered;
    const out: WallRange[] = [];
    for (let i = 0; i < b.length; i++) {
      const a = this.wallAt(b.start(i));
      const e = this.wallAt(b.end(i));
      if (a !== null && e !== null) out.push([a, e]);
    }
    return out;
  }

  wallNow(): number | null {
    const v = this.video;
    if (v.readyState < 1) return null;
    if (!this.positioned) {
      if (this.openAt !== null && Math.abs(v.currentTime - this.openAt) > 3) return null;
      this.positioned = true;
    }
    return this.wallAt(v.currentTime);
  }

  /** Where an unfinished seek is heading, or null. */
  seekingTo(): number | null {
    return this.video.seeking ? (this.pending ?? this.inflight) : null;
  }

  /** Where this player is or is heading (video time), also before it has any picture: the opening position
   *  until it is there, then the newest seek's target, then the playhead. */
  target(): number | null {
    return this.positioned ? (this.pending ?? this.inflight ?? this.video.currentTime) : this.openAt;
  }

  /** Whether video times `a` and `b` fall in the same segment of the playlist. */
  sameSegment(a: number, b: number): boolean {
    const fs = this.fragments();
    const i = lastWhere(fs, (f) => f.start <= a + 1e-4);
    return i >= 0 && i === lastWhere(fs, (f) => f.start <= b + 1e-4);
  }

  isBuffered(t: number): boolean {
    const b = this.video.buffered;
    for (let i = 0; i < b.length; i++) if (t >= b.start(i) - 0.02 && t <= b.end(i) + 0.02) return true;
    return false;
  }

  /** Seconds this camera's segments took to download lately, or null before the first one. */
  loadSec(): number | null {
    return this.loadEwma;
  }

  // -------------------------------------------------------------- control

  /** Seeks without piling seeks up: while a seek into downloaded video is
   *  decoding, only the newest target waits. A seek into video that is not
   *  downloaded yet drops whatever is downloading and starts at the target
   *  (hls.js by itself only drops a download when seeking forward past it,
   *  so rolling back used to wait for the old position's segment first). */
  seek(t: number, abort = true) {
    const v = this.video;
    if (v.seeking && this.inflight !== null && this.isBuffered(this.inflight)) {
      this.pending = t;
      return;
    }
    this.pending = null;
    this.inflight = t;
    this.positioned = true;
    // (a follower catching up passes abort=false: dropping its own download
    // every time it falls behind would keep it behind for ever)
    if (abort && this.hls && this.started && this.loading && !this.isBuffered(t)) {
      this.hls.stopLoad();
      this.hls.startLoad(t);
    }
    v.currentTime = t;
  }

  private onSeeked = () => {
    this.inflight = null;
    if (this.pending !== null) {
      const p = this.pending;
      this.pending = null;
      this.seek(p, false);
    }
  };

  /** How far ahead to download and how much to keep behind (seconds; AHEAD / BEHIND above). hls.js reads both
   *  on its next look at the buffer, so a raised lookahead starts fetching within ~0.1 s. */
  setBudget(ahead: number, behind: number) {
    this.ahead = ahead;
    this.behind = behind;
    const c = this.hls?.config as HlsConfig | undefined;
    if (!c) return;
    if (c.maxBufferLength !== ahead) c.maxBufferLength = ahead;
    if (c.backBufferLength !== behind) c.backBufferLength = behind;
  }

  /** Stops / resumes downloading (hidden tile, background tab, a follower
   *  waiting for the leading camera). `at` = where to resume. Before the
   *  player has started this only records the wish: the start honours it. */
  setLoading(on: boolean, at?: number) {
    if (on === this.loading) return;
    this.loading = on;
    if (!this.hls || !this.started) {
      this.resumeAt = on && at !== undefined ? at : null;
      return;
    }
    if (on) this.hls.startLoad(at ?? (this.video.currentTime || -1));
    else this.hls.stopLoad();
  }

  /** Whether the console wants this camera downloading (also before hls.js has started). */
  isLoading(): boolean {
    return this.loading;
  }

  /** The server closed this playlist (the camera stopped streaming): hls.js
   *  no longer reloads it, so new recordings need a fresh player. */
  ended(): boolean {
    const d = this.hls?.levels?.[0]?.details;
    return !!d && !d.live;
  }

  private fallbackStart(leadSec: number): number | null {
    if (this.engine === "native") {
      const s = this.video.seekable;
      return s.length ? Math.max(s.start(0), s.end(s.length - 1) - leadSec) : null;
    }
    const fs = this.fragments();
    if (!fs.length) return null;
    const last = fs[fs.length - 1];
    return Math.max(fs[0].start, last.start + last.duration - leadSec);
  }

  private watchFrames() {
    const v = this.video as HTMLVideoElement & {
      requestVideoFrameCallback?: (cb: (now: number, meta: { mediaTime: number }) => void) => number;
    };
    if (!v.requestVideoFrameCallback) return;
    const loop = (_now: number, meta: { mediaTime: number }) => {
      if (this.disposed) return;
      this.frameTime = meta.mediaTime;
      v.requestVideoFrameCallback!(loop);
    };
    v.requestVideoFrameCallback(loop);
  }
}

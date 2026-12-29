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
import type { ErrorData, Fragment, FragLoadedData, HlsConfig, LoadPolicy, RetryConfig } from "hls.js";
import { hlsWorkerConfig, loadHls } from "./hls-loader";
import { openingLoaders } from "./live-opening-client";
import { playlistUrl } from "./replay-urls";
import { cannotShow, watchFormat } from "./video-format";

export type Engine = "hls" | "native";
export type WallRange = [number, number];

/** Seconds of video downloaded ahead of the playhead (hls.js maxBufferLength). The console picks one per camera
 *  from what it is doing (components/replay-console.tsx, applyBudgets): six full-rate cameras share one line, and
 *  every byte fetched ahead competes with the picture someone is waiting for (readers 2026-12-10).
 *  Never 0: hls.js loads nothing at all with a budget of 0 (not even the segment holding the playhead). */
export const AHEAD = {
  /** playing: the camera the clock follows, and every camera while one or two are shown */
  playing: 10,
  /** playing with more than two cameras shown: the others (six cameras need ~20 Mbit/s at 1x) */
  follower: 4,
  /** paused, the camera the clock follows (a maximized camera is that camera): the next segment only once the
   *  playhead is within a second of the end of the one it is in. A VAR user jumps around: with 4 s a paused jump
   *  moved ~15 MB for six cameras to show 5 MB (readers 2026-12-10) */
  paused: 1,
  /** paused, the other cameras: only the segment holding the frame they show. With 1 s each of them fetched its
   *  next segment after nearly every paused jump (2026-12-12 plan: ~1-2 MB a jump nobody looked at); the console
   *  raises it to `paused` once frame steps bring a camera near the end of its segment */
  pausedFollower: 0.05,
  /** a jump or the opening, until every shown camera shows its picture there: only the segment holding the
   *  moment, so nobody's lookahead queues ahead of another camera's first picture. It was 0.5 s, which also
   *  fetched the next segment whenever the moment lay in the last half second of its own (about half the
   *  detector jumps, a quarter of the club ones: ~1.2 MB more per six-camera jump, 2026-12-12 plan) */
  first: 0.05,
} as const;

/** Seconds kept behind the playhead (hls.js backBufferLength): −10 and a replay of the last 30 s stay downloaded
 *  on the camera the clock follows; the others keep less (six cameras x 60 s was ~180 MB of SourceBuffer on an
 *  iPad, which may evict it and then download it again). */
export const BEHIND = { leader: 30, follower: 20 } as const;

/** The keyframe thumbnail of the segment at `segUrl` (as the playlist names it: `seg/<file>/<from>-<to>.m4s`, or
 *  that resolved to a full URL): `/api/replay/<camera>/thumb/<file>/<from>.jpg`, the same <file> and <from> -- the
 *  segment is one GOP and <from> the frame number of its keyframe in that recording file. ~400 px wide, cached for
 *  good; 404 when the server has none (then nothing is shown). Null for a URL of any other shape. */
export function thumbUrlFor(camera: string, segUrl: string): string | null {
  const m = /(?:^|\/)seg\/([^/?#]+)\/(\d+)-(\d+)\.m4s(?:[?#]|$)/.exec(segUrl);
  return m ? `/api/replay/${encodeURIComponent(camera)}/thumb/${m[1]}/${m[2]}.jpg` : null;
}

/** The server's new index epoch from the body of a 410 on the playlist (`{"epoch": "..."}`,
 *  app/api/replay/[camera]/index.m3u8/route.ts), or undefined. `details` is hls.js's `networkDetails` of the error:
 *  the XMLHttpRequest its playlist loader used (reading `responseText` of an XHR that is not a text request
 *  throws, hence the try). */
export function epochFrom410(details: unknown): string | undefined {
  try {
    const text = (details as { responseText?: unknown } | null | undefined)?.responseText;
    if (typeof text !== "string") return undefined;
    const epoch = (JSON.parse(text) as { epoch?: unknown } | null)?.epoch;
    return typeof epoch === "string" && epoch ? epoch : undefined;
  } catch {
    return undefined;
  }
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
  /** Unrecoverable: the console starts a fresh player at the same moment. `epoch`: the server restarted and its
   *  410 named the new index epoch, so the fresh player can start at once (no back-off, no state poll first). */
  onFatal: (why: string, epoch?: string) => void;
  /** A segment arrived, [start, end) in video time: the console lets the cameras that wait for this one go. */
  onFragLoaded?: (start: number, end: number) => void;
  /** A frame was presented (requestVideoFrameCallback; `mediaTime` its video time): the console takes a tile's
   *  preview away the moment the real frame is there. Called on every frame: keep it cheap. */
  onFrame?: (mediaTime: number) => void;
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

/** Whether hls.js put this segment into the buffer and has not seen it taken out again (`video.buffered` alone can
 *  say so of one that never came: `partHoles`). */
function appended(f: Fragment): boolean {
  return f.hasStreams && !!(f.elementaryStreams.video ?? f.elementaryStreams.audiovideo);
}

/** A hole of some seconds in the internet line is waited out: eight tries, half a second to four seconds apart, while the
 *  picture stays and plays what is downloaded. hls.js alone gives up at once when nobody answers at all (code 0) and the
 *  device does not know that it is offline. A refusal (4xx) stays final. */
export const PATIENT: RetryConfig = {
  maxNumRetry: 8,
  retryDelayMs: 500,
  maxRetryDelayMs: 4000,
  shouldRetry: (rule, tries, _timeout, answer, retry) => retry || (answer?.code === 0 && tries < rule!.maxNumRetry),
};
const patient = ({ default: d }: LoadPolicy): LoadPolicy => ({ default: { ...d, errorRetry: PATIENT } });

/** When each picture of a segment begins, as a share of its length (0 to 1): the segment says how long each one stands, in
 *  the one table this site's server writes behind its first boxes (lib/recordings.ts, `segment`). Null for anything else. */
export function pictureTimes(segment: Uint8Array): number[] | null {
  const b = new DataView(segment.buffer, segment.byteOffset, segment.byteLength);
  if (b.byteLength < 88 || b.getUint32(72) !== 0x7472756e) return null; // "trun"
  const row = b.getUint32(76) & 0x800 ? 16 : 12; // (a camera that sends its pictures out of order says by how much)
  const n = b.getUint32(80);
  if (!n || 88 + n * row > b.byteLength) return null;
  let sum = 0;
  const at = Array.from({ length: n }, (_, k) => {
    const its = sum + (row === 16 ? b.getInt32(88 + k * row + 12) : 0);
    sum += b.getUint32(88 + k * row);
    return its;
  }).sort((x, y) => x - y);
  return sum > 0 ? at.map((t) => (t - at[0]) / sum) : null;
}
/** Two times so close (s) are one picture's: browsers round them. */
const SAME_SEC = 0.001;
/** So many segments' pictures are remembered: more than a browser keeps downloaded. */
const TIMES_KEPT = 200;

/** Seconds one picture of this segment lasts, on average: its URL counts its pictures (`<from>-<to>`). */
function pictureSec(f: Fragment): number {
  const m = /\/(\d+)-(\d+)\.m4s(?:[?#]|$)/.exec(f.relurl ?? f.url);
  const n = m ? Number(m[2]) - Number(m[1]) : 0;
  return n > 0 ? f.duration / n : 0.04;
}

export class CameraPlayer {
  hls: Hls | null = null;
  /** When the picture on screen begins (requestVideoFrameCallback), for exact frame steps and for what is drawn on it. */
  frameTime: number | null = null;
  /** When each picture of the downloaded segments begins (pictureTimes), by the segment's URL. */
  private times = new Map<string, number[]>();
  /** This browser says of a picture that a jump has brought the moment that was asked for, not the picture's own beginning
   *  (Firefox). Learned from the first one. */
  private vague = false;
  private disposed = false;
  private pending: number | null = null;
  private inflight: number | null = null;
  /** The newest seek's target until the picture that belongs to it was seen on screen, or was asked for a second
   *  time (`look`). */
  private unseen: number | null = null;
  /** When the element was last sent to a moment (performance.now()), and whether a picture was shown since. */
  private sentAt = 0;
  private came = false;
  /** What the console wants: downloading or stopped. Kept before hls.js exists too: a camera hidden when its
   *  player starts never downloads (that wish used to be dropped while hls.js was still loading, and every
   *  restarted hidden camera fetched its playlist, a segment and its lookahead anyway, readers 2026-12-10). */
  private loading = true;
  /** Hidden (`park`): no segments, but the playlist is still reloaded. Excludes `loading`. */
  private parked = false;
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
  private overlap = false;
  private rangesCache: { key: unknown; off: number; ranges: WallRange[] } | null = null;
  private oldest: number | null = null;
  private keptCache: { of: Fragment[]; oldest: number; list: Fragment[] } | null = null;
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
  private unwatch: (() => void) | null = null;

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
      // The byte-based minimum overrides maxBufferLength if the stream
      // declares a bitrate. Use the per-camera time budgets even then.
      maxBufferSize: 0,
      // a replay tool never speeds up to catch the live edge (and hls.js's
      // default liveMaxLatencyDurationCount, Infinity, never jumps there)
      maxLiveSyncPlaybackRate: 1,
      liveDurationInfinity: false,
      startFragPrefetch: false,
      testBandwidth: false,
      capLevelToPlayerSize: false,
      manifestLoadPolicy: patient(H.DefaultConfig.manifestLoadPolicy),
      playlistLoadPolicy: patient(H.DefaultConfig.playlistLoadPolicy),
      fragLoadPolicy: patient(H.DefaultConfig.fragLoadPolicy),
      // the transmuxer in a worker where the site ships hls.js's worker file (lib/hls-loader.ts): the ESM build
      // has none of its own, so `enableWorker: true` alone did nothing and every segment of six cameras was
      // demuxed on the main thread, next to React and the drawings (readers 2026-12-10)
      ...hlsWorkerConfig(),
      // the lists and the first pieces that the page itself has asked for before this script was here
      ...openingLoaders(H),
    };
    const hls = new H(config);
    this.hls = hls;
    this.unwatch = watchFormat(this.camera, this.video, hls, H, () => {
      if (!this.rebuild()) this.cb.onFatal("the browser could not decode the pictures");
    });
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
        else if (this.parked) this.playlistOnly(hls, at);
      }
      this.cb.onUpdate();
    };
    hls.on(H.Events.LEVEL_LOADED, onDetails);
    hls.on(H.Events.LEVEL_UPDATED, onDetails);
    hls.on(H.Events.FRAG_LOADED, (_e, data: FragLoadedData) => {
      const f = data.frag;
      // EXT-X-MAP is a decoder header. Its short transfer should neither
      // release waiting cameras nor skew the segment-time estimator.
      if (this.disposed || data.part || f.sn === "initSegment" || String(f.type) !== "main") return;
      // how long its segments take to arrive now (the line is shared with the other cameras)
      const sec = (f.stats.loading.end - f.stats.loading.start) / 1000;
      if (sec > 0) this.loadEwma = this.loadEwma === null ? sec : this.loadEwma * 0.5 + sec * 0.5;
      // When most of the wait is the round trip, making every other camera
      // wait for this one adds a second round trip for no bandwidth benefit.
      // Ignore cache hits, retries and unusually small segments. A slower
      // transfer restores the normal leader-first policy on the next jump.
      const { start, first, end } = f.stats.loading;
      const transit = first - start;
      const body = end - first;
      this.overlap = f.stats.loaded >= 65536 && !f.stats.retry && transit >= 45 &&
        body >= 0 && body <= 25 && body * 6 <= transit;
      this.cb.onFragLoaded?.(f.start, f.start + f.duration);
    });
    // (not with FRAG_LOADED: the downloaded piece has gone to hls.js' worker by then, and comes back here)
    hls.on(H.Events.BUFFER_APPENDING, (_e, { frag, data }) => {
      const times = pictureTimes(data);
      if (times) this.times.set(frag.relurl ?? frag.url, times);
      if (this.times.size > TIMES_KEPT) this.times.delete(this.times.keys().next().value!);
    });
    hls.on(H.Events.FRAG_BUFFERED, (_e, data) => {
      if (this.disposed || data.frag.sn === "initSegment" || String(data.frag.type) !== "main") return;
      this.partHoles(hls, H);
      this.look();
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
    this.unwatch?.();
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
      // the server restarted and renumbered its segments; its answer names the new epoch, so the console starts
      // this camera again at once (it waited 2-30 s of back-off and a state poll for it)
      this.cb.onFatal("restarted", epochFrom410(data.networkDetails));
      return;
    }
    if (!data.fatal) return;
    if (data.type === H.ErrorTypes.MEDIA_ERROR && this.rebuild()) return;
    this.cb.onFatal(data.details);
  }

  /** A decode hiccup: hls.js can rebuild the decoder in place, but not for ever (a damaged segment would loop), and it
   *  is no use where the browser cannot show the camera. False: this player is at its end. */
  private rebuild(): boolean {
    const now = Date.now();
    this.recoveries = this.recoveries.filter((t) => now - t < 10_000);
    if (this.recoveries.length >= 2 || cannotShow(this.camera)) return false;
    this.recoveries.push(now);
    this.hls?.recoverMediaError();
    return true;
  }

  // ------------------------------------------------------------- timeline

  /** What the playlist names. */
  private listed(): Fragment[] {
    const d = this.hls?.levels?.[0]?.details;
    return (d?.fragments as Fragment[] | undefined) ?? [];
  }

  /** ... and of that what the recorder still has (setOldest). */
  private fragments(): Fragment[] {
    const all = this.listed(), end = (f: Fragment) => (f.programDateTime ?? Infinity) + f.duration * 1000 + this.offsetMs;
    if (this.oldest === null || !all.length || end(all[0]) > this.oldest) return all;
    if (this.keptCache?.of !== all || this.keptCache.oldest !== this.oldest) {
      const oldest = this.oldest;
      this.keptCache = { of: all, oldest, list: all.filter((f) => end(f) > oldest) };
    }
    return this.keptCache.list;
  }

  /** The oldest moment the recorder has of this camera (court clock). A camera that sends no more has a finished playlist, which nobody asks for
   *  again: hours later it still named what had been deleted since, and the bar led there (29 December 2026). */
  setOldest(ms: number | null) {
    if (ms === this.oldest) return;
    this.oldest = ms;
    this.rangesCache = null;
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
    const fs = this.listed();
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
    if (this.early()) return null;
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

  /** The playlist's segment holding video time `t`, or null (before the playlist, or past its end). */
  private segmentAt(t: number): Fragment | null {
    const fs = this.fragments();
    const i = lastWhere(fs, (f) => f.start <= t + 1e-4);
    if (i < 0) return null;
    const f = fs[i];
    return t <= f.start + f.duration + 1e-4 ? f : null;
  }

  /** The picture at video time `t`: when it begins and when the next one does. Null where the segment is not in. */
  private pictureAt(t: number): { from: number; to: number } | null {
    const f = this.segmentAt(t);
    const times = f && this.times.get(f.relurl ?? f.url);
    if (!f || !times) return null;
    const k = Math.max(0, lastWhere(times, (x) => f.start + x * f.duration <= t + SAME_SEC));
    return { from: f.start + times[k] * f.duration, to: f.start + (times[k + 1] ?? 1) * f.duration };
  }

  /** Where a frame step goes from video time `t`: to the middle of the next picture (`n` 1) or of the one before (-1), not
   *  to its edge, which every browser rounds its own way. Null where the pictures are not known. */
  besides(t: number, n: 1 | -1): number | null {
    const p = this.pictureAt(t);
    if (!p) return null;
    const q = this.pictureAt(n > 0 ? p.to + SAME_SEC : p.from - 2 * SAME_SEC);
    // (its segment is not in yet: about as long as this one)
    return q ? (q.from + q.to) / 2 : (p.from + p.to) / 2 + n * (p.to - p.from);
  }

  /** Paused out of the play. Firefox then often shows the next picture already and does not say so: the first frame step
   *  changed nothing, and a line was drawn on another picture than the one it was kept for. So the element is sent to the
   *  middle of the picture it stands at. */
  rest() {
    const p = this.vague && !this.video.seeking ? this.pictureAt(this.video.currentTime) : null;
    if (p) this.seek((p.from + p.to) / 2, false);
  }

  /** Seconds from video time `t` to the end of the segment holding it, or null. */
  segmentLeft(t: number): number | null {
    const f = this.segmentAt(t);
    return f ? Math.max(0, f.start + f.duration - t) : null;
  }

  /** The address of the segment holding wall-clock moment `wall` (ms, court clock) that a jump there would load first; null when it is
   *  downloaded already, or this camera recorded nothing then. */
  pieceAt(wall: number): string | null {
    const t = this.engine === "hls" ? this.timeAt(wall, true) : null;
    return t === null || this.isBuffered(t) ? null : (this.segmentAt(t)?.url ?? null);
  }

  /** The keyframe thumbnail of the segment (= one GOP) holding wall-clock moment `wall` (ms, court clock): its URL
   *  (thumbUrlFor) and the keyframe's own moment, which is up to a GOP -- 1 s on a detector camera, 2 s on a club
   *  camera -- before `wall`. A preview to look at while the real frame loads, never a frame to judge. Null when
   *  this camera recorded nothing then, before its playlist is in, and with the browser's own HLS (no segment
   *  list to read). */
  thumbAt(wall: number): { url: string; wall: number } | null {
    if (this.engine !== "hls") return null;
    const t = this.timeAt(wall);
    const f = t === null ? null : this.segmentAt(t);
    const url = f ? thumbUrlFor(this.camera, f.relurl ?? f.url) : null;
    if (!f || !url) return null;
    const at = this.wallAt(f.start);
    return { url, wall: at ?? wall };
  }

  /** Seconds this camera's segments took to download lately, or null before the first one. */
  loadSec(): number | null {
    return this.loadEwma;
  }

  /** A measured fast transfer on this camera. Never true on an untested link. */
  canOverlap(): boolean {
    return this.overlap;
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
      // Another scrub or frame step may land in the GOP already on the wire.
      // Keep that transfer, but still seek the decoder to the newest frame.
      const active = this.hls.inFlightFragments.main;
      const f = active?.frag;
      if (active?.state !== "FRAG_LOADING" || !f || f.sn === "initSegment" || t < f.start || t >= f.start + f.duration) {
        this.loadFrom(this.hls, t);
      }
    }
    this.unseen = t;
    this.send(t);
  }

  /** Drops what is downloading and starts at `t`. While the segment on its way still waits for its header (EXT-X-MAP),
   *  hls.js 1.7.5 learns a moment later that the header's download was ended, and ends whatever it is downloading by
   *  then as well: a jump made while the page was still opening never got its picture (2026-12-24). So the new download
   *  begins after that moment. */
  private loadFrom(hls: Hls, t: number) {
    const header = hls.inFlightFragments.main?.frag?.initSegment;
    hls.stopLoad();
    if (!header || header.data) hls.startLoad(t);
    else {
      setTimeout(() => {
        if (hls === this.hls && this.loading && !hls.loadingEnabled) hls.startLoad(this.target() ?? t);
      });
    }
  }

  private send(t: number) {
    this.inflight = t;
    this.came = false;
    this.sentAt = performance.now();
    this.video.currentTime = t;
  }

  private onSeeked = () => {
    this.inflight = null;
    if (this.pending !== null) {
      const p = this.pending;
      this.pending = null;
      this.seek(p, false);
    } else this.look();
  };

  /** Is the picture on screen the one of the moment asked for? Chrome calls a seek done when the NEXT downloaded
   *  stretch begins within twice the longest picture it was ever given (0.08 s at 25 fps; 2 s once a recorder's clock
   *  stepped by a second, which the club's do every 85 minutes): it shows that later picture, and no other one when
   *  the right segment comes. One frame back at the edge of a segment then did nothing, one second back showed a
   *  picture up to a second late (2026-12-24). So once the segment is in and the picture is another one, the moment
   *  is asked for again: one time, and only at rest -- paused, nothing newer asked for. A moment whose segment does
   *  not come (a hole) is left alone. */
  private look() {
    const t = this.unseen;
    const v = this.video;
    if (t === null || v.seeking || !this.came || this.frameTime === null) return;
    const f = v.paused ? this.segmentAt(t) : null;
    const off = this.frameTime - t;
    const one = f ? pictureSec(f) : 0;
    const own = f && this.pictureAt(t); // (one that stands for long began long before the moment)
    if (!f || (off < one / 4 && off > -1.5 * one) || (own && Math.abs(this.frameTime - own.from) < SAME_SEC)) {
      this.unseen = null;
      return;
    }
    if (!appended(f) || !this.isBuffered(t)) return; // on its way: FRAG_BUFFERED looks again
    this.unseen = null;
    this.send(t);
  }

  /** The element says it is there, but the segment holding the moment is not in yet: what it shows is a later
   *  picture (`look`). To the console it is still on its way: a jump's preview stays, and Play waits. */
  private early(): boolean {
    const v = this.video;
    if (this.unseen === null || v.seeking || !v.paused) return false;
    const f = this.segmentAt(this.unseen);
    return !!f && !appended(f);
  }

  /** By the same rule Chrome joins two downloaded stretches when the hole between them is shorter than that, and
   *  calls the missing segment downloaded: hls.js then never fetches it, and every moment in it shows a picture up to
   *  2 s late. Taking a slice out of the middle of a segment that never came parts them again. */
  private partHoles(hls: Hls, H: typeof Hls) {
    const fs = this.fragments();
    const b = this.video.buffered;
    for (let i = 0; i < b.length; i++) {
      const from = b.start(i) - 0.02;
      const to = b.end(i) + 0.02;
      for (let k = lastWhere(fs, (f) => f.start < from) + 1; k < fs.length && fs[k].start + fs[k].duration <= to; k++) {
        const { start, duration, gap } = fs[k];
        if (gap || appended(fs[k])) continue;
        hls.trigger(H.Events.BUFFER_FLUSHING, { startOffset: start + duration / 3, endOffset: start + (duration * 2) / 3, type: null });
      }
    }
  }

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

  /** Stops / resumes downloading: a follower waiting for the leading camera's segment (its download is dropped at
   *  once), a background tab (its playlist stops too). `at` = where to resume; resuming a parked camera (`park`)
   *  goes the same way. Before the player has started this only records the wish: the start honours it. */
  setLoading(on: boolean, at?: number) {
    if (on === this.loading && !this.parked) return;
    this.loading = on;
    this.parked = false;
    if (!this.hls || !this.started) {
      this.resumeAt = on && at !== undefined ? at : null;
      return;
    }
    // (startLoad also resumes a paused buffering: hls.js's startLoad calls resumeBuffering first)
    if (on) this.hls.startLoad(at ?? (this.video.currentTime || -1));
    else this.hls.stopLoad();
  }

  /** A hidden camera (another camera maximized or chosen): it fetches no more segments, but hls.js keeps reloading
   *  its playlist (pauseBuffering; a ~1.4 KB delta every ~2 s). It used to stop with stopLoad(), which froze the
   *  playlist too: shown again after the moment had moved on, it was rebuilt from nothing -- a black tile, the
   *  whole 4 h playlist, a new MediaSource (console `refreshStale`). Now it needs the one segment it shows. A
   *  segment already on its way still arrives (pauseBuffering lets it finish). setLoading(true) resumes it. */
  park() {
    if (this.parked) return;
    const was = this.loading;
    this.parked = true;
    this.loading = false;
    const hls = this.hls;
    if (!hls || !this.started) {
      this.resumeAt = null; // the start honours it (playlistOnly)
      return;
    }
    if (was && hls.loadingEnabled) hls.pauseBuffering();
    else this.playlistOnly(hls, this.video.currentTime || -1);
  }

  /** Whether this camera is parked (hidden: playlist only). */
  isParked(): boolean {
    return this.parked;
  }

  /** Starts hls.js's playlist reloads without fetching a segment (a parked camera that was stopped, or one that
   *  starts hidden). hls.js has no call for that: startLoad() resumes buffering and looks for a segment to fetch
   *  at once, in the same call, so the lookahead is 0 for that one look -- the only place a budget of 0 is wanted
   *  (with 0 hls.js fetches nothing) -- and buffering is paused before any later look. */
  private playlistOnly(hls: Hls, at: number) {
    const c = hls.config as HlsConfig;
    const keep = c.maxBufferLength;
    c.maxBufferLength = 0;
    try {
      hls.startLoad(at);
    } finally {
      c.maxBufferLength = keep;
    }
    hls.pauseBuffering();
  }

  /** Whether the console wants this camera downloading (also before hls.js has started). A parked camera is not. */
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
      requestVideoFrameCallback?: (cb: (now: number, meta: { mediaTime: number; presentationTime: number }) => void) => number;
    };
    if (!v.requestVideoFrameCallback) return;
    const loop = (_now: number, meta: { mediaTime: number; presentationTime: number }) => {
      if (this.disposed) return;
      const p = this.pictureAt(meta.mediaTime);
      const own = !p || Math.abs(meta.mediaTime - p.from) < SAME_SEC;
      if (!own) this.vague = true;
      this.frameTime = own ? meta.mediaTime : p.from;
      // (the picture of the seek before can still arrive after the element was sent on)
      if (meta.presentationTime >= this.sentAt) this.came = true;
      v.requestVideoFrameCallback!(loop);
      this.look();
      // (after asking for the next frame: a throwing callback must not end the loop)
      this.cb.onFrame?.(this.frameTime);
    };
    v.requestVideoFrameCallback(loop);
  }
}

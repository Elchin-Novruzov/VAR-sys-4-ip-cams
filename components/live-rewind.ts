/** Instant replay in place on the live page (2026-12-12): the arithmetic of it, kept apart from the players so it can
 *  be checked without a browser.
 *
 *  Why in place: "Instant replay" used to be a link to the replay page. The tap threw the live tiles away -- and with
 *  them the very seconds that had been asked for, sitting in their buffers -- then started six cold players on
 *  another URL space: 0.9 s on a LAN, 2.3 s on 20 Mbit/s, 4-10 s on 10 Mbit/s (measured 2026-12-11), landing 8-11 s
 *  before the picture on screen. Now -10 s / -30 s move every tile back inside what it already holds (a seek: no
 *  download), and only what no tile holds goes to the replay page, at the moment asked for (`ago`, resolved there
 *  against the server's clock). */

/** How far back the strip reaches (s): what every live tile keeps behind live (live-grid BACK_BUFFER_S). */
export const REWIND_RANGE_S = 35;
/** What a live tile may load ahead of its picture (s, hls.js maxBufferLength and maxMaxBufferLength): more than the
 *  deepest rewind plus the tile's own delay behind live (~2.5-4 s), so a tile rewound 35 s keeps appending the live
 *  edge. MediaMTX's live playlist lists only 7 segments (~7 s on a detector camera, ~14 s on a club camera): a tile
 *  that stops loading longer than that can never play on from where it stopped. */
export const AHEAD_CAP_S = 40;
/** The deepest a tile plays in place (s). A tile paused in a rewind keeps loading the live edge until it holds
 *  AHEAD_CAP_S ahead of its picture; from about here on, Play could reach a hole the live playlist no longer lists,
 *  so it goes to the replay page instead. */
export const MAX_DEPTH_S = 40;
/** A tap on the strip this close to its end (s) is LIVE. */
export const LIVE_SNAP_S = 1;
/** A rewound tile playing with less than this downloaded ahead of its picture (s), while more than RUN_OUT_DEPTH_S
 *  behind LIVE, has stopped getting the live edge (an iPad's ManagedMediaSource may say "enough" and hls.js then
 *  pauses its loading, or the browser drops video): it is about to stall, or hls.js would skip the hole and show
 *  another moment beside the others. The replay page takes over at the frame on screen instead. A healthy rewound
 *  tile holds its whole depth plus its delay ahead (10 s or more). */
export const RUN_OUT_S = 1.5;
export const RUN_OUT_DEPTH_S = 5;
/** hls.js plays across a hole up to this (s, its maxBufferHole): a stretch broken only by such holes is one. */
export const HOLE_S = 0.1;

/** A downloaded range of a tile's video (s of video time). */
export type Span = { start: number; end: number };

/** What a rewound tile keeps behind its picture `depth` s behind LIVE (s, hls.js backBufferLength): only what the
 *  strip reaches (REWIND_RANGE_S from LIVE), and never less than 2 s. A tile rewound 30 s and playing on would
 *  otherwise keep 35 s behind its picture as well as the 33 s up to the live edge it goes on loading: twice the memory
 *  of a live tile on an iPad. hls.js trims to it whenever the picture enters another segment -- a seek does at once --
 *  so a move sets it for where the tile lands before it moves (live-grid move). */
export function keptBehind(depth: number): number {
  return Math.max(2, REWIND_RANGE_S - Math.max(0, depth));
}

/** The ranges of a `video.buffered`. */
export function spansOf(b: { length: number; start(i: number): number; end(i: number): number }): Span[] {
  const out: Span[] = [];
  for (let i = 0; i < b.length; i++) out.push({ start: b.start(i), end: b.end(i) });
  return out;
}

/** The unbroken downloaded stretch that holds `t` (holes up to `hole` s bridged), or null. A tile plays on through a
 *  stretch without stopping; at its end hls.js would stall, or skip the hole by itself and put the tile out of step. */
export function stretchAt(spans: readonly Span[], t: number, hole = HOLE_S): Span | null {
  const sorted = [...spans].sort((a, b) => a.start - b.start);
  let cur: Span | null = null;
  for (const s of sorted) {
    if (cur && s.start - cur.end <= hole) {
      cur = { start: cur.start, end: Math.max(cur.end, s.end) };
      continue;
    }
    if (cur && cur.start <= t && t <= cur.end) return cur;
    cur = { start: s.start, end: s.end };
  }
  return cur && cur.start <= t && t <= cur.end ? cur : null;
}

/** Whether a rewound tile playing at `now`, `depth` s behind LIVE, is about to run out of what it can play (see
 *  RUN_OUT_S). */
export function runningOut(spans: readonly Span[], now: number, depth: number): boolean {
  if (depth < RUN_OUT_DEPTH_S) return false;
  const s = stretchAt(spans, now);
  return !s || s.end - now < RUN_OUT_S;
}

/** How far behind `now` (s, video time) the stretch the tile plays from reaches. */
export function heldBehind(spans: readonly Span[], now: number): number {
  const s = stretchAt(spans, now);
  return s ? Math.max(0, now - s.start) : 0;
}

/** Where a tile lands moved back by `by` s (negative: forward), or null when that moment is not in the stretch it
 *  plays from, with `landing` s downloaded after it. The stretch starts on a keyframe (hls.js appends whole segments
 *  and trims the back buffer before a keyframe), so a landing inside it decodes from video already there. */
export function rewindTarget(spans: readonly Span[], now: number, by: number, landing: number): number | null {
  const s = stretchAt(spans, now);
  if (!s) return null;
  const t = now - by;
  // 1 ms of slack for the float arithmetic of a range's start
  if (t < s.start - 0.001 || t + landing > s.end) return null;
  return Math.max(t, s.start);
}

/** One tile at the moment of a rewind. */
export type TileState = {
  path: string;
  /** Its video time now (s). */
  now: number;
  spans: Span[];
  /** The browser's own HLS (an older iPhone): it keeps only the live playlist's window, a few seconds. */
  native: boolean;
  /** How far this tile moves back (s), where that is not planRewind's `by`: a tile out of step with the others lands
   *  on their moment instead (landingBy). */
  by?: number;
};

/** Every tile's landing for a move of `by` s (or its own `by`), or null when any of them cannot make it in place: the
 *  replay page takes over then (rewinding some tiles and not others would show two different moments side by side). */
export function planRewind(tiles: readonly TileState[], by: number, landing: number): Record<string, number> | null {
  if (!tiles.length) return null;
  const out: Record<string, number> = {};
  for (const t of tiles) {
    if (t.native) return null;
    const at = rewindTarget(t.spans, t.now, t.by ?? by, landing);
    if (at === null) return null;
    out[t.path] = at;
  }
  return out;
}

/** Where most of the tiles' pictures are, each as its distance behind its own live-sync target (s, its `behind`:
 *  latency less its delay; negative: ahead of it): the middle one, when more than half of them are within
 *  `tolerance` of it; else null (two tiles apart, three against three: no side to take). Live sync leaves the tiles
 *  120-320 ms apart, so they all agree; a tile out of step -- stalled, a jump live sync had not made yet, a hole
 *  hls.js skipped, a rebuilt decoder -- is then the odd one out, and never moves the others. Not the lead tile's
 *  reading: a lead out of step would have taken every other tile with it. */
export function consensus(behind: readonly number[], tolerance: number): number | null {
  if (!behind.length) return null;
  const s = [...behind].sort((a, b) => a - b);
  const mid = s[(s.length - 1) >> 1];
  return s.filter((b) => Math.abs(b - mid) < tolerance).length * 2 > s.length ? mid : null;
}

/** How far a tile `behind` s behind its live-sync target moves for a move of `by` s from `ref` (the consensus): `by`
 *  when it is within `tolerance` of the others, so that the latency reading's noise is not added to a tile in step;
 *  else what lands it on their moment, `ref + by` (a tile stalled 2 s when -10 s is tapped moves back 8 s, not 10).
 *  No reading or no consensus: `by`. */
export function landingBy(behind: number | null, ref: number | null, by: number, tolerance: number): number {
  return behind === null || ref === null || Math.abs(behind - ref) < tolerance ? by : by - (behind - ref);
}

/** A rewound tile `off` s further behind than the others' moment (negative: ahead of it), at `now` (video time) with
 *  `spans` downloaded:
 *  - within `tolerance`: null, nothing to do (the latency reading's noise);
 *  - the video time of their moment, when the stretch it plays from holds it with `landing` s after it (a seek, no
 *    download);
 *  - "drop" when it is ahead and no longer holds their moment: it was thrown forward (a rebuilt decoder starts from
 *    an empty buffer at live) and can never show that moment again. Not a jump back across a hole: it would play into
 *    the hole and be thrown forward again;
 *  - else null: behind and waiting for the data, it plays on and a later look decides. */
export function realign(spans: readonly Span[], now: number, off: number, tolerance: number, landing: number): number | "drop" | null {
  if (!(Math.abs(off) >= tolerance)) return null;
  const to = rewindTarget(spans, now, -off, landing);
  if (to !== null) return to;
  return off < 0 ? "drop" : null;
}

/** How far a tile's picture is behind where LIVE puts it (s): its distance behind live less its own delay. */
export function depthOf(latency: number, delay: number): number {
  return Math.max(0, latency - delay);
}

/** `ago` for the replay page (s, contract with app/(dashboard)/courts/[slug]: open at the server's clock when the
 *  page was rendered minus `ago`, on the court clock), for the frame on a tile `latency` s behind live, plus `back`
 *  s more. On the court clock a frame is the camera's own time plus its Align offset (a picture that arrives 1.4 s
 *  late has -1400 ms), the same as the live grid's sync: its moment is now - latency + offset, so `ago` is
 *  latency - offset. Rounded to the millisecond. */
export function handoffAgo(latency: number, offsetMs: number, back = 0): number {
  return Math.max(0, Math.round((latency - offsetMs / 1000 + back) * 1000) / 1000);
}

/** The replay page at `ago` s before the server's now (paused there, or playing), or at its usual opening moment
 *  when nothing on the live page says where (no tile with a picture). */
export function replayHref(slug: string, ago: number | null, paused: boolean, camera?: string): string {
  const base = `/courts/${slug}`;
  if (ago === null || !Number.isFinite(ago)) return base;
  return `${base}?ago=${ago}${paused ? "&paused=1" : ""}${camera ? "&camera="+encodeURIComponent(camera) : ""}`;
}

/** Where `depth` s behind live sits on the strip: 0 at its left end (REWIND_RANGE_S back), 1 at LIVE. */
export function stripFraction(depth: number, range = REWIND_RANGE_S): number {
  return Math.min(1, Math.max(0, 1 - depth / range));
}

/** The depth (s behind live) under a point of the strip, `f` from 0 (left end) to 1 (LIVE). */
export function depthAtFraction(f: number, range = REWIND_RANGE_S): number {
  return Math.min(range, Math.max(0, (1 - f) * range));
}

/** "-12 s" for a depth, whole seconds (the minus sign, not a hyphen); `unit` is the visitor's word for seconds
 *  (lib/i18n `u.s`: "s", "с", "san"). */
export function fmtDepth(depth: number, unit = "s"): string {
  return `−${Math.round(depth)} ${unit}`;
}

/** holdLiveSync found no getter to hold (said once per page). */
let warned = false;

/** What holdLiveSync needs of an hls.js player. */
type HlsLike = {
  liveSyncPosition: number | null;
  on(event: string, listener: () => void): void;
};

/** While a tile is rewound in place, hls.js must not move it back to live by itself. It does on a playlist update
 *  when the picture lies outside the live playlist's window (MediaMTX lists 7 segments: ~7 s on a detector camera,
 *  so every rewind) and is not "ready to play through" at that instant (readyState < 4: a seek, a pause landing):
 *  stream-controller.ts synchronizeToLiveEdge (hls.js 1.7.1 to 1.7.5), called right after hls.js announces
 *  LEVEL_UPDATED, in the same synchronous step. It reads hls.liveSyncPosition and leaves the picture alone when that
 *  is null. So while `rewound()`, from LEVEL_UPDATED to the end of that step (the next microtask) the position reads
 *  null; everything else reads the real one, before and after (the loader's next tick, 0.1 s on, picks the live
 *  edge's next segment by it). hls.js's other jump back to live, liveMaxLatencyDuration, is unset on the live tiles
 *  (Infinity). Measured 2026-12-12 in Chrome on a sliding 7-segment live stream with hls.js 1.7.5: without the
 *  hold, a tile rewound 30 s was thrown back to live within ~2.5 s of frame steps ("Playback: 7.59 is located too
 *  far from the end of live sliding playlist: 42, reset currentTime to: 39.5"); with it, none in 27 playlist
 *  reloads of steps and pauses. After an hls.js upgrade, check that synchronizeToLiveEdge still reads
 *  hls.liveSyncPosition right after LEVEL_UPDATED, or rewind a detector tile 30 s and watch the console for that
 *  message. */
export function holdLiveSync(hls: HlsLike, levelUpdated: string, rewound: () => boolean): void {
  // the getter of hls.js's class (Hls.prototype in 1.7)
  let real: (() => unknown) | undefined;
  for (let p = Object.getPrototypeOf(hls); p && !real; p = Object.getPrototypeOf(p)) {
    real = Object.getOwnPropertyDescriptor(p, "liveSyncPosition")?.get;
  }
  if (!real) {
    if (!warned) console.warn("live rewind: hls.js has no liveSyncPosition getter; a rewound tile may jump back to live");
    warned = true;
    return;
  }
  const get = real;
  let hold = false;
  Object.defineProperty(hls, "liveSyncPosition", {
    configurable: true,
    get: () => (hold ? null : (get.call(hls) as number | null)),
  });
  hls.on(levelUpdated, () => {
    if (hold || !rewound()) return;
    hold = true;
    queueMicrotask(() => {
      hold = false;
    });
  });
}

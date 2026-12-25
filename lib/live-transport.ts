import type { LevelDetails } from "hls.js";
import type { CameraConfig } from "./types";

/** Six simultaneous blocking reloads can occupy every HTTP/1.1 connection
 *  to the origin, starving the media requests. Only use LL-HLS on a
 *  multiplexed transport. Keep the previous request budget on slow links. */
export function supportsParts(protocol: string, connection?: { saveData?: boolean; effectiveType?: string }) {
  return /^(h2|h3(?:-\d+)?)$/.test(protocol) && !connection?.saveData &&
    !["slow-2g", "2g", "3g"].includes(connection?.effectiveType ?? "");
}

export function preferParts(): boolean {
  if (typeof window === "undefined") return false;
  const navigation = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
  const connection = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
  return supportsParts(navigation?.nextHopProtocol ?? "", connection);
}

export type Cadence = { segment: number; partDelay: number };
export type Plan = { common: number; delay: Record<string, number>; parts: boolean };

/** MediaMTX normally offers 200 ms parts. Leave at least seven such parts of
 *  headroom, respect larger advertised hold-backs and reject non-blocking
 *  playlists. A zero tells the grid to stay with whole segments. */
const PART_DELAY_S = 1.4;
export function partDelay(d: Pick<LevelDetails, "canBlockReload" | "partTarget" | "partHoldBack">): number {
  return d.canBlockReload && d.partTarget > 0
    ? Math.max(PART_DELAY_S, 4 * d.partTarget, d.partHoldBack || 0)
    : 0;
}

/** A single court clock for all tiles. A camera with a negative correction
 *  needs a shorter delay for the same frame. If any camera cannot keep up,
 *  fall back together to the old margin of a whole segment plus one second.
 *  The playlist has seven segments. Leave one at the back of the window. */
export function livePlan(
  cams: CameraConfig[],
  offsets: Record<string, number>,
  cadence: Record<string, Cadence>,
  allowParts = preferParts(),
): Plan {
  const parts = allowParts && cams.every(c => cadence[c.path]?.partDelay !== 0);
  const need = cams.map(c => {
    const stream = cadence[c.path];
    const seg = Math.max(c.group === "detector" ? 1 : 2, stream?.segment ?? 0);
    const min = parts ? (stream?.partDelay ?? PART_DELAY_S) : seg + 1;
    return { path: c.path, off: (offsets[c.path] ?? 0) / 1000, min, max: Math.max(min, seg * 6) };
  });
  const common = Math.max(parts ? PART_DELAY_S : 2.5, ...need.map(n => n.min - n.off));
  const delay: Record<string, number> = {};
  for (const n of need) delay[n.path] = Math.min(n.max, Math.max(n.min, common + n.off));
  return { common, delay, parts };
}

/** Where a tile starts (video time, s) when its place behind live, `at`, lies in a gap of the playlist; null: as usual.
 *  A camera that has just come back lists one or two real segments, and MediaMTX fills its seven up with gaps in front
 *  of them. hls.js 1.7.5 asked for such a gap first, gave it up, and with the header it was fetching for it threw away
 *  the next segment's download as well; then it waited for that one for good, while fresh playlists went on coming
 *  (2026-12-24: 9 of 11 open live pages stayed black after the camera, the media server or the computer was away). */
export function pastGaps(segments: readonly { start: number; duration: number; gap?: boolean }[], at: number | null): number | null {
  const i = at === null ? -1 : segments.findIndex((s) => at < s.start + s.duration);
  if (i < 0 || !segments[i].gap) return null;
  return segments.slice(i).find((s) => !s.gap)?.start ?? null;
}

/** Is a live tile stuck? Its picture stands still although it should play, the camera's playlist goes on listing new
 *  segments, and no video is coming in any more (or enough of it is in and it still does not play). hls.js reports no
 *  error then: such a tile said "No signal" until somebody opened the page again. One on a slow line is not stuck: the
 *  bytes of its segment keep coming. */
export class Stuck {
  private last = { now: 0, at: 0, bytes: 0 };
  /** Since when nothing has moved, and the newest segment the playlist listed then. */
  private since = 0;
  private sn: number | null = null;

  /** Looked at every STUCK_LOOK_MS. `idle`: not meant to play now (hidden, paused, rewound, waiting for a tap, for a
   *  restart). `at`: where its picture stands (s), `ahead`: the video downloaded after it (s), `bytes`: how much has come
   *  of the segment on its way, `sn`: the newest segment of its playlist (null: none yet). `now`: Date.now(). */
  look(idle: boolean, { at, ahead, bytes, sn }: { at: number; ahead: number; bytes: number; sn: number | null }, now: number): boolean {
    const { last } = this;
    // (the computer slept, or the browser slows a page nobody looks at: the time since the last look says nothing)
    const moves = now - last.now > 3 * STUCK_LOOK_MS || at !== last.at || (bytes !== last.bytes && ahead < 1);
    this.last = { now, at, bytes };
    if (idle || moves || sn === null) {
      this.since = now;
      this.sn = sn;
      return false;
    }
    this.sn ??= sn;
    return now - this.since >= STUCK_MS && sn >= this.sn + 2;
  }
}
export const STUCK_LOOK_MS = 1000;
const STUCK_MS = 8000;

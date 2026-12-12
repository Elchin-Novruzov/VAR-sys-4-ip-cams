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

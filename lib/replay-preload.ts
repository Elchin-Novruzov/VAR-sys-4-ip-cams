/**
 * The first download of a replay page, asked for by its HTML (2026-12-13): the first segment (and its init) of the
 * camera the opening follows, so it arrives while the page's scripts load and start, not after.
 *
 * Measured on the court PC's simulation (production build, four cameras, a tablet profile: CPU x4, 50 Mbit/s, 20 ms):
 * the page asked for that playlist 751 ms after the tap and for the segment at 1056 ms, the first picture came at
 * 1282 ms; the scripts were in at 136 ms. On a phone line every one of those round trips costs more.
 *
 * The browser keeps a preloaded file for the request that matches it (same URL, same mode): hls.js's own request then
 * takes it from memory (checked 2026-12-13 with the init headers: one request each, from the preload). A guess that
 * misses costs one wasted download, so the moment, the camera and the segment are computed exactly as the page does:
 * the same functions (lib/replay-opening.ts) on the same state (the one rendered with the page), and the segment by
 * the same rules as hls.js (CameraIndex.openingSegment). Only the leading camera: the others wait for its segment
 * anyway, and on a slow line their downloads would compete with it. Nothing for a browser that plays HLS itself (an
 * iPhone before iOS 17.1, or ?engine=native): its video element fetches the playlist, and would not take these.
 */
import type { CourtConfig } from "./types";
import type { CameraReplayState } from "./replay-state";
import { replayIndex } from "./recordings";
import { expiredMoment, isHere, LIVE_LAG_SEC, OPEN_LEAD_SEC, openingFromQuery, openingLeader, openingMoment, shownIn } from "./replay-opening";

/** An iPhone before iOS 17.1 has no Media Source (not even Managed Media Source): the page plays HLS natively. */
function nativeHls(userAgent: string): boolean {
  const m = /iPhone OS (\d+)_(\d+)/.exec(userAgent);
  if (!m) return false;
  const major = Number(m[1]);
  return major < 17 || (major === 17 && Number(m[2]) < 1);
}

/** The URLs to preload for a replay page of `court` opening now at address `search` ("?ago=3.2&paused=1", or ""),
 *  rendered with `state`: the init the leading camera's first segment needs and that segment. Empty when nothing
 *  can be said for sure. Never throws. */
export async function openingPreloads(
  court: CourtConfig,
  state: { now: number; cameras: Record<string, CameraReplayState> },
  search: string,
  userAgent: string,
): Promise<string[]> {
  try {
    const q = new URLSearchParams(search);
    if (q.get("engine") === "native" || nativeHls(userAgent)) return [];
    const info = state.cameras;
    // the focus the page opens with (replay-console's engine effect): ?camera= when that camera has recordings
    const asked = q.get("camera");
    const focus =
      asked && (info[asked]?.segments ?? 0) > 0 && court.cameras.some((c) => c.path === asked) ? asked : "all";
    // the moment (replay-console's opening effect, then its players' effect)
    const o = openingFromQuery(search, state.now, Date.now(), process.env.NODE_ENV !== "production");
    // a moment no longer kept: the page opens live (replay-console's banner)
    const expired =
      o.tooOld !== undefined ||
      (o.at !== null && expiredMoment(o.at, state.now, court.retentionHours * 3600_000, info));
    const wall =
      (expired ? null : o.at) ??
      (o.ago !== null
        ? null
        : openingMoment(
            court.cameras.filter((c) => shownIn(focus, c) && isHere(c, info)),
            info,
            expired ? LIVE_LAG_SEC : (o.back ?? OPEN_LEAD_SEC),
          ));
    if (wall === null) return [];
    const leader = openingLeader(
      court.cameras.filter((c) => shownIn(focus, c)).map((c) => c.path),
      info,
      wall,
    );
    if (!leader) return [];
    const ci = info[leader];
    const idx = await replayIndex(leader);
    // a playlist of another numbering would answer 410 to the page's player
    if (!ci || idx.epoch !== ci.epoch) return [];
    const seg = idx.openingSegment(wall - (ci.offsetMs ?? 0));
    if (!seg) return [];
    // Not the playlist: it is sent no-store (always current), and Chrome downloaded a preloaded copy and then the
    // player's own a second time (measured 2026-12-13). The init and the segment are immutable: taken from memory.
    const base = `/api/replay/${encodeURIComponent(leader)}/`;
    return [base + seg.init, base + seg.uri];
  } catch {
    return [];
  }
}

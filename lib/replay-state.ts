import { getOffsets } from "./offsets";
import { replayIndex, type CameraIndex } from "./recordings";
import type { CourtConfig } from "./types";

/** One camera of a court's replay state: its index's state() moved onto the
 *  COURT clock, and the offset that moved it. */
export type CameraReplayState = ReturnType<CameraIndex["state"]> & { offsetMs: number };

/** What GET /api/replay/state answers for one court, as plain JSON data (a
 *  server page may put it into the page as it is). Per camera: the index
 *  epoch, the recorded spans (ms since epoch), the newest recorded moment,
 *  whether the camera stopped, its frame rate and offset.
 *
 *  Spans are on the COURT clock: the camera's own recording times plus its
 *  offset (lib/offsets.ts), the same correction the page applies to the
 *  camera's playlist times, so every camera of the court lines up. This is
 *  the one place the state gets it.
 *
 *  Quick on purpose, as no replay player starts before it: every camera's
 *  index is brought up to date at the same time (it was one after another,
 *  after a database read: six catch-ups in a row on the first open after a
 *  quiet spell, 0.9 s measured for 280 new files on 10 Dec), and the offsets
 *  come from memory, so a slow database never holds the page once they were
 *  read. Only the very first read after a start is waited for, a few seconds
 *  at most (lib/offsets.ts getOffsets): every span and player of a camera is
 *  shifted by its offset, and a state without them would show an aligned
 *  camera off by it until the next poll. */
export async function courtState(court: CourtConfig): Promise<{ now: number; cameras: Record<string, CameraReplayState> }> {
  const [offsets, states] = await Promise.all([
    getOffsets(),
    Promise.all(court.cameras.map(async (cam) => (await replayIndex(cam.path)).state())),
  ]);
  const cameras: Record<string, CameraReplayState> = {};
  court.cameras.forEach((cam, i) => {
    const s = states[i];
    const off = offsets[cam.path] ?? 0;
    cameras[cam.path] = {
      ...s,
      ranges: s.ranges.map(([a, b]) => [a + off, b + off] as [number, number]),
      from: s.from === null ? null : s.from + off,
      until: s.until === null ? null : s.until + off,
      offsetMs: off,
    };
  });
  return { now: Date.now(), cameras };
}

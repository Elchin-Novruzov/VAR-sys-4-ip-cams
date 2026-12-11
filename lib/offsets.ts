/** Per-camera clock corrections, so cameras from different systems show the
 *  same moment side by side.
 *
 *  Why one is needed: a recording's wall clock is when the stream reached
 *  MediaMTX. The club's security cameras come camera -> NVR -> relay PC ->
 *  internet, the detector cameras camera -> detector PC (encode) -> internet,
 *  and the two paths differ by a second or more. A camera's offset is added
 *  to its recorded times: a camera whose picture arrives 1.4 s late gets
 *  -1400. Set from the replay page (Align), stored here, shared by everyone.
 *
 *  Server only. */

import { getDb, isDbConfigured } from "./mongodb";

type OffsetDoc = { _id: string; offsetMs: number; updatedAt: Date; updatedBy: string };

/** Largest correction accepted: anything bigger is a mistake, not a delay. */
export const MAX_OFFSET_MS = 30_000;
/** A map younger than this is answered without asking the database. Only
 *  this site writes offsets (setOffset, which puts the new value in the map
 *  at once), so the age only matters for a change made in the database by
 *  hand. It was 2 s, shorter than the replay page's 5 s poll: nearly every
 *  poll waited for a Mongo round trip, and a slow or hung database (5 s
 *  server selection, 45 s socket timeout) held /api/replay/state, and with it
 *  every replay player. */
const FRESH_MS = 30_000;
/** With no map at all yet, how long the live page and its camera poll wait
 *  for a read in flight (they go on without, and the page keeps the offsets
 *  it has); and every wait once the first read after a start has failed. */
const FIRST_WAIT_MS = 300;
/** How long the very first read after a start is waited for by what must
 *  not go without the corrections: the replay state (every camera's spans
 *  and player are shifted by them) and a saved clip (cut once, kept for
 *  good). A first connection to the database takes ~0.3-1.5 s (DNS SRV,
 *  TLS and auth to Atlas); the driver gives up on a server after 5 s
 *  (lib/mongodb.ts). */
export const FIRST_READ_MS = 3000;

type State = {
  /** The offsets as last read; null = never read since the start. */
  map: Record<string, number> | null;
  /** When `map` was read; 0 = read it again on the next call. */
  at: number;
  /** The read in flight, shared by every caller. */
  loading: Promise<void> | null;
  /** Bumped by every save: a read that started before one may miss it and is made again. */
  gen: number;
  /** A read has finished, with an answer or not: from then on the replay state waits FIRST_WAIT_MS at most. */
  tried: boolean;
};
// On globalThis: the dev server gives each route its own copy of this module, and the Align route's save must
// reach the map the state route reads.
const G = globalThis as unknown as { __padelOffsetsV1?: State };
const state = () => (G.__padelOffsetsV1 ??= { map: null, at: 0, loading: null, gen: 0, tried: false });

async function collection() {
  return (await getDb()).collection<OffsetDoc>("camera_offsets");
}

function reload(s: State): Promise<void> {
  return (s.loading ??= (async () => {
    try {
      // A save during the read may be missing from it: read again (three tries at most), so whoever waits for
      // this read gets the saved value. Dropping the read instead left no map at all when it was the first one
      // after a start, and the replay state went on without corrections.
      for (let tries = 0; tries < 3; tries++) {
        const gen = s.gen;
        const docs = await (await collection()).find({}).toArray();
        if (gen !== s.gen) continue;
        const map: Record<string, number> = {};
        for (const d of docs) map[d._id] = d.offsetMs;
        s.map = map;
        s.at = Date.now();
        return;
      }
    } catch {
      // the database being down or slow must not take replay down: the last good map stays
    } finally {
      s.loading = null;
      s.tried = true;
    }
  })());
}

/** Every camera's offset (ms by camera path; a camera without one is 0), or
 *  null while none were ever read: the server just started and the database
 *  has not answered within `waitMs`, or it has not answered since. Null is
 *  "not known", not "none": the live page and its camera poll leave the
 *  offsets out then and the page keeps the ones it has -- `{}` set every
 *  tile of an aligned camera off by its offset until the next poll.
 *  Once read, answers from the map at once and refreshes it in the
 *  background when it is old: a slow or down database never holds the
 *  caller again. */
export async function knownOffsets(waitMs = FIRST_WAIT_MS): Promise<Record<string, number> | null> {
  if (!isDbConfigured()) return {}; // no database, no offsets
  const s = state();
  if (s.map && Date.now() - s.at < FRESH_MS) return s.map;
  const loading = reload(s);
  if (s.map) return s.map;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([loading, new Promise((done) => (timer = setTimeout(done, waitMs)))]);
  } finally {
    clearTimeout(timer);
  }
  return s.map;
}

/** Every camera's offset, for the replay state (lib/replay-state.ts). The
 *  very first read after a start is waited for up to FIRST_READ_MS: with
 *  300 ms the replay page and its polls showed every camera at offset 0
 *  while a first connection to the database took longer -- the Align
 *  panel's saved value 0 too, so a nudge and Save there wrote over the
 *  stored offset. Only then, or once that read failed (FIRST_WAIT_MS at
 *  most per call: a database down since the start never holds a replay
 *  poll for long), does it go on without corrections. */
export async function getOffsets(): Promise<Record<string, number>> {
  return (await knownOffsets(state().tried ? FIRST_WAIT_MS : FIRST_READ_MS)) ?? {};
}

export async function setOffset(path: string, offsetMs: number, by: string) {
  const ms = Math.round(Math.max(-MAX_OFFSET_MS, Math.min(MAX_OFFSET_MS, offsetMs)));
  await (await collection()).updateOne(
    { _id: path },
    { $set: { offsetMs: ms, updatedAt: new Date(), updatedBy: by } },
    { upsert: true },
  );
  // Everyone gets the saved value at once (the replay page's next 5 s poll shows it); the next call reads the
  // whole map again, and a read already on its way, which may predate this save, reads again. With no map yet
  // (nothing read since the start) none is made of this one camera: every other camera would read 0 until the
  // read lands. The next call reads them all, this one included.
  const s = state();
  s.gen++;
  if (s.map) s.map = { ...s.map, [path]: ms };
  s.at = 0;
  return ms;
}

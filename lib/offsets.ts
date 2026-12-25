/** Per-camera clock corrections, so cameras from different systems show the
 *  same moment side by side.
 *
 *  Why one is needed: a recording's wall clock is when the stream reached
 *  MediaMTX. The club's security cameras come camera -> NVR -> relay PC ->
 *  internet, the detector cameras camera -> detector PC (encode) -> internet,
 *  and the two paths differ by a second or more. A camera's offset is added
 *  to its recorded times: a camera whose picture arrives 1.4 s late gets
 *  -1400. Set from the replay page (Align), stored here, shared by everyone:
 *  in the database, or on a court's own computer (club mode, lib/club-mode.ts)
 *  in one file, OFFSETS_FILE.
 *
 *  Server only. */

import { mkdir, readFile, rename } from "node:fs/promises";
import path from "node:path";
import { writeSafely } from "./atomic";
import { clubMode } from "./club-mode";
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

/** Club mode's file: { "<camera path>": { offsetMs, updatedAt, updatedBy } }. Null outside club mode. */
function offsetsFile(): string | null {
  const f = process.env.OFFSETS_FILE;
  if (!clubMode() || !f) return null;
  return path.isAbsolute(f) ? f : path.join(/* turbopackIgnore: true */ process.cwd(), f);
}

type OffsetsInFile = Record<string, Omit<OffsetDoc, "_id" | "updatedAt"> & { updatedAt: string }>;

/** What the file holds. Missing = no corrections yet; broken (edited by hand, a disk fault) = none either, said once
 *  in the log: a replay a second off is better than no replay. `broken` tells a save. Throws only when the file is
 *  there and cannot be opened: then the corrections last read stay, and a save does not write over it. */
async function readOffsetsFile(file: string): Promise<{ all: OffsetsInFile; broken: boolean }> {
  let text: string;
  try {
    text = await readFile(file, "utf8");
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return { all: {}, broken: false };
    complain(file, (e as Error).message);
    throw e;
  }
  const all: OffsetsInFile = {};
  try {
    const raw = JSON.parse(text.replace(/^\uFEFF/, "")) as unknown; // (Notepad puts a mark in front)
    if (typeof raw !== "object" || raw === null || Array.isArray(raw)) throw new Error("not a list of cameras");
    for (const [camera, v] of Object.entries(raw as Record<string, Partial<OffsetsInFile[string]> | null>)) {
      if (typeof v?.offsetMs !== "number" || !(Math.abs(v.offsetMs) <= MAX_OFFSET_MS)) continue;
      all[camera] = { offsetMs: v.offsetMs, updatedAt: String(v.updatedAt ?? ""), updatedBy: String(v.updatedBy ?? "") };
    }
    complained = "";
    return { all, broken: false };
  } catch (e) {
    complain(file, (e as Error).message);
    return { all: {}, broken: true };
  }
}

let complained = "";
function complain(file: string, why: string) {
  if (complained === why) return;
  complained = why;
  console.error(`offsets: ${file} cannot be read, the cameras go without their corrections: ${why}`);
}

/** Saves, one after the other: each reads the file, changes one camera and writes it whole. */
let writing: Promise<unknown> = Promise.resolve();
function saveToFile(file: string, camera: string, ms: number, by: string): Promise<void> {
  const mine = writing.then(async () => {
    const { all, broken } = await readOffsetsFile(file);
    // what somebody could still read out of a broken file is kept beside it, not written over
    if (broken) await rename(file, `${file}.broken`).catch(() => {});
    all[camera] = { offsetMs: ms, updatedAt: new Date().toISOString(), updatedBy: by };
    await mkdir(path.dirname(file), { recursive: true });
    await writeSafely(file, JSON.stringify(all, null, 1));
  });
  writing = mine.catch(() => {});
  return mine;
}

/** Every camera's offset as it is stored. */
async function readStored(): Promise<Record<string, number>> {
  const map: Record<string, number> = {};
  const file = offsetsFile();
  if (file) {
    for (const [camera, v] of Object.entries((await readOffsetsFile(file)).all)) map[camera] = v.offsetMs;
    return map;
  }
  for (const d of await (await collection()).find({}).toArray()) map[d._id] = d.offsetMs;
  return map;
}

function reload(s: State): Promise<void> {
  return (s.loading ??= (async () => {
    try {
      // A save during the read may be missing from it: read again (three tries at most), so whoever waits for
      // this read gets the saved value. Dropping the read instead left no map at all when it was the first one
      // after a start, and the replay state went on without corrections.
      for (let tries = 0; tries < 3; tries++) {
        const gen = s.gen;
        const map = await readStored();
        if (gen !== s.gen) continue;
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
  if (!isDbConfigured() && !offsetsFile()) return {}; // nowhere to keep them, no offsets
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

export async function setOffset(camera: string, offsetMs: number, by: string) {
  const ms = Math.round(Math.max(-MAX_OFFSET_MS, Math.min(MAX_OFFSET_MS, offsetMs)));
  const file = offsetsFile();
  if (file) {
    await saveToFile(file, camera, ms, by);
  } else if (clubMode()) {
    throw new Error("OFFSETS_FILE is not set");
  } else {
    await (await collection()).updateOne(
      { _id: camera },
      { $set: { offsetMs: ms, updatedAt: new Date(), updatedBy: by } },
      { upsert: true },
    );
  }
  // Everyone gets the saved value at once (the replay page's next 5 s poll shows it); the next call reads the
  // whole map again, and a read already on its way, which may predate this save, reads again. With no map yet
  // (nothing read since the start) none is made of this one camera: every other camera would read 0 until the
  // read lands. The next call reads them all, this one included.
  const s = state();
  s.gen++;
  if (s.map) s.map = { ...s.map, [camera]: ms };
  s.at = 0;
  return ms;
}

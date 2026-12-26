import { open, type FileHandle } from "node:fs/promises";
import path from "node:path";
import type { Stretches } from "./clip-clock";
import { replayIndex, type Chunk } from "./recordings";

/**
 * ONE CAMERA'S FILM OF A SAVED CLIP: what the camera recorded between two moments, as a plain MP4 with its index in
 * front (it downloads, shares and plays anywhere, on a phone while it still loads). The pictures are copied out of the
 * recordings as the replay plays them (lib/recordings.ts), never encoded anew. Why not by the media server's own cutter
 * (/get), as it was until 2026-12-24:
 *  - Sound. /get copies the camera's microphone too, and the club's cameras hear what people say on court. No film of
 *    this system carries that; the index knows the pictures only, so here nothing has to be taken out, or can be
 *    forgotten.
 *  - Holes. /get ends a film at the first hole and gives none that begins in one: of 30 s around a short cut of the
 *    network 0.35 s were saved, or nothing at all, with the moment itself recorded and on the screen. Here what comes
 *    after a hole follows at once, no picture stands still, and the film says from when to when it has pictures.
 * And no other program has to run, or answer in time.
 */

/** A piece of a camera's recording (~16 s), as the index has it. */
export type Piece = Pick<Chunk["file"], "name" | "ntpMs" | "baseTicks" | "s"> & {
  run: { initKey: string };
  info: { timescale: number; init: Buffer; mtxi: { streamId: string } | null };
};
/** One picture: the k-th of its piece, and the moment it was taken (ms of this camera's own clock). */
type Picture = { piece: Piece; k: number; at: number };

export type Film = {
  bytes: number;
  /** From when to when it has pictures, ms of this camera's own clock. */
  has: Stretches;
  /** Up to when there could be any: the end asked for, or the newest one of a camera that is still recording. */
  until: number;
};

/** A picture stays until the next one comes. Longer than this it does not: nothing was recorded there. */
const HOLD_MS = 600;
/** How far around the window pieces are looked at: the one after it says how late the last one in it was written down. */
export const AROUND_MS = 20_000;
/** A camera whose newest picture is this near the end asked for is still recording: the rest is only not there yet. */
const COMING_MS = 3000;

/** Write what `camera` recorded from `from` to `to` (ms of its own clock) to `file`. `at`: the moment the clip is for.
 *  Null, and no file, when it recorded nothing then. */
export async function cutFilm(camera: string, from: number, to: number, at: number, file: string): Promise<Film | null> {
  const index = await replayIndex(camera, 0);
  const near = index.files.filter((f) => f.s.n > 0 && f.ntpMs < to + AROUND_MS && endOf(f) > from - AROUND_MS);
  const opened = new Map<Piece, FileHandle>();
  try {
    // (the oldest ones may be deleted at any moment: one that is open stays readable, one that is gone was not recorded)
    for (const f of near) {
      const h = await open(path.join(index.dir, `${f.name}.mp4`), "r").catch(() => null);
      if (h) opened.set(f, h);
    }
    const plan = planFilm([...opened.keys()], from, to, at);
    if (!plan) return null;
    const bytes = await write(plan, opened, file);
    const newest = near[near.length - 1] === index.files[index.files.length - 1] && !index.ended() ? plan.newest : -Infinity;
    return { bytes, has: plan.has, until: newest > to - COMING_MS ? Math.min(newest, to) : to };
  } finally {
    for (const h of opened.values()) await h.close().catch(() => {});
  }
}

const ms = (f: Piece, ticks: number) => (ticks / f.info.timescale) * 1000;
/** Where a piece ends by the wall clock written in it. */
export const endOf = (f: Piece) => f.ntpMs + ms(f, f.s.dts[f.s.n - 1] + f.s.dur[f.s.n - 1]);

export type Plan = {
  init: Buffer;
  timescale: number;
  /** In the order they are decoded, each with how long it stays (ticks). */
  pictures: (Picture & { ticks: number })[];
  /** The film begins this many ticks into them: at the moment asked for, not at the key picture before it. */
  hidden: number;
  has: Stretches;
  newest: number;
};

/** Which pictures, and how long each stays. */
export function planFilm(pieces: Piece[], from: number, to: number, at: number): Plan | null {
  // A film holds one kind of video (its size, its codec). Were the camera's settings changed in between, the side with
  // the moment stays, else the longer one.
  const kinds = new Map<string, number>();
  for (const f of pieces) {
    const inside = Math.max(0, Math.min(endOf(f), to) - Math.max(f.ntpMs, from));
    kinds.set(f.run.initKey, (kinds.get(f.run.initKey) ?? 0) + inside + (f.ntpMs <= at && at < endOf(f) ? to - from : 0));
  }
  const [kind] = [...kinds].sort((a, b) => b[1] - a[1])[0] ?? [];
  const ours = pieces.filter((f) => f.run.initKey === kind);

  // The wall clock written in a piece is when its first picture arrived: late now and then (the first one after a cut
  // by 0.7 to 4 s, one in the middle by half a second), never early. The pictures' own times run on through all pieces
  // of a stream, so the earliest of them says when it began.
  const stream = (f: Piece) => f.info.mtxi?.streamId ?? f.name;
  const began = new Map<string, number>();
  for (const f of ours) began.set(stream(f), Math.min(began.get(stream(f)) ?? Infinity, f.ntpMs - ms(f, f.baseTicks)));

  const all: Picture[] = [];
  for (const f of ours) {
    const taken = (k: number) => began.get(stream(f))! + ms(f, f.baseTicks + f.s.dts[k]);
    let k = 0;
    while (k < f.s.n && !f.s.sync[k]) k++; // (nothing can be shown before a key picture)
    // (a camera that is there again may send its last seconds once more)
    while (k < f.s.n && all.length && all[all.length - 1].at >= taken(k)) all.pop();
    for (; k < f.s.n; k++) all.push({ piece: f, k, at: taken(k) });
  }

  let usual = HOLD_MS;
  const stays = all.map((p, i) => {
    const next = i + 1 < all.length ? all[i + 1].at - p.at : Infinity;
    if (next > HOLD_MS) return Math.min(usual, ms(p.piece, p.piece.s.dur[p.k]));
    usual = next || usual;
    return next;
  });
  const first = all.findIndex((p, i) => p.at + stays[i] > from);
  if (first < 0 || all[first].at >= to) return null;

  const timescale = ours[0].info.timescale;
  const ticks = (t: number) => Math.round((t * timescale) / 1000);
  const plan: Plan = { init: ours[0].info.init, timescale, pictures: [], hidden: 0, has: [], newest: all[all.length - 1].at + stays[all.length - 1] };
  // the pictures from the key picture on are needed to show the first one
  let i = first;
  while (!all[i].piece.s.sync[all[i].k]) i--;
  for (; i < all.length && all[i].at < to; i++) {
    const p = all[i];
    const end = Math.min(p.at + stays[i], to);
    plan.pictures.push({ ...p, ticks: Math.max(1, ticks(end - p.at)) });
    if (end <= from) plan.hidden += plan.pictures[plan.pictures.length - 1].ticks;
    else if (p.at < from) plan.hidden += ticks(from - p.at);
    const [a, last] = [Math.max(p.at, from), plan.has[plan.has.length - 1]];
    if (end <= a) continue;
    if (last && a - last[1] < 1) last[1] = end;
    else plan.has.push([a, end]);
  }
  return plan;
}

// ---------------------------------------------------------------- the file

const u32 = (n: number[]): Buffer => {
  const b = Buffer.alloc(4 * n.length);
  n.forEach((v, i) => b.writeUInt32BE(v, 4 * i));
  return b;
};
function box(type: string, ...parts: Buffer[]): Buffer {
  const size = 8 + parts.reduce((sum, p) => sum + p.length, 0);
  return Buffer.concat([u32([size]), Buffer.from(type, "latin1"), ...parts], size);
}
/** The box behind these names, whole. (Of the index's own init: its sizes are sound, or the piece would not be there.) */
function boxIn(b: Buffer, names: string[]): Buffer {
  let found = b;
  names.forEach((name, depth) => {
    let p = depth ? 8 : 0;
    while (found.toString("latin1", p + 4, p + 8) !== name) p += Math.max(8, found.readUInt32BE(p));
    found = found.subarray(p, p + found.readUInt32BE(p));
  });
  return found;
}
/** Equal numbers one after the other as [how many, which]. */
function runs(values: number[]): number[] {
  const out: number[] = [];
  for (const v of values) {
    if (out.length && out[out.length - 1] === v) out[out.length - 2]++;
    else out.push(1, v);
  }
  return out;
}
/** Nothing turned, nothing scaled. */
const UPRIGHT = [0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000];
/** The pictures lie in the file in lumps of this size at most (as ffmpeg writes them). */
const LUMP_BYTES = 1 << 20;

/** Everything before the pictures: what they are, how long each stays, where each lies. */
export function headOf({ init, timescale, pictures, hidden }: Plan): Buffer {
  const size = pictures.map((p) => p.piece.s.size[p.k]);
  const later = pictures.map((p) => Math.max(0, p.piece.s.cto?.[p.k] ?? 0)); // (shown later than decoded: B pictures)
  const length = pictures.reduce((sum, p) => sum + p.ticks, 0);
  const shownMs = Math.round(((length - hidden) / timescale) * 1000);
  const lumps: { at: number; bytes: number; n: number }[] = [];
  let bytes = 0;
  for (const s of size) {
    let lump = lumps[lumps.length - 1];
    if (!lump || lump.bytes + s > LUMP_BYTES) lumps.push((lump = { at: bytes, bytes: 0, n: 0 }));
    lump.bytes += s;
    lump.n++;
    bytes += s;
  }
  const inLump = lumps.flatMap((l, i) => (i && l.n === lumps[i - 1].n ? [] : [i + 1, l.n, 1]));
  const keys = pictures.flatMap((p, i) => (p.piece.s.sync[p.k] ? [i + 1] : []));
  const stsd = boxIn(init, ["moov", "trak", "mdia", "minf", "stbl", "stsd"]);
  const wide = boxIn(init, ["moov", "trak", "tkhd"]).subarray(-8);

  const ftyp = box("ftyp", Buffer.from("isom\0\0\0\x01isomiso2mp41mp42", "latin1"));
  const moov = (start: number) =>
    box(
      "moov",
      box("mvhd", u32([0, 0, 0, 1000, shownMs, 0x10000, 0x1000000, 0, 0, ...UPRIGHT, 0, 0, 0, 0, 0, 0, 2])),
      box(
        "trak",
        box("tkhd", u32([3, 0, 0, 1, 0, shownMs, 0, 0, 0, 0, ...UPRIGHT]), wide),
        // it begins at the asked moment, not at the key picture before it
        box("edts", box("elst", u32([0, 1, shownMs, hidden + later[0], 0x10000]))),
        box(
          "mdia",
          box("mdhd", u32([0, 0, 0, timescale, length, 0x55c40000])),
          box("hdlr", Buffer.from("\0\0\0\0\0\0\0\0vide\0\0\0\0\0\0\0\0\0\0\0\0VideoHandler\0", "latin1")),
          box(
            "minf",
            box("vmhd", u32([1, 0, 0])),
            box("dinf", box("dref", u32([0, 1]), box("url ", u32([1])))),
            box(
              "stbl",
              stsd,
              table("stts", runs(pictures.map((p) => p.ticks)), 2),
              ...(later.some((c) => c) ? [table("ctts", runs(later), 2)] : []),
              table("stss", keys, 1),
              table("stsc", inLump, 3),
              box("stsz", u32([0, 0, size.length, ...size])),
              table("stco", lumps.map((l) => start + l.at), 1),
            ),
          ),
        ),
      ),
    );
  const start = ftyp.length + moov(0).length + 8;
  return Buffer.concat([ftyp, moov(start), u32([8 + bytes]), Buffer.from("mdat", "latin1")]);
}
/** A box that is a list: how many entries (of `each` numbers), then the numbers. */
const table = (type: string, numbers: number[], each: number) => box(type, u32([0, numbers.length / each, ...numbers]));

/** Where the pictures of a plan lie, in their order: those of one second lie back to back in their file, one read. */
export function lumpsOf({ pictures }: Plan): { piece: Piece; off: number; bytes: number }[] {
  const lumps: { piece: Piece; off: number; bytes: number }[] = [];
  for (let i = 0, j = 0; i < pictures.length; i = j) {
    const { piece, k } = pictures[i];
    const { off, size } = piece.s;
    let end = off[k];
    for (j = i; j < pictures.length && end - off[k] < LUMP_BYTES && pictures[j].piece === piece && off[pictures[j].k] === end; j++) end += size[pictures[j].k];
    lumps.push({ piece, off: off[k], bytes: end - off[k] });
  }
  return lumps;
}

async function write(plan: Plan, opened: Map<Piece, FileHandle>, file: string): Promise<number> {
  const head = headOf(plan);
  let bytes = head.length;
  const out = await open(file, "w");
  try {
    await out.writeFile(head);
    for (const l of lumpsOf(plan)) {
      const lump = Buffer.allocUnsafe(l.bytes);
      const { bytesRead } = await opened.get(l.piece)!.read(lump, 0, lump.length, l.off);
      if (bytesRead < lump.length) throw new Error(`${l.piece.name}.mp4 is shorter than it was`);
      await out.writeFile(lump);
      bytes += lump.length;
    }
  } finally {
    await out.close();
  }
  return bytes;
}

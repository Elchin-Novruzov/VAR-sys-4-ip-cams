import { open, readFile, rename, unlink, type FileHandle } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { writeAtomic } from "./atomic";
import { AROUND_MS, endOf, headOf, lumpsOf, planFilm, type Piece, type Plan } from "./clip-film";
import type { Span } from "./game-moments";
import { replayIndex } from "./recordings";

/**
 * ONE CAMERA'S PICTURES OF A WHOLE GAME, kept after the recordings are gone (they stay about four hours), and any
 * part of them as an MP4 at the moment somebody asks. Nothing is encoded anew and no part is ever written to the
 * disk: a part is a small head (lib/clip-film.ts headOf) in front of pictures that already lie one after the other in
 * the kept file. So a hundred points and every "from there to there" cost nothing until they are watched, and then
 * a few reads.
 *
 * On the disk: `<camera>.film`, the pictures back to back in the order they are decoded, and `<camera>.json`, what
 * each of them is. Without the microphone, like every film of this system (lib/clip-film.ts).
 *
 * A `Reel` is where such pictures come from: the kept file, or, until it is written, the recordings themselves.
 */
export type Reel = {
  pieces: Piece[];
  fileOf: (p: Piece) => string;
  /** Changes when the bytes of a part would. */
  name: string;
};

/** The camera's recordings as they are now. */
export async function recordedReel(camera: string): Promise<Reel> {
  const index = await replayIndex(camera, 0);
  return { pieces: index.files.filter((f) => f.s.n > 0), fileOf: (p) => path.join(index.dir, `${p.name}.mp4`), name: "r" };
}

/** A kept film is described in pieces of this many pictures or more, each beginning at a key picture: a part then
 *  looks at a few of them, not at the 90,000 pictures of an hour. */
const PIECE_PICTURES = 400;

type Index = { v: 1; timescale: number; init: string; initKey: string; /** ms of the first picture */ from: number; n: number; at: string; stay: string; size: string; sync: string; later: string | null };

const text = (a: Float64Array | Uint32Array | Uint8Array | Int32Array) => Buffer.from(a.buffer, a.byteOffset, a.byteLength).toString("base64");
/** (a copy: a typed array begins at a multiple of its own size, a decoded text need not) */
function numbers(b64: string): ArrayBuffer {
  const b = Buffer.from(b64, "base64");
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
}

const kept = new Map<string, Reel>();
const KEPT_MAX = 8;

/** The reel of a kept film; null when there is none (yet). */
export async function keptReel(file: string): Promise<Reel | null> {
  const have = kept.get(file);
  if (have) return have;
  let x: Index;
  try {
    x = JSON.parse(await readFile(`${file}.json`, "utf8")) as Index;
  } catch {
    return null;
  }
  const at = new Float64Array(numbers(x.at));
  const stay = new Uint32Array(numbers(x.stay));
  const size = new Uint32Array(numbers(x.size));
  const sync = new Uint8Array(numbers(x.sync));
  const later = x.later ? new Int32Array(numbers(x.later)) : null;
  const init = Buffer.from(x.init, "base64");
  const off = new Float64Array(x.n);
  for (let i = 1; i < x.n; i++) off[i] = off[i - 1] + size[i - 1];
  const pieces: Piece[] = [];
  for (let a = 0; a < x.n; ) {
    let b = Math.min(x.n, a + PIECE_PICTURES);
    while (b < x.n && !sync[b]) b++;
    pieces.push({
      name: String(a),
      ntpMs: x.from + at[a],
      baseTicks: 0,
      run: { initKey: x.initKey },
      info: { timescale: x.timescale, init, mtxi: null },
      s: {
        n: b - a,
        off: off.subarray(a, b),
        size: size.subarray(a, b),
        dur: stay.subarray(a, b),
        dts: at.subarray(a, b).map((t) => ((t - at[a]) * x.timescale) / 1000),
        sync: sync.subarray(a, b),
        cto: later?.subarray(a, b) ?? null,
      },
    });
    a = b;
  }
  const reel: Reel = { pieces, fileOf: () => file, name: "k" };
  kept.set(file, reel);
  for (const k of [...kept.keys()].slice(0, Math.max(0, kept.size - KEPT_MAX))) kept.delete(k);
  return reel;
}

export const forgetReel = (file: string) => kept.delete(file);

/** Copying goes on after a pause this many times as long as the last piece of work took: the games being recorded
 *  and the replays being watched come first. */
const REST = 1.5;

/** Keep what `camera` recorded from `from` to `to` in `file`. Null when it recorded nothing then. */
export async function keepFilm(camera: string, from: number, to: number, file: string): Promise<{ bytes: number } | null> {
  const reel = await recordedReel(camera);
  const pieces = around(reel, from, to);
  const plan = planFilm(pieces, from, to, (from + to) / 2);
  if (!plan) return null;
  const { pictures } = plan;
  const part = `${file}.part`;
  const out = await open(part, "w");
  let bytes = 0;
  let source = null as { piece: Piece; h: FileHandle } | null;
  try {
    for (const l of lumpsOf(plan)) {
      const began = performance.now();
      if (source?.piece !== l.piece) {
        await source?.h.close();
        source = null;
        source = { piece: l.piece, h: await open(reel.fileOf(l.piece), "r") };
      }
      const lump = Buffer.allocUnsafe(l.bytes);
      const { bytesRead } = await source.h.read(lump, 0, l.bytes, l.off);
      if (bytesRead < l.bytes) throw new Error(`${l.piece.name}.mp4 is shorter than it was`);
      await out.writeFile(lump);
      bytes += l.bytes;
      await new Promise((r) => setTimeout(r, Math.min(200, (performance.now() - began) * REST)));
    }
    await out.sync();
  } catch (e) {
    await out.close().catch(() => {});
    await unlink(part).catch(() => {});
    throw e;
  } finally {
    await source?.h.close().catch(() => {});
    await out.close().catch(() => {});
  }
  await rename(part, file);
  const later = pictures.map((p) => p.piece.s.cto?.[p.k] ?? 0);
  const x: Index = {
    v: 1,
    timescale: plan.timescale,
    init: plan.init.toString("base64"),
    initKey: pictures[0].piece.run.initKey,
    from: pictures[0].at,
    n: pictures.length,
    at: text(Float64Array.from(pictures, (p) => p.at - pictures[0].at)),
    stay: text(Uint32Array.from(pictures, (p) => p.ticks)),
    size: text(Uint32Array.from(pictures, (p) => p.piece.s.size[p.k])),
    sync: text(Uint8Array.from(pictures, (p) => p.piece.s.sync[p.k])),
    later: later.some((c) => c) ? text(Int32Array.from(later)) : null,
  };
  await writeAtomic(`${file}.json`, JSON.stringify(x)); // (last: a film with its description is whole)
  forgetReel(file);
  return { bytes };
}

const around = (reel: Reel, from: number, to: number) => reel.pieces.filter((f) => f.ntpMs < to + AROUND_MS && endOf(f) > from - AROUND_MS);

/** An MP4 that lies nowhere: its head, and where its pictures are. */
export type Part = { bytes: number; tag: string; read: (start: number, end: number) => Readable; ms: number };

/** The most one of them may hold: the places of its pictures are written with 32 bits. */
const PART_MAX_BYTES = 0xf0000000;

/** The stretches of `reel` as one video; null when nothing was recorded in any of them. One stretch begins exactly
 *  where it was asked for. Several begin at the key picture before, up to two seconds early: a video with several
 *  beginnings hidden in it is played wrong by some phones. */
export function partOf(reel: Reel, spans: readonly Span[]): Part | null {
  const plans = spans.flatMap(([a, b]) => planFilm(around(reel, a, b), a, b, (a + b) / 2) ?? []);
  if (!plans.length) return null;
  let plan: Plan = plans[0];
  if (plans.length > 1) {
    // (one kind of video in one file: the kind of the first one)
    const same = plans.filter((p) => p.init.equals(plans[0].init));
    plan = { ...plans[0], pictures: same.flatMap((p) => p.pictures), hidden: 0, has: same.flatMap((p) => p.has) };
  }
  const head = headOf(plan);
  const lumps = lumpsOf(plan).map((l) => ({ file: reel.fileOf(l.piece), off: l.off, bytes: l.bytes }));
  const bytes = head.length + lumps.reduce((sum, l) => sum + l.bytes, 0);
  if (bytes > PART_MAX_BYTES) return null;
  const first = plan.pictures[0];
  return {
    bytes,
    tag: `${reel.name}-${first.piece.name}-${first.k}-${plan.pictures.length}-${bytes}`,
    ms: (plan.pictures.reduce((sum, p) => sum + p.ticks, -plan.hidden) / plan.timescale) * 1000,
    read: (start, end) => Readable.from(readPart(head, lumps, start, end), { objectMode: false }),
  };
}

/** One key picture of about that moment, as an MP4 of its own (ffmpeg makes the still of it). */
export function pictureOf(reel: Reel, at: number): Part | null {
  const plan = planFilm(around(reel, at - 500, at + 500), at - 500, at + 500, at);
  if (!plan) return null;
  const one = { ...plan, pictures: plan.pictures.slice(0, 1), hidden: 0 };
  const head = headOf(one);
  const lumps = lumpsOf(one).map((l) => ({ file: reel.fileOf(l.piece), off: l.off, bytes: l.bytes }));
  const bytes = head.length + lumps[0].bytes;
  return { bytes, tag: "", ms: 0, read: (start, end) => Readable.from(readPart(head, lumps, start, end), { objectMode: false }) };
}

async function* readPart(head: Buffer, lumps: { file: string; off: number; bytes: number }[], start: number, end: number): AsyncGenerator<Buffer> {
  if (start < head.length) yield head.subarray(start, end + 1);
  let source = null as { file: string; h: FileHandle } | null;
  let at = head.length;
  try {
    for (const l of lumps) {
      const [a, b] = [Math.max(start, at), Math.min(end + 1, at + l.bytes)];
      if (a < b) {
        if (source?.file !== l.file) {
          await source?.h.close();
          source = null;
          source = { file: l.file, h: await open(l.file, "r") };
        }
        const lump = Buffer.allocUnsafe(b - a);
        const { bytesRead } = await source.h.read(lump, 0, b - a, l.off + a - at);
        if (bytesRead < b - a) throw new Error("the film is shorter than it was");
        yield lump;
      }
      at += l.bytes;
      if (at > end) return;
    }
  } finally {
    await source?.h.close().catch(() => {}); // (also when whoever asked goes away in the middle)
  }
}

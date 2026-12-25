// Offline tests of a saved clip: its films (lib/clip-film.ts) and what is said of it (lib/clip-clock.ts). No site, no
// camera, no media server, a second. From var-replay run pnpm exec tsx scripts/checks/clip-film-check.ts
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, test } from "node:test";
import { covers, describeTakes, EVERYTHING, filmTime, momentOf, together, type Stretches, type Take } from "../../lib/clip-clock";

const DIR = fs.mkdtempSync(path.join(os.tmpdir(), "clip-film-"));
after(() => fs.rmSync(DIR, { recursive: true, force: true }));
process.env.RECORDINGS_DIR = path.join(DIR, "recordings");
const cutFilm = async (...a: Parameters<typeof import("../../lib/clip-film").cutFilm>) => (await import("../../lib/clip-film")).cutFilm(...a);

// ---------------------------------------------------------------- recordings, as the media server writes them
const SCALE = 90_000;
const u32 = (...n: number[]) => { const b = Buffer.alloc(4 * n.length); n.forEach((v, i) => b.writeUInt32BE(v >>> 0, i * 4)); return b; };
const u64 = (n: number | bigint) => { const b = Buffer.alloc(8); b.writeBigUInt64BE(BigInt(n)); return b; };
const box = (type: string, ...of: Buffer[]) => { const body = Buffer.concat(of); return Buffer.concat([u32(8 + body.length), Buffer.from(type, "latin1"), body]); };
const VOICE = "WHAT PEOPLE SAY";

type Piece = {
  /** The wall clock written in it: when its first picture arrived. */
  at: number;
  /** Where in its stream it begins (ms), how many pictures it has, and how long each stays. */
  into?: number; pictures?: number; every?: number;
  /** This one stays longer: [which, ms]. */
  long?: [number, number];
  /** One stream from connection to connection; the camera's settings. */
  stream?: string; wide?: number;
  /** B pictures: how much later than decoded each is shown (pictures), again and again. */
  later?: number[];
};
/** A piece of a recording with a microphone beside the camera. A picture is 16 bytes that say which one it is
 *  ("a:0:17": stream, where its piece begins, number); every 25th is a key picture. */
function piece({ at, into = 0, pictures = 100, every = 40, long, stream = "a", wide = 640, later }: Piece): Buffer {
  const track = (id: number, kind: string, entry: Buffer, size: Buffer) =>
    box("trak", box("tkhd", u32(3, 0, 0, id), Buffer.alloc(60), size),
      box("mdia", box("mdhd", u32(0, 0, 0, SCALE, 0, 0)), box("hdlr", u32(0, 0), Buffer.from(kind), Buffer.alloc(13)), box("minf", box("stbl", box("stsd", u32(0, 1), entry)))));
  const out = [
    box("ftyp", Buffer.from("mp42"), u32(1), Buffer.from("mp41mp42isomhlsf")),
    box("moov", box("mvhd", u32(0, 0, 0, 1000, 0), Buffer.alloc(80)),
      track(1, "vide", box("avc1", Buffer.alloc(24), u32((wide << 16) | 360), Buffer.alloc(50)), u32(wide << 16, 360 << 16)), track(2, "soun", box("mp4a", Buffer.alloc(28)), u32(0, 0)),
      box("mvex", box("trex", u32(0, 1, 1, 0, 0, 0)), box("trex", u32(0, 2, 1, 0, 0, 0))),
      box("udta", box("mtxi", u32(0), createHash("md5").update(stream).digest(), u64(0), u64(into * 1_000_000), u64(BigInt(Math.round(at)) * BigInt(1_000_000))))),
  ];
  const ticks = (ms: number) => Math.round((ms * SCALE) / 1000);
  let dts = 0;
  for (let from = 0; from < pictures; from += 25) {
    const ks = Array.from({ length: Math.min(25, pictures - from) }, (_, i) => from + i);
    const stays = ks.map((k) => ticks(long?.[0] === k ? long[1] : every));
    const seen = Buffer.concat(ks.map((k) => Buffer.from(`${stream}:${into}:${k}`.padEnd(16))));
    const moof = (dataAt: number) => box("moof", box("mfhd", u32(0, from + 1)),
      box("traf", box("tfhd", u32(0x020000, 1)), box("tfdt", u32(0x01000000), u64(dts)),
        box("trun", u32(0xf01, ks.length, dataAt), ...ks.map((k, i) => u32(stays[i], 16, k % 25 ? 0x01010000 : 0x02000000, ticks((later?.[k % later.length] ?? 0) * every))))),
      box("traf", box("tfhd", u32(0x020000, 2)), box("tfdt", u32(0x01000000), u64(dts)), box("trun", u32(0x301, 1, dataAt + seen.length), u32(stays.reduce((a, b) => a + b, 0), VOICE.length))));
    out.push(moof(moof(0).length + 8), box("mdat", seen, Buffer.from(VOICE)));
    dts += stays.reduce((a, b) => a + b, 0);
  }
  return Buffer.concat(out);
}
const NOON = new Date(2026, 11, 24, 12, 0, 0).getTime();
const nameAt = (ms: number) => { const d = new Date(ms), p = (n: number, w = 2) => String(n).padStart(w, "0"); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}-${p(d.getMinutes())}-${p(d.getSeconds())}-${p(d.getMilliseconds() * 1000, 6)}`; };
let cameras = 0;
/** A camera of its own with these pieces (`at` in seconds after noon), and the film of `from`..`to` (the same). */
async function film(pieces: Piece[], from: number, to: number, moment = (from + to) / 2) {
  const name = `cam${++cameras}`;
  const dir = path.join(DIR, "recordings", name);
  fs.mkdirSync(dir, { recursive: true });
  for (const p of pieces) fs.writeFileSync(path.join(dir, `${nameAt(NOON + p.at * 1000)}.mp4`), piece({ ...p, at: NOON + p.at * 1000 }));
  const file = path.join(DIR, `${name}.mp4`);
  const made = await cutFilm(name, NOON + from * 1000, NOON + to * 1000, NOON + moment * 1000, file);
  const s = (ms: number) => Math.round(ms - NOON) / 1000;
  return made && { has: made.has.map(([a, b]) => [s(a), s(b)]), until: s(made.until), bytes: made.bytes, ...read(fs.readFileSync(file)), file };
}

/** What a player finds in an MP4. */
function read(b: Buffer) {
  const HOLDERS = new Set(["moov", "trak", "mdia", "minf", "stbl", "edts"]);
  const all: Record<string, Buffer[]> = {};
  const order: string[] = [];
  const walk = (p: number, end: number, top: boolean) => {
    while (p < end) {
      const size = b.readUInt32BE(p), type = b.toString("latin1", p + 4, p + 8);
      assert.ok(size >= 8 && p + size <= end, `a ${type} of ${size} bytes`);
      if (top) order.push(type);
      (all[type] ??= []).push(b.subarray(p + 8, p + size));
      if (HOLDERS.has(type)) walk(p + 8, p + size, false);
      p += size;
    }
  };
  walk(0, b.length, true);
  const numbers = (type: string, skip = 8) => { const x = all[type]?.[0]?.subarray(skip) ?? Buffer.alloc(0); return Array.from({ length: x.length / 4 }, (_, i) => x.readUInt32BE(i * 4)); };
  const unrun = (n: number[]) => { const out: number[] = []; for (let i = 0; i < n.length; i += 2) out.push(...Array<number>(n[i]).fill(n[i + 1])); return out; };
  const sizes = numbers("stsz", 12), lumps = numbers("stco"), inLump = numbers("stsc");
  const pictures: string[] = [];
  lumps.forEach((at, i) => {
    let run = 0;
    while (run + 3 < inLump.length && inLump[run + 3] <= i + 1) run += 3;
    for (let k = 0; k < inLump[run + 1]; k++) { const size = sizes[pictures.length]; pictures.push(b.toString("latin1", at, at + size).trim()); at += size; }
  });
  const [, shownMs, hidden] = numbers("elst", 4);
  return {
    order, tracks: (all.trak ?? []).length, kinds: (all.hdlr ?? []).map((h) => h.toString("latin1", 8, 12)), wide: all.stsd[0].readUInt16BE(8 + 8 + 24),
    pictures, stays: unrun(numbers("stts")).map((t) => (t / SCALE) * 1000), later: unrun(numbers("ctts")).map((t) => (t / SCALE) * 1000), keys: numbers("stss"),
    shown: shownMs / 1000, hidden: (hidden / SCALE) * 1000, voice: b.includes(VOICE),
  };
}
const row = (stream: string, into: number, from: number, to: number) => Array.from({ length: to - from }, (_, i) => `${stream}:${into}:${from + i}`);

// ---------------------------------------------------------------- the films
test("A film has the pictures only: no sound, whatever the camera's microphone recorded", async () => {
  const f = (await film([{ at: 0 }], 1, 3))!;
  assert.deepEqual([f.tracks, f.kinds, f.voice], [1, ["vide"], false]);
});

test("It is a plain MP4 with its index in front, begins at the moment asked for and is as long as asked", async () => {
  const f = (await film([{ at: 0 }, { at: 4, into: 4000 }], 1.5, 6.5))!;
  assert.deepEqual(f.order, ["ftyp", "moov", "mdat"]);
  assert.equal(f.bytes, fs.statSync(f.file).size);
  // picture 25 is the key picture before 1.5 s; the ones up to there are in it, or nothing could be shown, but hidden
  assert.deepEqual(f.pictures, [...row("a", 0, 25, 100), ...row("a", 4000, 0, 63)]);
  assert.deepEqual([f.hidden, f.shown, f.keys], [500, 5, [1, 26, 51, 76, 101, 126]]);
  assert.deepEqual([f.has, f.until], [[[1.5, 6.5]], 6.5]);
  assert.equal(Math.round(f.stays.at(-1)!), 20, "the last picture ends with the clip");
});

test("Pictures shown in another order than they are decoded keep it", async () => {
  const later = [2, 5, 2, 1, 1];
  const f = (await film([{ at: 0, later }], 2, 4))!;
  assert.deepEqual(f.later.slice(0, 5).map(Math.round), later.map((n) => n * 40));
  assert.deepEqual([f.hidden, f.shown], [80, 2], "the first one shown is the key picture, whenever that is");
});

test("Around a hole it holds both sides, one right after the other", async () => {
  // the camera is away from 4 s to 7 s; the window is 10 s around the moment 5 s before its end
  const f = (await film([{ at: 0 }, { at: 7, stream: "b", pictures: 200 }], 2, 12, 9))!;
  assert.deepEqual(f.has, [[2, 4], [7, 12]]);
  assert.deepEqual(f.pictures, [...row("a", 0, 50, 100), ...row("b", 0, 0, 125)]);
  assert.equal(f.shown, 7);
  assert.ok(Math.max(...f.stays) < 41, "no picture stands still over it");
});

test("A window that begins in a hole has what comes after it, one that lies in it has nothing", async () => {
  const pieces: Piece[] = [{ at: 0 }, { at: 7, stream: "b", pictures: 200 }];
  assert.deepEqual((await film(pieces, 5, 12, 9))!.has, [[7, 12]]);
  assert.equal(await film(pieces, 4.5, 6.5), null);
  assert.equal(await film([], 4.5, 6.5), null, "nor has a camera that never recorded");
});

test("A piece that was written down late is not a hole: the pictures' own times count", async () => {
  // the second piece arrived 3 s late over a slow network; so did the first one of the next stream, which its second tells
  const f = (await film([{ at: 0 }, { at: 7, into: 4000 }, { at: 8, into: 8000 }, { at: 23, stream: "b" }, { at: 24, stream: "b", into: 4000 }], 2, 27, 22))!;
  assert.deepEqual(f.has, [[2, 12], [20, 27]]);
  assert.deepEqual(f.pictures.slice(0, 100), [...row("a", 0, 50, 100), ...row("a", 4000, 0, 50)]);
});

test("A picture that stood still while nothing came does not stand still in the film", async () => {
  // (a camera that sets its clock right by a second says that one picture lasted that long)
  const f = (await film([{ at: 0, long: [60, 1030] }], 1, 4))!;
  assert.deepEqual(f.has, [[1, 2.44], [3.43, 4]]);
  assert.ok(Math.max(...f.stays) < 41);
});

test("Settings of the camera changed in between: the film is the side with the moment", async () => {
  const pieces: Piece[] = [{ at: 0, pictures: 150 }, { at: 7, stream: "b", wide: 320 }];
  const [before, after] = [(await film(pieces, 1, 10, 2))!, (await film(pieces, 1, 10, 8))!];
  assert.deepEqual([before.wide, before.has], [640, [[1, 6]]]);
  assert.deepEqual([after.wide, after.has], [320, [[7, 10]]]);
});

test("A camera that is still recording is asked for no more than it has so far", async () => {
  assert.equal((await film([{ at: 0 }], 1, 5))!.until, 4);
  // (one whose last picture is longer ago is not coming)
  assert.equal((await film([{ at: 0 }], 1, 9))!.until, 9);
});

// ---------------------------------------------------------------- what is said of a clip
const take = (has: Stretches, over: Partial<Take> = {}): Take => ({ label: "North end", line: false, has, until: 30_000, ...over });
const told = (takes: Take[], at?: number, to = 30_000) => describeTakes({ from: 0, to, at }, takes);

test("A film's seconds and the clip's moments, there and back over a hole", () => {
  const s: Stretches = [[0, 5], [8, 12]];
  assert.deepEqual([0, 5, 6, 8, 10, 12, 20].map((t) => filmTime(s, t)), [0, 5, 5, 5, 7, 9, 9]);
  assert.deepEqual([0, 4, 4.995, 5, 7, 9].map((t) => momentOf(s, t)), [0, 4, 8, 8, 10, 12]);
  assert.deepEqual([covers(s, 6), covers(s, 9), covers(s, 6, 1)], [false, true, true]);
  // the page says "no recording" of a hole, not of the second by which a recorder puts its clock right
  assert.deepEqual([9.99, 10.5, 11.03].map((t) => covers([[0, 10], [11.03, 30]], t, 0.6)), [true, true, true]);
  assert.equal(covers([[0, 10], [12, 30]], 11, 0.6), false);
  assert.equal(filmTime(EVERYTHING, 7.25), 7.25);
  assert.equal(momentOf(EVERYTHING, 7.25), 7.25);
  assert.deepEqual(together([[[0, 5]], [[4, 9], [12, 13]]]), [[0, 9], [12, 13]]);
});

test("Nothing is said of a clip that has all of it", () => {
  assert.deepEqual(told([take([[0, 30_000]]), take([[0, 30_000]])], 15_000), { start: 0, durationSec: 30, has: [undefined, undefined], missing: undefined });
  // a camera sets its clock right by a second, in a clip of ten too; the newest second of the other one is not there yet
  assert.equal(told([take([[0, 9000], [10_000, 30_000]]), take([[0, 29_000]], { until: 29_000 })], 15_000)?.missing, undefined);
  assert.equal(told([take([[0, 4000], [5030, 10_000]], { until: 10_000 })], 8000, 10_000)?.missing, undefined);
  assert.deepEqual(told([take([[0, 4000], [5200, 10_000]], { until: 10_000 })], 8000, 10_000)?.missing, { of: 10, short: true });
  assert.equal(told([take([[0, 12_000]], { until: 12_000 })], 11_000)?.missing, undefined, "saved at the live edge");
});

test("A hole of all cameras: the clip is as long as it plays, and says so once", () => {
  const hole: Stretches = [[0, 10_000], [22_000, 30_000]];
  assert.deepEqual(told([take(hole), take(hole)], 25_000), { start: 0, durationSec: 18, has: [undefined, undefined], missing: { of: 30, short: true } });
  assert.deepEqual(told([take(hole)], 15_000)?.missing, { of: 30, short: true, moment: true });
  assert.equal(told([take([[22_000, 30_000]])], 25_000)?.start, 22_000, "and begins with its first picture");
  assert.equal(told([take([])], 15_000), null);
});

test("A hole of one camera: which moments its film has, and how much it lacks", () => {
  const d = told([take([[0, 30_000]]), take([[0, 10_000], [22_000, 30_000]], { label: "South end" }), take([], { label: "Camera 3" })], 15_000)!;
  assert.deepEqual(d.has, [undefined, [[0, 10], [22, 30]], undefined]);
  assert.deepEqual([d.durationSec, d.missing], [30, { of: 30, cameras: [{ label: "South end", sec: 18 }, { label: "Camera 3", sec: 0 }] }]);
  // what nobody recorded is not in the clip: its seconds are those of the films together
  const both = told([take([[0, 10_000], [14_000, 30_000]]), take([[0, 8000], [20_000, 30_000]])], 25_000)!;
  assert.deepEqual([both.durationSec, both.has], [26, [undefined, [[0, 8], [16, 26]]]]);
});

test("A line camera records during games only: before and after one it lacks nothing", () => {
  const line = { line: true, label: "Detector · Camera A" };
  assert.equal(told([take([[0, 30_000]]), take([[20_000, 30_000]], line), take([], line)], 15_000)?.missing, undefined);
  assert.deepEqual(told([take([[0, 30_000]]), take([[2000, 10_000], [20_000, 30_000]], line)], 15_000)?.missing?.cameras, [{ label: line.label, sec: 18 }]);
});

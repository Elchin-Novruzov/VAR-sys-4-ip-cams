// Offline tests of the videos of a game (lib/game-film.ts, lib/games.ts, lib/game-moments.ts): a game is kept, and every point and any
// part of it comes out of the kept film as it would out of the recordings. No site, no camera; ffmpeg makes the recordings
// and looks at the videos. Some seconds. From var-replay run  pnpm exec tsx scripts/checks/game-film-check.ts
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";

const DIR = fs.mkdtempSync(path.join(os.tmpdir(), "game-film-"));
after(() => fs.rmSync(DIR, { recursive: true, force: true }));
Object.assign(process.env, {
  RECORDINGS_DIR: path.join(DIR, "recordings"), CLIPS_DIR: path.join(DIR, "clips"), COURTS_FILE: path.join(DIR, "courts.json"),
  COURT_TICKET_SECRET: "x".repeat(40), MONGODB_URI: "", GAME_LEAVE_GB: "0.001", MEDIAMTX_API: "http://127.0.0.1:9",
});
const FF = process.env.THUMBS_FFMPEG?.trim() || "ffmpeg";
const run = (args: string[], input?: Buffer) => spawnSync(FF, ["-hide_banner", "-v", "error", ...args], { input, maxBuffer: 1 << 28 });

/** 3 minutes of a camera, 25 pictures a second, a key picture every 2 seconds; in the middle the network was away for 9 s. The left
 *  half of a picture is as bright as its second (mod 100 ...), so that a video says itself from when it is. */
const PIECE_S = 15;
const PIECES = 12;
const HOLE_AFTER = 5;
const HOLE_S = 9;
const T0 = Math.floor(Date.now() / 1000) * 1000 - 3600_000;
const beginOf = (k: number) => T0 + k * PIECE_S * 1000 + (k > HOLE_AFTER ? HOLE_S * 1000 : 0);
const END = beginOf(PIECES - 1) + PIECE_S * 1000;
const two = (n: number, w = 2) => String(n).padStart(w, "0");
const nameOf = (ms: number) => { const d = new Date(ms); return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}_${two(d.getHours())}-${two(d.getMinutes())}-${two(d.getSeconds())}-${two(d.getMilliseconds(), 3)}000.mp4`; };
/** what brightness a moment has: its second, 0 to 99, twice */
const lightOf = (ms: number) => Math.round(((4 + 2 * (Math.floor((ms - T0) / 1000) % 100)) * 255) / 219);

function record(camera: string) {
  const dir = path.join(process.env.RECORDINGS_DIR!, camera);
  fs.mkdirSync(dir, { recursive: true });
  for (let k = 0; k < PIECES; k++) {
    const s = Math.round((beginOf(k) - T0) / 1000);
    const r = run(["-f", "lavfi", "-i", `color=black:s=320x180:r=25:d=${PIECE_S},geq=lum='20+2*mod(floor(T+0.001)+${s},100)':cb=128:cr=128`, "-c:v", "libx264", "-preset", "ultrafast", "-qp", "18", "-g", "50", "-keyint_min", "50", "-sc_threshold", "0", "-bf", "0",
      "-pix_fmt", "yuv420p", "-movflags", "+frag_keyframe+empty_moov+default_base_moof", "-video_track_timescale", "90000", "-y", path.join(dir, nameOf(beginOf(k)))]);
    assert.equal(r.status, 0, String(r.stderr));
  }
}
/** The brightness of every picture of a video (its left half), as ffmpeg shows it. */
function lights(mp4: Buffer): number[] {
  const file = path.join(DIR, "look.mp4");
  fs.writeFileSync(file, mp4);
  const r = run(["-i", file, "-vf", "crop=32:32:8:8,scale=1:1", "-pix_fmt", "gray", "-f", "rawvideo", "-fps_mode", "passthrough", "-"]);
  assert.equal(r.status, 0, String(r.stderr));
  return [...r.stdout];
}
const near = (a: number, b: number, by = 3) => assert.ok(Math.abs(a - b) <= by, `${a} is not ${b}`);
async function bytesOf(p: { bytes: number; read: (a: number, b: number) => AsyncIterable<unknown> }, a = 0, b = p.bytes - 1) {
  const all: Buffer[] = [];
  for await (const x of p.read(a, b)) all.push(x as Buffer);
  return Buffer.concat(all);
}

const load = async () => ({ film: await import("../../lib/game-film"), games: await import("../../lib/games"), say: await import("../../lib/game-moments") });
const points = [30, 50, 62, 120].map((s, i) => ({ t: T0 + s * 1000, team: i % 2 ? "B" : "A", set: 1, game: i < 2 ? 1 : 2, score: `${15 * (i + 1)}:0`, ended: i === 1 ? "game" : null }));
const told = (more: object = {}) => ({ now: Date.now(), start: T0 + 5000, end: END - 12_000, names: { A: "Aysel", B: "Nigar" }, sets: [[6, 4]], points, ...more });

before(() => {
  fs.writeFileSync(process.env.COURTS_FILE!, JSON.stringify({ courts: [
    { slug: "court7", name: "Kort 7", cameras: [{ path: "court7-north", label: "North end" }, { path: "court7-south", label: "South end" }, { path: "court7-det-a", label: "Detector", group: "detector" }] },
    { slug: "court8", name: "Kort 8", cameras: [{ path: "court8-det-a", label: "Detector", group: "detector" }] }, { slug: "court9", name: "Kort 9", cameras: [{ path: "court9-north", label: "North end" }] }] }));
  for (const c of ["court7-north", "court7-det-a", "court8-det-a"]) record(c);
});

test("points near each other become one stretch", async () => {
  const { say } = await load();
  assert.deepEqual(say.allPoints([{ t: 100_000 }, { t: 50_000 }, { t: 122_000 }, { t: 180_000 }]), [[40_000, 60_000], [90_000, 132_000], [170_000, 190_000]]);
  assert.equal(say.lengthOf(say.allPoints(points)), (72 - 20 + 20) * 1000);
});

test("a part out of the recordings: from there to there, to the picture", async () => {
  const { film } = await load();
  const reel = await film.recordedReel("court7-north");
  const part = film.partOf(reel, [[T0 + 21_400, T0 + 41_400]])!;
  const mp4 = await bytesOf(part);
  assert.equal(mp4.length, part.bytes);
  near(part.ms, 20_000, 1);
  const l = lights(mp4);
  near(l.length, 500, 2);
  near(l[0], lightOf(T0 + 21_400));
  near(l[l.length - 1], lightOf(T0 + 41_300));
  assert.equal(film.partOf(reel, [[T0 - 60_000, T0 - 40_000]]), null);
});

test("any piece of the bytes is that piece", async () => {
  const { film } = await load();
  const part = film.partOf(await film.recordedReel("court7-north"), [[T0 + 21_400, T0 + 31_400]])!;
  const mp4 = await bytesOf(part);
  for (const [a, b] of [[0, 1], [100, 5000], [part.bytes - 700, part.bytes - 1], [3000, part.bytes - 2], [7, 7]]) assert.ok((await bytesOf(part, a, b)).equals(mp4.subarray(a, b + 1)), `${a}-${b}`);
});

test("the whole way: asked for, kept, and the same videos when the recordings are gone", async () => {
  const { film, games } = await load();
  // its clock is 40 s ahead of ours: the points still are where they were
  const ahead = (o: { start: number; end: number; points: { t: number }[] }) => ({ ...o, now: Date.now() + 40_000, start: o.start + 40_000, end: o.end + 40_000, points: o.points.map((p) => ({ ...p, t: p.t + 40_000 })) });
  const r = await games.keepGame("court7", "multi_1", ahead(told() as never));
  assert.ok("game" in r, JSON.stringify(r));
  const { token } = r.game;
  assert.match(token, games.TOKEN_RE);
  assert.deepEqual(r.game.cameras.map((c) => c.path), ["court7-north"]);            // the one behind the glass; the south one has nothing, the line camera is not asked
  near(r.game.points[0].t, points[0].t, 200);
  const g0 = (await games.gameByToken(token))!;
  const ask = { from: points[1].t - 10_000, to: points[1].t + 10_000 };
  const early = await games.partOfGame(g0, "court7-north", ask);                    // before the copy: out of the recordings
  assert.ok("read" in early);
  const was = lights(await bytesOf(early));
  await games.tend();
  const g = (await games.gameByToken(token))!;
  assert.deepEqual(g.cameras.map((c) => c.state), ["kept"]);
  assert.ok(g.cameras[0].bytes > 20_000);
  assert.ok(!fs.readdirSync(path.join(process.env.CLIPS_DIR!, "_games", token)).some((n) => n.endsWith(".part")));

  fs.renameSync(path.join(process.env.RECORDINGS_DIR!, "court7-north"), path.join(DIR, "gone"));
  const late = await games.partOfGame(g, "court7-north", ask);
  assert.ok("read" in late);
  assert.deepEqual(lights(await bytesOf(late)), was);
  near(was[0], lightOf(ask.from));
  near(was.length, 500, 2);
  // over the hole in the recording: what comes after it follows at once
  const hole = beginOf(HOLE_AFTER + 1);
  const over = await games.partOfGame(g, "court7-north", { from: hole - HOLE_S * 1000 - 4000, to: hole + 4000 });
  assert.ok("read" in over);
  near(lights(await bytesOf(over)).length, 200, 2);
  // all points: three stretches, each from the key picture before it
  const all = await games.partOfGame(g, "court7-north", "points");
  assert.ok("read" in all);
  const l = lights(await bytesOf(all));
  assert.ok(l.length >= 72 * 25 - 5 && l.length <= (72 + 4) * 25 + 5, String(l.length));
  near(l[l.length - 1], lightOf(points[3].t + 9_900));
  // the page's words, and a still
  const d = await games.describeGame(g);
  assert.deepEqual([d.court, d.points.length, d.cameras.length, d.sets], ["Kort 7", 4, 1, [[6, 4]]]);
  assert.ok(!JSON.stringify(d).includes("multi_1"));
  const jpg = await games.stillOfGame(g, "court7-north", points[2].t);
  assert.ok(jpg && jpg[0] === 0xff && jpg[1] === 0xd8);
  assert.equal(await games.stillOfGame(g, "court7-north", END + 3600_000), null);
  assert.equal(await games.stillOfGame(g, "../x", points[2].t), null);
  // said again: the same page, the newer score
  const again = await games.keepGame("court7", "multi_1", told({ points: points.slice(0, 2) }));
  assert.ok("game" in again && again.game.token === token && again.game.points.length === 2 && again.game.cameras[0].state === "kept");
  await games.tend();
  // points touched on a screen: each from its rally's beginning (30 s: 25 s before it, 50 s: 10 s before the touch at 30), 5 s after it; the word is kept
  const touched = await games.keepGame("court7", "multi_1", told({ points: points.slice(0, 2).map((p, i) => ({ ...p, tap: i ? 1 : true })) }));
  assert.ok("game" in touched);
  assert.deepEqual(touched.game.points.map((p) => p.tap), [true, undefined]);
  await games.keepGame("court7", "multi_1", told({ points: points.slice(0, 2).map((p) => ({ ...p, tap: true })) }));
  const taps = await games.partOfGame((await games.gameByToken(token))!, "court7-north", "points");
  assert.ok("read" in taps);
  const seen = lights(await bytesOf(taps));
  assert.ok(seen.length >= 50 * 25 - 5 && seen.length <= 52 * 25 + 5, String(seen.length));
  near(seen[seen.length - 1], lightOf(points[1].t + 4_900));
  await games.tend();
  // what may not be asked
  assert.deepEqual(await games.partOfGame({ ...g, end: g.start + 1000 * 60 * 20 }, "court7-north", { from: g.start, to: g.start + 1000 * 60 * 11 }), { status: 400, error: "no such part" });
  for (const [cam, from, to, status] of [["court7-det-a", 0, 0, 404], ["court7-north", g.end + 60_000, g.end + 90_000, 400], ["court7-north", NaN, NaN, 400]] as const) {
    const no = await games.partOfGame(g, cam, { from, to });
    assert.ok("status" in no && no.status === status, `${cam} ${from}`);
  }
  await games.dropGame(g);
  assert.equal(await games.gameByToken(token), null);
  assert.ok(!fs.existsSync(path.join(process.env.CLIPS_DIR!, "_games", token)));
  void film;
});

test("a court with line cameras only; one with nothing recorded; words that are no game", async () => {
  const { games } = await load();
  const r = await games.keepGame("court8", "multi_2", told());
  assert.ok("game" in r && r.game.cameras[0].path === "court8-det-a");
  for (const [court, body, status] of [["court9", told(), 409], ["court5", told(), 404], ["court8", { ...told(), end: 5 }, 400], ["court8", told({ end: T0 + 5500 }), 400], ["court8", told({ points: [{ t: "x" }] }), 400], ["court8", null, 400]] as const) {
    const no = await games.keepGame(court, "multi_3", body);
    assert.ok("status" in no && no.status === status, `${court}: ${JSON.stringify(no)}`);
  }
  await games.tend();
});

test("over its day, or over the room for all of them: gone", async () => {
  const { games } = await load();
  const file = (t: string) => path.join(process.env.CLIPS_DIR!, "_games", t, "game.json");
  const g = (await games.gameOf("court8", "multi_2"))!;
  const other = await games.keepGame("court8", "multi_4", told());
  assert.ok("game" in other);
  await games.tend();
  process.env.GAME_KEEP_GB = String((g.cameras[0].bytes * 1.5) / 1e9);
  await games.tend();
  assert.equal(await games.gameOf("court8", "multi_2"), null);                      // the older one
  const left = (await games.gameOf("court8", "multi_4"))!;
  fs.writeFileSync(file(left.token), JSON.stringify({ ...left, until: Date.now() - 1 }));
  assert.equal(await games.gameByToken(left.token), null);
  await games.tend();
  assert.ok(!fs.existsSync(file(left.token)));
  assert.equal(await games.gameByToken("../../etc"), null);
});

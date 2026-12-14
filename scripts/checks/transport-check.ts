// Offline tests. From var-replay run node --import tsx --test scripts/checks/transport-check.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import type { FragLoadedData } from "hls.js";
import { handoffAgo, replayHref } from "../../components/live-rewind";
import { loadHls } from "../../lib/hls-loader";
import { livePlan, partDelay, supportsParts } from "../../lib/live-transport";
import { CameraIndex } from "../../lib/recordings";
import { CameraPlayer } from "../../lib/replay-player";
import type { CameraConfig } from "../../lib/types";

const cameras: CameraConfig[] = Array.from({ length: 6 }, (_, i) => ({
  path: String(i), label: String(i), group: i < 2 ? "var" : "detector", fps: i < 2 ? 25 : 60,
}));

test("Blocking part requests need multiplexing and an unconstrained link", () => {
  for (const p of ["h2", "h3", "h3-29"]) assert.equal(supportsParts(p), true);
  for (const p of ["http/1.1", "", "http/1.0"]) assert.equal(supportsParts(p), false);
  assert.equal(supportsParts("h2", { saveData: true }), false);
  assert.equal(supportsParts("h3", { effectiveType: "3g" }), false);
});

test("All six angles follow one clock and respect the advertised hold-back", () => {
  const d = { canBlockReload: true, partTarget: 0.2, partHoldBack: 0.6 };
  assert.equal(partDelay(d), 1.4);
  assert.equal(partDelay({ ...d, partHoldBack: 1.9 }), 1.9);
  assert.equal(partDelay({ ...d, partTarget: 0.5 }), 2);
  assert.equal(partDelay({ ...d, canBlockReload: false }), 0);
  assert.equal(partDelay({ ...d, partTarget: 0 }), 0);
  const offsets: Record<string, number> = { 0: -800, 3: 50 };
  const plan = livePlan(cameras, offsets, { 1: { segment: 2, partDelay: 1.8 } }, true);
  assert.equal(plan.common, 2.2);
  for (const c of cameras) {
    const expected = 2200 + (offsets[c.path] ?? 0);
    assert.equal(Math.round(plan.delay[c.path] * 1000), expected);
  }
});

test("One stalled or unsupported stream restores whole segments across the grid", () => {
  const stable = livePlan(cameras, {}, {}, false);
  assert.equal(stable.common, 3);
  assert.equal(livePlan(cameras, {}, {}, true).common, 1.4);
  assert.deepEqual(livePlan(cameras, {}, { 5: { segment: 1, partDelay: 0 } }, true), stable);
  assert.equal(livePlan(cameras, {}, { 0: { segment: 3, partDelay: 0 } }, true).common, 4);
  assert.equal(livePlan(cameras.slice(2), {}, {}, false).common, 2.5);
  assert.equal(livePlan(cameras, { 2: 20000 }, {}, true).delay[2], 6);
});

test("Live to replay preserves the calibrated time, pause state and optional angle", () => {
  const ago = handoffAgo(2.345, -400, 3);
  assert.equal(ago, 5.745);
  assert.equal(replayHref("court", ago, true, "North 1&2"), "/courts/court?ago=5.745&paused=1&camera=North%201%262");
  assert.equal(replayHref("court", ago, false, "south"), "/courts/court?ago=5.745&camera=south");
  assert.equal(replayHref("court", ago, true), "/courts/court?ago=5.745&paused=1");
  assert.equal(replayHref("court", null, true, "south"), "/courts/court");
});

test("Replay overlaps only after a fast media transfer and backs off immediately", async (t) => {
  const H = await loadHls();
  // Use the player's real fragment handler without a browser, network or demuxer.
  t.mock.method(H.prototype, "attachMedia", () => {});
  t.mock.method(H.prototype, "loadSource", () => {});
  const video = { addEventListener() {}, removeEventListener() {}, getAttribute() {} } as unknown as HTMLVideoElement;
  const player = new CameraPlayer("synthetic", "1", video, "hls", { onUpdate() {}, onFatal: assert.fail });
  t.after(() => player.destroy());
  assert.equal(player.canOverlap(), false);
  await player.start(null, 1);
  const event = H.Events.FRAG_LOADED;
  const loaded = player.hls?.listeners(event).at(-1);
  assert.ok(loaded);
  const sample = (transit: number, body: number, retry = 0, bytes = 262144, sn: number | "initSegment" = 1) => {
    const loading = { start: 1, first: 1 + transit, end: 1 + transit + body };
    const frag = { sn, type: "main", start: 0, duration: 1, stats: { loading, loaded: bytes, retry } };
    loaded(event, { frag } as FragLoadedData);
    return player.canOverlap();
  };
  assert.equal(sample(110, 8, 0, 262144, "initSegment"), false);
  assert.equal(sample(110, 8), true);
  assert.equal(sample(110, 250), false);
  assert.equal(sample(110, 8, 1), false);
  assert.equal(sample(110, 8, 0, 1024), false);
  assert.equal(sample(1, 0), false);
  assert.equal(sample(120, 20), true);
  assert.equal(sample(120, 21), false);
});

test("Replay page hints name exactly the newest content-addressed init", () => {
  const index = new CameraIndex("synthetic");
  assert.equal(index.state().initKey, null);
  for (const initKey of ["0123456789abcdef", "fedcba9876543210"]) {
    const wall = 1_700_000_000_000 + index.chunks.length * 1000;
    index.chunks.push({ wall, dur: 1000, run: { timescale: 1000, initKey } } as (typeof index.chunks)[number]);
    assert.equal(index.state().initKey, initKey);
  }
});

test("The preloaded first segment is the one hls.js asks for (playlist dates, timeAt snap, no tolerance)", () => {
  const t0 = 1_700_000_000_000;
  const index = new CameraIndex("synthetic");
  const run = { timescale: 1000, initKey: "0123456789abcdef" };
  const a = { name: "2026-12-13_10-00-00-000000" }, b = { name: "2026-12-13_10-00-08-000000" };
  // file a: three 1 s segments; the third's own clock reads 30 ms early, but the playlist dates it by the first
  // date plus the durations (no PROGRAM-DATE-TIME inside a file), as hls.js does. File b after a 5 s gap.
  const add = (file: { name: string }, from: number, wall: number) =>
    index.chunks.push({ sn: index.chunks.length, file, from, to: from + 1, dur: 1000, wall, run } as unknown as
      (typeof index.chunks)[number]);
  add(a, 0, t0); add(a, 1, t0 + 1000); add(a, 2, t0 + 1970); add(b, 0, t0 + 8000); add(b, 1, t0 + 9000);
  const seg = (ms: number) => index.openingSegment(ms)?.uri;
  assert.equal(seg(t0 + 500), `seg/${a.name}/0-1.m4s`);
  assert.equal(seg(t0 + 1980), `seg/${a.name}/1-2.m4s`, "dated by the playlist, not by the chunk's own clock");
  assert.equal(seg(t0 + 2000), `seg/${a.name}/2-3.m4s`, "a segment's end is the next one's start");
  assert.equal(seg(t0 + 3020), `seg/${b.name}/0-1.m4s`, "up to 50 ms past the end lands on the next segment");
  assert.equal(seg(t0 + 5000), `seg/${b.name}/0-1.m4s`, "in a gap: the next segment");
  assert.equal(seg(t0 - 5000), `seg/${a.name}/0-1.m4s`, "before the oldest: the first");
  assert.equal(seg(t0 + 9500), `seg/${b.name}/1-2.m4s`);
  assert.equal(seg(t0 + 20_000), `seg/${b.name}/1-2.m4s`, "past the newest: the last");
  assert.equal(index.openingSegment(t0)?.init, "init/0123456789abcdef.mp4");
  assert.equal(new CameraIndex("empty").openingSegment(t0), null);
});

test("Stepping around an in-flight GOP reuses it, but leaving the GOP cancels it", () => {
  const video = { currentTime: 0, buffered: { length: 0 }, addEventListener() {} } as unknown as HTMLVideoElement;
  const player = new CameraPlayer("synthetic", "1", video, "hls", { onUpdate() {}, onFatal: assert.fail });
  const calls: (string | number)[] = [];
  const main = { state: "FRAG_LOADING", frag: { start: 10, duration: 1, sn: 10 } };
  Object.assign(player, { started: true, hls: {
    inFlightFragments: { main }, stopLoad: () => calls.push("stop"), startLoad: (t: number) => calls.push(t),
  } });
  for (const t of [10.5, 10, 10.99]) player.seek(t);
  assert.equal(video.currentTime, 10.99);
  assert.deepEqual(calls, []);
  player.seek(11);
  player.seek(9);
  main.state = "IDLE";
  player.seek(10);
  assert.deepEqual(calls, ["stop", 11, "stop", 9, "stop", 10]);
});

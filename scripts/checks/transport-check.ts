// Offline tests. From var-replay run node --import tsx --test scripts/checks/transport-check.ts
import assert from "node:assert/strict";
import { test } from "node:test";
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

test("Replay page hints name exactly the newest content-addressed init", () => {
  const index = new CameraIndex("synthetic");
  assert.equal(index.state().initKey, null);
  for (const initKey of ["0123456789abcdef", "fedcba9876543210"]) {
    const wall = 1_700_000_000_000 + index.chunks.length * 1000;
    index.chunks.push({ wall, dur: 1000, run: { timescale: 1000, initKey } } as (typeof index.chunks)[number]);
    assert.equal(index.state().initKey, initKey);
  }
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

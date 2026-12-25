// Offline tests. From var-replay run node --import tsx --test scripts/checks/transport-check.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import type Hls from "hls.js";
import type { ErrorData, FragLoadedData } from "hls.js";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ClipPlayers } from "../../components/clip-players";
import { handoffAgo, replayHref } from "../../components/live-rewind";
import { saveOnce } from "../../lib/clips";
import { inStretch, openingFromQuery } from "../../lib/replay-opening";
import { byClubClock, fmtDateTime } from "../../lib/time";
import { loadHls } from "../../lib/hls-loader";
import { livePlan, partDelay, pastGaps, Stuck, supportsParts } from "../../lib/live-transport";
import { CameraIndex } from "../../lib/recordings";
import { fmtDay } from "../../lib/i18n/day";
import { DICT } from "../../lib/i18n/dictionary";
import { translateKnown, whyFailed } from "../../lib/i18n/translate";
import { gameHere, gameWatched, keptWith } from "../../lib/kept";
import { momentAddress } from "../../lib/moment-address";
import { atTimeOfDay, holeBetween, leapt, leftBehind, longAgo, neverRecorded, nextClock, noPictureSince, saysBehind, saysLive } from "../../lib/replay-opening";
import { CameraPlayer, pictureTimes } from "../../lib/replay-player";
import { type Answer, NoAnswer, ScoreTaps, TooLate } from "../../lib/score-taps";
import { StandStill } from "../../lib/stand-still";
import { StayAwake } from "../../lib/stay-awake";
import type { CameraConfig } from "../../lib/types";
import { cannotShow, refusesFile, watchFormat } from "../../lib/video-format";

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

test("The clock waits for cameras that come back, instead of going to a recording that ended earlier", () => {
  const now = 1_700_000_000_000, ended = now - 130_000;
  // the site was away for some seconds: the last game's line cameras still have their players, the club's cameras do not
  assert.equal(nextClock([ended, ended - 40], now, true), null);
  // one that reaches the moment on screen, wherever it stands, also while others are still to come
  assert.equal(nextClock([ended, now + 20_000, now + 20_000], now, true), 1);
  assert.equal(nextClock([ended, now - 3999], now, false), 1);
  assert.equal(nextClock([now + 20_000, ended], now, false), 0);
  // its playlist is not in yet; the page has no moment yet
  assert.equal(nextClock([ended, null], now, true), 1);
  assert.equal(nextClock([ended, now], null, true), 0);
  // nothing else comes: the first one, whose last picture is all there is
  assert.equal(nextClock([ended, ended - 40], now, false), 0);
  assert.equal(nextClock([ended, now - 4000], now, false), 0);
  assert.equal(nextClock([], now, false), null);
});

test("A moment is said to be missing only when no camera recorded anything near it", () => {
  const t = 1_700_000_000_000, min = 60_000;
  // the club's camera without the half hour in which the recorder was off, a line camera of an earlier game
  const spans: [number, number][] = [[t - 120 * min, t - 60 * min], [t - 30 * min, t], [t - 100 * min, t - 90 * min]];
  assert.equal(neverRecorded(t - 45 * min, spans), true);
  assert.equal(neverRecorded(t - 121 * min, spans), true, "before the oldest");
  assert.equal(neverRecorded(t + min, spans), true, "the cameras have been dark for a minute");
  for (const at of [t - 90 * min, t - 60 * min, t - 10 * min, t]) assert.equal(neverRecorded(at, spans), false);
  // the newest recording is always a few seconds behind the live picture the moment was read from, and at both ends ten
  // seconds back or on lead no further
  assert.equal(neverRecorded(t + 15_000, spans), false);
  assert.equal(neverRecorded(t + 15_001, spans), true);
  assert.equal(neverRecorded(t - 120 * min - 15_000, spans), false);
  assert.equal(neverRecorded(t - 120 * min - 15_001, spans), true);
  // before a later one lies a hole: more than a few seconds of it are said
  assert.equal(neverRecorded(t - 30 * min - 5_000, spans), false);
  assert.equal(neverRecorded(t - 30 * min - 5_001, spans), true);
  // that is the newest one alone: right after the end of an older one there is a hole, and the page opens minutes away
  assert.equal(neverRecorded(t - 60 * min + 9_000, spans), true);
  assert.equal(neverRecorded(t - 60 * min, spans), false);
  // nothing recorded at all: the page says that by itself
  assert.equal(neverRecorded(t, []), false);
});

test("A moment on screen whose video was deleted is noticed, and only then", () => {
  const t = 1_700_000_000_000, min = 60_000;
  const spans: [number, number][] = [[t - 60 * min, t - 30 * min], [t - 20 * min, t]];
  assert.equal(leftBehind(t - 61 * min, spans), true);
  // standing on the oldest picture there is, and in a hole: nothing went
  for (const at of [t - 60 * min, t - 60 * min - 40, t - 25 * min, t, t + min]) assert.equal(leftBehind(at, spans), false);
  assert.equal(leftBehind(t, []), false, "its playlist is not in yet");
});

test("A hole the picture ran over is said with its length, and a short one is not", () => {
  const t = 1_700_000_000_000;
  // court 3 on 24 December: the camera was away for 2 min 11 s
  const one: [number, number][] = [[t - 600_000, t], [t + 131_670, t + 900_000]];
  assert.equal(holeBetween(t - 60, t + 131_700, one), 131_670);
  assert.equal(holeBetween(t + 131_700, t - 60, one), 131_670, "stepped back over it");
  assert.equal(holeBetween(t - 60_000, t - 59_900, one), 0, "played on");
  assert.equal(holeBetween(t - 60, t + 2_100, [[t - 60_000, t], [t + 2_000, t + 60_000]]), 0, "two seconds are not worth a word");
  assert.equal(holeBetween(t - 60, t + 5_100, [[t - 60_000, t], [t + 5_000, t + 60_000]]), 5_000);
  // another camera on screen had its picture all the time
  assert.equal(holeBetween(t - 60, t + 131_700, [...one, [t - 300_000, t + 300_000]]), 0);
  assert.equal(holeBetween(t - 60, t + 131_700, [...one, [t + 60_000, t + 300_000]]), 60_000, "or for a part of it");
});

test("Another camera on screen goes on where the one the clock follows had a hole", () => {
  const t = 1_700_000_000_000;
  const own: [number, number][] = [[t - 600_000, t], [t + 44_000, t + 900_000]];
  const from = t - 60, to = t + 44_040;
  assert.equal(leapt(from, to, own, own), null, "alone on screen: over it, and the page says how long it was");
  assert.equal(leapt(from, to, own, [...own, [t - 900_000, t + 900_000]]), t + 100, "the other one had it all");
  assert.equal(leapt(from, to, own, [...own, [t + 20_000, t + 900_000]]), t + 100, "or the second half: there (and 20 s are said)");
  assert.equal(leapt(from, to, own, [...own, [t - 900_000, t + 3_000]]), null, "both went at nearly the same time");
  assert.equal(leapt(from, from + 100, own, [...own, [t - 900_000, t + 900_000]]), null, "played on");
  assert.equal(leapt(t - 30_000, t - 20_000, own, [...own, [t - 900_000, t + 900_000]]), null, "a tab that slept for ten seconds");
  assert.equal(leapt(t - 60, t + 3_040, [[t - 600_000, t], [t + 3_000, t + 900_000]], [[t - 900_000, t + 900_000]]), null, "three seconds");
});

test("\"Live\" does not come and go while the picture simply plays on", () => {
  // the newest moment grows by `step` seconds every `step` seconds, the picture by one second a second: what the page says at
  // every tick of a minute, from a press `lead` seconds behind the newest moment, `into` seconds after that one last grew
  const says = (lead: number, step: number, into: number) => {
    const out: boolean[] = [];
    let was: boolean | null = null;
    for (let s = 0; s < 60; s += 0.1) out.push((was = saysLive(was, (Math.floor((into + s) / step) * step + lead - s) * 1000)));
    return { said: out[0], changes: out.filter((x, i) => i > 0 && x !== out[i - 1]).length };
  };
  for (const step of [1, 2, 4]) for (const into of [0, step / 2, step - 0.05]) {
    assert.deepEqual(says(6, step, into), { said: true, changes: 0 }, `Live, pieces of ${step} s, ${into} s into one`);
    assert.deepEqual(says(10, step, into), { said: false, changes: 0 }, `last 10 s, pieces of ${step} s, ${into} s into one`);
  }
  // and it does change when the distance does: played slowly it falls behind, played fast it catches up
  assert.equal(saysLive(true, 13_900), true);
  assert.equal(saysLive(true, 14_000), false);
  assert.equal(saysLive(false, 5_000), false);
  assert.equal(saysLive(false, 4_900), true);
});

test("The number beside the clock stays while the picture simply plays on, and follows when the distance changes", () => {
  // as above: the picture plays at `rate`, the newest moment comes in steps; and it came `late` seconds after the jump
  const says = (lead: number, step: number, into: number, late = 0, rate = 1) => {
    const out: number[] = [];
    let was: number | null = null;
    for (let s = 0; s < 60; s += 0.1) out.push((was = saysBehind(was, (Math.floor((into + s) / step) * step + lead - Math.max(0, s - late) * rate) * 1000)));
    return out;
  };
  for (const lead of [10, 60, 3000]) for (const step of [1, 2, 4]) for (const into of [0, step / 2, step - 0.05]) for (const late of [0, 1, 2]) {
    assert.deepEqual([...new Set(says(lead, step, into, late))], [lead * 1000], `${lead} s behind, pieces of ${step} s, ${into} s into one, the picture after ${late} s`);
  }
  // half as fast it falls behind, half a minute in a minute, and the number goes with it: never back, never far off
  const slow = says(10, 2, 0, 0, 0.5);
  assert.ok(slow.every((x, i) => (i === 0 || x >= slow[i - 1]) && Math.abs(x - (10 + i / 20) * 1000) < 9000), [...new Set(slow)].join(" "));
  assert.equal(saysBehind(null, 12_345), 12_345, "after a move, and paused");
});

test("The score of now is said to be of now over a moment of long ago, not over the point just played", () => {
  const now = 1_700_000_000_000;
  // the longest replay button goes 60 s back from the newest picture, which can be 14 s old
  for (const back of [0, 10, 30, 60, 74]) assert.equal(longAgo(now - back * 1000, now), false, `${back} s`);
  for (const back of [80, 600, 14_000]) assert.equal(longAgo(now - back * 1000, now), true, `${back} s`);
});

test("Go to time: a time of the day is the moment inside the recording, also over midnight", () => {
  const at = (day: number, h: number, m = 0, s = 0) => new Date(2026, 11, day, h, m, s).getTime();
  const span = [at(24, 9, 30, 5), at(24, 13, 30, 5)] as const;
  assert.equal(atTimeOfDay(10, 10, 0, ...span), at(24, 10, 10));
  assert.equal(atTimeOfDay(9, 30, 5, ...span), at(24, 9, 30, 5));
  // not in it: the same day's, whichever end is nearer. The page then goes to the next picture there is, and says so
  assert.equal(atTimeOfDay(8, 0, 0, ...span), at(24, 8));
  assert.equal(atTimeOfDay(15, 0, 0, ...span), at(24, 15));
  assert.equal(atTimeOfDay(23, 59, 59, ...span), at(23, 23, 59, 59), "nine and a half hours before it, or ten and a half after");
  const night = [at(24, 22, 30), at(25, 2, 30)] as const;
  assert.equal(atTimeOfDay(23, 50, 0, ...night), at(24, 23, 50));
  assert.equal(atTimeOfDay(0, 10, 0, ...night), at(25, 0, 10));
  assert.equal(atTimeOfDay(2, 45, 0, ...night), at(25, 2, 45));
  assert.equal(atTimeOfDay(22, 0, 0, ...night), at(24, 22));
  // a recording of the first hours of the year
  const year = [new Date(2026, 11, 31, 23, 0).getTime(), new Date(2027, 0, 1, 1, 0).getTime()] as const;
  assert.equal(atTimeOfDay(0, 30, 0, ...year), new Date(2027, 0, 1, 0, 30).getTime());
});

test("A link to a rally names its end, and a save means that rally while it is what one looks at", () => {
  const now = Date.now(), at = now - 3_600_000;
  const open = (q: string) => openingFromQuery(q, now, now);
  assert.deepEqual(open(`?at=${at}&to=${at + 27_000}&paused=1`), { at, to: at + 27_000, ago: null, back: null, paused: true });
  // no end, one before the beginning, a blink, more than anybody may save, no number: the moment alone, as before
  for (const to of ["", `&to=${at - 5000}`, `&to=${at + 1000}`, `&to=${at + 61_000}`, "&to=x", "&to="]) assert.deepEqual(open(`?at=${at}${to}`), { at, ago: null, back: null, paused: false }, to);
  assert.equal(open(`?back=15&to=${now}`).to, undefined);
  // it plays on while a hand goes to Save; the next rally is another one
  const rally = { from: at, to: at + 27_000 };
  for (const [sec, his] of [[-2, false], [-0.5, true], [0, true], [27, true], [34, true], [36, false], [300, false]] as const) assert.equal(inStretch(rally, at + sec * 1000), his, `${sec} s`);
  assert.equal(inStretch(null, at), false);
});

test("The day a clip goes is said in words, the year only when it is far away", () => {
  const now = new Date(2026, 11, 24, 23, 50).getTime();
  const day = (y: number, m: number, d: number) => (["en", "ru", "az"] as const).map((lang) => fmtDay(new Date(y, m - 1, d, 0, 5).getTime(), lang, now)).join(", ");
  assert.equal(day(2027, 1, 23), "23 January, 23 января, 23 yanvar");
  assert.equal(day(2026, 8, 1), "1 August, 1 августа, 1 avqust");
  assert.equal(day(2026, 3, 31), "31 March 2026, 31 марта 2026, 31 mart 2026");
});

test("A clip's page says when it was by the club's clock, also where our own server draws it (that one's is UTC)", () => {
  const mine = Intl.DateTimeFormat().resolvedOptions().timeZone, start = Date.UTC(2026, 11, 24, 20, 30, 5); // half past midnight in Baku
  const clip = { id: "1", courtSlug: "court1", start: new Date(start).toISOString(), durationSec: 16, label: "Let", shareToken: "t", shareUntil: new Date(start).toISOString(), cameras: [{ path: "court1-north", label: "North end", bytes: 1 }] };
  try {
    for (const zone of ["UTC", "Asia/Baku", "America/New_York"]) {
      process.env.TZ = zone;
      const page = renderToStaticMarkup(createElement(ClipPlayers, { clip: clip as unknown as Parameters<typeof ClipPlayers>[0]["clip"], fileBase: "/f", showShare: true }));
      assert.match(page, /25 December( 2026)?, 00:30:05/, zone);
    }
    process.env.TZ = "Europe/Moscow";
    assert.equal(fmtDateTime(byClubClock(start, true)), "2026-12-24 23:30:05", "a court's own computer has the club's clock");
  } finally {
    process.env.TZ = mine;
  }
});

test("A save asked for again with the same number is the same clip, for ten minutes; one that failed is forgotten", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  let made = 0, fails = 1;
  const cut = async () => { if (made === 2 && fails-- > 0) throw new Error("the disk is full"); return { label: String(++made) } as Awaited<ReturnType<typeof saveOnce>>; };
  const save = async (key: string | null) => (await saveOnce(key, cut)).label;
  assert.deepEqual(await Promise.all([save("a 1"), save("a 1"), save("b 1")]), ["1", "1", "2"], "two at once, and somebody else's of the same number");
  t.mock.timers.tick(599_000);
  assert.equal(await save("a 1"), "1");
  await assert.rejects(save("a 2"), /disk is full/);
  assert.equal(await save("a 2"), "3", "it was no clip: now it is one");
  assert.notEqual(await save(null), await save(null), "without a number every one is its own");
  t.mock.timers.tick(2000);
  assert.equal(await save("a 1"), "6", "after ten minutes nobody asks for the same save again");
});

test("Nobody answers: the page's sentence has no place for the browser's words or a code", () => {
  for (const said of Object.values(DICT["rc.recorderDown"])) assert.ok(said.length > 10 && !/[{}]|HTTP|fetch/.test(said), said);
});

test("A request that failed is told in the site's own words, never in the browser's", () => {
  let notJson: unknown;
  try { JSON.parse("<html>502 Bad Gateway</html>"); } catch (e) { notJson = e; }
  for (const e of [new TypeError("Failed to fetch"), new TypeError("Load failed"), notJson, new DOMException("The operation was aborted.", "AbortError"), new Error("HTTP 503"), new Error("error 502"), new Error(""), null]) {
    assert.equal(whyFailed(e), DICT["err.recorder"].en, String(e));
  }
  assert.equal(translateKnown("ru", whyFailed(new TypeError("Failed to fetch"))), DICT["err.recorder"].ru);
  for (const said of [DICT["err.diskFull"].en, DICT["err.seconds"].en, "offset must be within ±30 s"]) assert.equal(whyFailed(new Error(said)), said);
});

test("Without a picture since the newest one, when no camera on screen records any more", () => {
  const t = 1_700_000_000_000;
  const cam = (until: number | null, ended: boolean, segments = until === null ? 0 : 60) => ({ until, ended, segments });
  assert.equal(noPictureSince([cam(t, false), cam(t - 90_000, true)]), null, "one still records");
  assert.equal(noPictureSince([cam(t - 90_000, true), cam(t, true), undefined]), t);
  // a camera that never recorded is no camera that still records
  assert.equal(noPictureSince([cam(null, false), cam(t, true)]), t);
  assert.equal(noPictureSince([cam(null, false), undefined]), null, "nothing recorded: the page says that by itself");
  assert.equal(noPictureSince([]), null);
});

test("The score sheet: one rally is one point, however weak the Wi-Fi is", async () => {
  const sent: { action: string; tap: string; seen?: number }[] = [];
  let now = 1_700_000_000_000, how: "ok" | "lost" = "ok";
  const make = () => new ScoreTaps(async (b) => { sent.push(b as (typeof sent)[0]); if (how === "lost") throw new NoAnswer(); }, () => now);
  const lost = async (t: ScoreTaps, n: number, action: "point" | "undo" = "point") => {
    how = "lost";
    await assert.rejects(t.tap(action === "point" ? { action, team: "A" } : { action }, n), NoAnswer);
    how = "ok";
  };
  const point = (t: ScoreTaps, n: number, team = "A") => t.tap({ action: "point", team }, n);
  const numbers = () => sent.splice(0).map((x) => x.tap);
  const tapped = { team: "A", why: "tap" };

  let t = make();
  t.heard(5, "g1");
  await lost(t, 5);
  await point(t, 5);
  assert.deepEqual(sent.map((x) => [x.action, x.seen]), [["point", 5], ["point", 5]], "sent with the points this page knew of");
  let [a, b] = numbers();
  assert.equal(a, b, "the score has not moved: the same tap");
  await point(t, 5);
  await point(t, 5, "B");
  assert.equal(new Set([a, ...numbers()]).size, 3, "answered, or the other team: a tap of its own");

  await lost(t, 5);
  t.heard(6);
  t.heard(5);                                                   // it counted, and another device took it back
  await point(t, 5);
  [a, b] = numbers();
  assert.notEqual(a, b, "the next rally");
  await lost(t, 5);
  t.heard(5, "g2");
  await point(t, 5);
  [a, b] = numbers();
  assert.notEqual(a, b, "another game");
  await lost(t, 5);
  now += 11_000;
  await lost(t, 5);
  now += 11_999;
  await lost(t, 5);
  now += 12_000;
  await point(t, 5);
  const four = numbers();
  assert.deepEqual([new Set(four.slice(0, 3)).size, new Set(four).size], [1, 2], "twelve seconds after the page has said \"Tap again\" it is the next rally");

  // the score shows the point whose answer was lost: said once, and the tap after that counts
  await lost(t, 5);
  t.heard(6);
  now += 3_000;
  assert.equal(t.counted("B", { points_played: 6, last_point: tapped }), false);
  assert.equal(t.counted("A", { points_played: 6, last_point: tapped }), true);
  assert.equal(t.counted("A", { points_played: 6, last_point: tapped }), false);
  await lost(t, 6);
  t.heard(7);
  assert.equal(t.counted("A", { points_played: 7, last_point: { team: "A", why: "out" } }), true, "the system gave it by itself: the same rally");
  t.heard(6);
  await lost(t, 6);
  t.heard(7);
  now += 20_001;
  assert.equal(t.counted("A", { points_played: 7, last_point: tapped }), false, "later it is another rally");
  numbers();

  // Undo again after a lost answer: the score has gone back, so nothing more is sent
  t = make();
  t.heard(7, "g2");
  await lost(t, 7, "undo");
  t.heard(6);
  await t.tap({ action: "undo" }, 6);
  assert.equal(numbers().length, 1);
  await t.tap({ action: "undo" }, 6);
  assert.equal(numbers().length, 1, "the next one is a new one");
  // the point came while its question was still in the air, and another game began meanwhile
  how = "lost";
  const slow = new ScoreTaps(async (b2) => { sent.push(b2 as (typeof sent)[0]); slow.heard(8); throw new NoAnswer(); }, () => now);
  slow.heard(7, "g2");
  await assert.rejects(point(slow, 7), NoAnswer);
  await assert.rejects(point(slow, 7), NoAnswer);
  [a, b] = numbers();
  assert.notEqual(a, b, "the score had moved meanwhile");
});

test("The score sheet: a tap says when it was pressed, in the court computer's time", async () => {
  type Sent = { action: string; tap: string; said?: number; until?: number; of?: string };
  const sent: Sent[] = [];
  let now = 1_700_000_000_000, how: "ok" | "lost" | "late" = "ok", court = 100;         // court: its clock less this device's
  const t: ScoreTaps = new ScoreTaps(async (b) => {
    sent.push(b as Sent);
    if (how === "lost") throw new NoAnswer();
    if (how === "late") { how = "ok"; throw new TooLate(now / 1000 + court, "too slow"); }
  }, () => now);
  const lost = async (ask: { action: "point" | "undo"; of?: string }, n: number) => { how = "lost"; await assert.rejects(t.tap({ ...ask, team: "A" }, n), NoAnswer); how = "ok"; };
  const at = (x: Sent) => [x.said! - now / 1000, x.until! - now / 1000].map((v) => Math.round(v * 10) / 10);

  t.heard(5, "g1");
  await t.tap({ action: "point", team: "A" }, 5);
  assert.deepEqual([sent[0].said, sent[0].until], [undefined, undefined], "the computer has not said its time yet");
  t.clockIs(now / 1000 + 100);
  await lost({ action: "point" }, 5);
  assert.deepEqual(at(sent[1]), [100, 108]);
  now += 9_000;
  t.clockIs(now / 1000 + 92);                                    // its word lay in the air for eight seconds
  await t.tap({ action: "point", team: "A" }, 5);
  assert.equal(sent[2].tap, sent[1].tap);
  assert.deepEqual(at(sent[2]), [91, 108], "the first press counts, and an old word is not believed");
  now += 60_000;
  t.clockIs(now / 1000 + 92);
  await t.tap({ action: "point", team: "A" }, 5);
  assert.deepEqual(at(sent[3]), [92, 100], "a minute later it is: its clock was put back");
  // refused as too late: it came in time, this page's idea of the time was wrong. Asked again at once, with the right one
  court = 3700;
  how = "late";
  await t.tap({ action: "point", team: "A" }, 5);
  assert.deepEqual([sent.length, sent[5].tap === sent[4].tap, ...at(sent[5])], [6, true, 3700, 3708]);

  // an Undo means the point this page shows; after a +1 without an answer nobody knows here which one is the last
  await t.tap({ action: "undo", of: "tap:x" }, 6);
  await lost({ action: "point" }, 6);
  await t.tap({ action: "undo", of: "tap:x" }, 6);
  assert.deepEqual(sent.slice(6).map((x) => x.of), ["tap:x", undefined, "no:" + sent[7].tap], "right after it an Undo means that very tap, by its number");
  await lost({ action: "point" }, 6);
  t.heard(7);
  await t.tap({ action: "undo", of: "tap:y" }, 7);
  await lost({ action: "point" }, 7);
  now += 20_000;
  await t.tap({ action: "undo", of: "tap:y" }, 7);
  assert.deepEqual([sent[10].of, sent[12].of], ["tap:y", "tap:y"], "the score has moved since, or it is long ago: the point on the page");

  // the same tap once more is the very same question: an Undo that had no answer either still means that +1, and a rally was over at its first press
  now += 30_000;
  const press = now;
  await lost({ action: "point" }, 7);
  now += 9_000;
  assert.deepEqual([t.first({ action: "point", team: "A" }, 7), t.first({ action: "point", team: "B" }, 7), t.first({ action: "point", team: "A" }, 8)], [press, now, now]);
  await lost({ action: "undo", of: "tap:y" }, 7);
  await t.tap({ action: "undo", of: "tap:y", team: "A" }, 7);
  const [p, u, v] = sent.slice(-3);
  assert.deepEqual([u.of, v.of, v.tap === u.tap], ["no:" + p.tap, "no:" + p.tap, true], "the rally before keeps its point");
  await lost({ action: "point" }, 7);
  await lost({ action: "undo", of: "tap:y" }, 7);
  now += 13_000;
  await t.tap({ action: "undo", of: "tap:y", team: "A" }, 7);
  const [q, w, x] = sent.slice(-3);
  assert.deepEqual([w.of, x.of, x.tap === w.tap], ["no:" + q.tap, "no:" + q.tap, false], "and so does another Undo, somewhat later");
});

test("The score sheet: an impatient finger on a slow line", async () => {
  let now = 1_700_000_000_000, takes = 900, sent = 0;
  const t = new ScoreTaps(async () => { sent++; now += takes; }, () => now);
  t.heard(5, "g1");
  const tap = async (team: string, early: number, later: number) => {
    const p = t.tap({ action: "point", team }, 5 + sent);
    for (let i = 0; i < early; i++) t.tooSoon();
    await p;
    now += later;
  };
  await tap("A", 2, 700);
  assert.deepEqual([t.hasty("A"), t.hasty("A")], [true, false], "pressed on while it was on its way, and once more: the same rally. Said once");
  await tap("A", 2, 700);
  assert.deepEqual([t.hasty("B"), t.hasty("A")], [false, false], "the other team's point is another one");
  await tap("A", 0, 700);
  assert.equal(t.hasty("A"), false, "he had waited: he means one more");
  await tap("A", 2, 4100);
  assert.equal(t.hasty("A"), false, "so much later it is the next rally");
  await tap("A", 2, -120_000);
  assert.equal(t.hasty("A"), false, "the device's clock was put back: nothing is swallowed");
  takes = 100;
  await tap("A", 2, 700);
  assert.equal(t.hasty("A"), false, "a quick line: somebody puts the score right");
});

test("The score sheet: after \"Tap again\"", async () => {
  let now = 1_700_000_000_000, end: { yes: (a: Answer) => void; no: (e: Error) => void } | null = null;
  const pressed: number[] = [], sent: { tap: string }[] = [];
  const fresh = () => {
    const t = new ScoreTaps((b) => new Promise<Answer>((yes, no) => { sent.push(b as { tap: string }); end = { yes, no }; }), () => now);
    t.clockIs(now / 1000);
    t.heard(5, "g1");
    return t;
  };
  const tap = (t: ScoreTaps) => { pressed.push(now); return t.tap({ action: "point", team: "A" }, 5); };
  const lost = async (t: ScoreTaps) => { const p = tap(t); now += 8000; end!.no(new NoAnswer()); await assert.rejects(p, NoAnswer); };
  const point = (at: number) => ({ team: "A", why: "tap", id: "tap:1", t: at / 1000 });

  // a tap that had to be repeated is a slow one, however fast its answer is
  let t = fresh();
  await lost(t);
  now += 1500;
  let p = tap(t);
  now += 80;
  end!.yes({});
  await p;
  t.heard(6, "g1", point(now));
  now += 200;
  t.tooSoon();
  now += 400;
  assert.equal(t.hasty("A"), true, "the finger was on its way once more");

  // the page has said by itself that the lost tap counted: a finger on its way means that rally, three seconds later it is the next one's
  for (const [later, same] of [[1000, true], [4000, false]] as const) {
    t = fresh();
    await lost(t);
    const v = { points_played: 6, last_point: point(pressed.at(-1)!) };
    t.heard(6, "g1", v.last_point);
    assert.equal(t.arrived(v), "point");
    now += later;
    assert.equal(t.counted("A", v), same, `${later} ms after its word`);
  }

  // tapped for the next rally while "Tap again" stood there (the old number goes out), and the feed brings that point before the answer comes: not "Point to ..." for this one
  for (const counted of ["the first press", "this one"]) {
    t = fresh();
    await lost(t);
    now += 5000;
    p = tap(t);
    assert.equal(sent.at(-1)!.tap, sent.at(-2)!.tap);
    now += 300;
    t.newer(counted === "this one" ? now : pressed.at(-2)! + 100);
    t.heard(6, "g1", point(pressed.at(-2)!));
    assert.deepEqual(await p, counted === "this one" ? undefined : { before: true }, counted + " counted");
  }
});

test("The score sheet: what the feed and the answers say about a tap that waits", async () => {
  const sent: { tap: string; mine?: boolean; of?: string }[] = [];
  let now = 1_700_000_000_000, answer: (a: Answer) => void = () => {}, lose = () => {};
  const t = new ScoreTaps((b) => new Promise<Answer>((yes, no) => { sent.push(b as (typeof sent)[0]); answer = yes; lose = () => no(new NoAnswer()); }), () => now);
  const s = () => now / 1000;
  const point = (n: number, of?: string) => t.tap({ action: "point", team: "A", of }, n);
  const soon = <T>(p: Promise<T>) => Promise.race([p, new Promise<never>((_, no) => setTimeout(() => no(new Error("it still waits")), 300))]);
  const same = () => sent.at(-1)!.tap === sent.at(-2)!.tap;
  const tapped = (age = 0) => ({ team: "A", why: "tap", id: "tap:1", t: s() - age });
  t.heard(4, "g1");
  t.clockIs(s());

  // only the answer is lost, and the feed shows the point: the tap is over, and the next one is the next rally's
  let p = point(4);
  now += 300;
  t.heard(5, "g1", tapped());
  await soon(p);
  lose();
  now += 7_000;
  assert.equal(t.counted("A", { points_played: 5, last_point: tapped(7) }), false, "nothing is swallowed");
  p = point(5);
  assert.equal(same(), false);

  // that one never arrives, and the next rally's point is the system's own: not the tapped one, and the page says that nothing answered
  now += 7_000;
  const next = { team: "A", why: "out", id: "auto:1:9.00", t: s() - 0.5 };
  t.heard(6, "g1", next);
  lose();
  await assert.rejects(soon(p), NoAnswer);
  assert.equal(t.arrived({ points_played: 6, last_point: next }), null);
  assert.equal(t.counted("A", { points_played: 6, last_point: next }), false);

  // "No answer. Tap again." stands there, and then the score shows the point: said once, so that nobody taps again
  p = point(6);
  now += 8_000;
  lose();
  await assert.rejects(soon(p), NoAnswer);
  assert.equal(t.arrived({ points_played: 6, last_point: next }), null, "the score has not moved");
  now += 2_000;
  t.heard(7, "g1", tapped(10));
  assert.equal(t.arrived({ points_played: 7, last_point: { ...tapped(10), team: "B" } }), null, "the other team's");
  assert.equal(t.arrived({ points_played: 7, last_point: tapped(10) }), "point");
  assert.equal(t.arrived({ points_played: 7, last_point: tapped(10) }), null);
  assert.equal(t.counted("A", { points_played: 7, last_point: tapped(10) }), true, "a finger that was on its way already");

  // counted, the answer lost, and the feed stands: the next tap has the same number and counts nothing. The page must not say that it did
  const twice = async (counted: number, more: Partial<Answer> = {}) => {
    const first = point(6);
    lose();
    await assert.rejects(first, NoAnswer);
    now += 9_000;
    const again = point(6);
    assert.equal(same(), true);
    answer({ id: "g1", score: { points_played: 7, rev: (s() - counted) * 1000 }, ...more });
    now += 60_000;
    return (await soon(again))?.before;
  };
  t.heard(6, "g1");
  assert.equal(await twice(9), true);
  assert.equal(await twice(0), false, "the first press had never arrived: this one counted");
  assert.equal(await twice(0, { same: true }), true, "the website was started again meanwhile and knows the tap from its log");

  // a second point at once from the page that has given the last one is meant: somebody puts the score right
  p = point(6, "auto:1:9.00");
  answer({ id: "g1", point: "tap:7", score: { points_played: 7, rev: 1 } });
  await soon(p);
  p = point(7, "tap:7");
  answer({ id: "g1", point: "tap:8" });
  await soon(p);
  p = point(8, "tap:7");
  answer({ id: "g1" });
  await soon(p);
  assert.deepEqual(sent.slice(-3).map((x) => [x.mine, x.of]), [[undefined, undefined], [true, undefined], [undefined, undefined]]);

  // on a good line the feed shows the point a few milliseconds before the answer names it: a second one at once is meant all the same (2026-12-25)
  t.heard(8, "g1", tapped());
  p = point(8);
  t.heard(9, "g1", tapped());
  await soon(p);
  answer({ id: "g1", point: "tap:9", score: { points_played: 9, rev: 2 } });
  await new Promise((r) => setTimeout(r, 1));
  p = point(9, "tap:9");
  answer({ id: "g1", point: "tap:10" });
  await soon(p);
  assert.equal(sent.at(-1)!.mine, true);

  // an Undo right after a +1 without an answer, and that one had never arrived: the page says so
  p = point(10);
  lose();
  await assert.rejects(p, NoAnswer);
  p = t.tap({ action: "undo", of: "tap:10" }, 10);
  answer({ id: "g1", same: true });
  assert.equal((await soon(p))?.none, true);

  // the page was behind: what the feed brings while a tap waits is the rally before, tapped on another device 12 seconds ago. That is not this tap's point
  t.heard(10, "g1");
  for (const [age, is] of [[12, false], [3, true]] as const) {
    const first = now;
    p = point(10);
    now += 4_000;
    t.heard(11, "g1", tapped(age + 4));
    assert.equal(t.came({ action: "point", team: "A", n: 10, first }, 11, tapped(age + 4)), is, `a point of ${age} s before the tap`);
    lose();
    if (is) await soon(p);
    else {
      await assert.rejects(soon(p), NoAnswer);
      assert.equal(t.counted("A", { points_played: 11, last_point: tapped(age + 4) }), false, "nor is the next tap swallowed for it");
    }
    now += 60_000;
    t.heard(10, "g1");
  }

  // the answer and the feed come by two ways: an older score is not shown over a newer one
  assert.deepEqual([t.newer(5), t.newer(4), t.newer(5), t.newer(6), t.newer(3, true), t.newer()], [true, false, false, true, true, true]);
});

test("The score sheet: the system's own point, tapped too, is not counted twice", () => {
  let now = 1_700_000_000_000;
  const v = (id: string, age: number, why = "out", team = "A") => ({ points_played: 9, last_point: { team, why, id, t: now / 1000 + 100 - age } });
  const t = new ScoreTaps(async () => {}, () => now);
  assert.equal(t.own(v("auto:1:1.00", 2)), false, "the court computer has not said its time");
  t.clockIs(now / 1000 + 100);
  assert.equal(t.own(v("auto:1:1.00", 2)), true);
  assert.equal(t.own(v("auto:1:1.00", 2)), false, "said once: the next tap counts");
  assert.equal(t.own(v("auto:2:2.00", 7, "double bounce", "B")), true, "given to the other team: one of the two is wrong, but it is one rally");
  assert.equal(t.own(v("auto:1:3.00", 8)), false, "the rally before");
  assert.equal(t.own(v("tap:x", 2, "tap")), false, "tapped: the court computer knows by itself which taps are one");
  now += 60_000;
  assert.equal(t.own(v("auto:1:4.00", 2)), true);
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

/** A `<video>` as Chrome's is, for the player: 25 pictures a second in segments of 2 s (`have`: the ones downloaded), and a
 *  seek counts as done when the next downloaded stretch begins within `room` seconds of it, on that stretch's first picture.
 *  `begins`: when the pictures of a segment begin, if not every 40 ms. `firefox`: it says of a picture that a seek has
 *  brought the moment that was asked for, not when that picture begins. */
function chromeVideo(room: number, have: Set<number>, begins: Map<number, number[]>, firefox: boolean) {
  const on: Record<string, (() => void)[]> = {};
  let frame: ((now: number, meta: { mediaTime: number; presentationTime: number }) => void) | null = null;
  let at = 0;
  const seeks: number[] = [];
  const spans = () => {
    const out: [number, number][] = [];
    for (const n of [...have].sort((a, b) => a - b)) {
      const last = out[out.length - 1];
      if (last && 2 * n - last[1] < room) last[1] = 2 * n + 2;
      else out.push([2 * n, 2 * n + 2]);
    }
    return out;
  };
  const video = {
    paused: true, seeking: false, readyState: 4,
    addEventListener: (e: string, f: () => void) => { (on[e] ??= []).push(f); },
    removeEventListener() {}, getAttribute() {},
    requestVideoFrameCallback: (f: typeof frame) => { frame = f; },
    get currentTime() { return at; },
    set currentTime(t: number) { at = t; seeks.push(t); video.seeking = true; },
    get buffered() { const s = spans(); return { length: s.length, start: (i: number) => s[i][0], end: (i: number) => s[i][1] }; },
  };
  /** The browser's turn: the seek arrives if it can. The picture it then shows, or null. */
  const land = () => {
    const next = [...have].sort((a, b) => a - b).find((n) => at < 2 * n + 2 && at > 2 * n - room);
    if (!video.seeking || next === undefined) return null;
    const picture = begins.get(next)?.filter((s) => s <= at + 1e-6).at(-1) ?? Math.max(2 * next, Math.floor(at * 25 + 1e-6) / 25);
    const presentationTime = performance.now();
    const f = frame;
    frame = null;
    video.seeking = false;
    on.seeked?.forEach((g) => g());
    f?.(0, { mediaTime: firefox ? Math.max(at, picture) : picture, presentationTime });
    return picture;
  };
  return { video, seeks, land };
}

/** A segment as this site's server writes it, as far as the player reads it: how long (s) each of its pictures stands, and
 *  `late`, how much later it is shown than its place in the file says (a camera that sends its pictures out of order). */
function segmentOf(long: number[], late?: number[]) {
  const row = late ? 16 : 12, b = new DataView(new ArrayBuffer(88 + long.length * row + 8));
  b.setUint32(72, 0x7472756e);
  b.setUint32(76, late ? 0xf01 : 0x701);
  b.setUint32(80, long.length);
  long.forEach((s, i) => {
    b.setUint32(88 + i * row, Math.round(s * 90_000));
    if (late) b.setInt32(100 + i * row, Math.round(late[i] * 90_000));
  });
  return new Uint8Array(b.buffer);
}

/** The replay's player on that video, with the real hls.js but nothing downloaded by it: `come(n)` is a segment that is in,
 *  `long`: with pictures that stand so long each (s). */
async function onChrome(t: { mock: typeof import("node:test").mock; after: (f: () => void) => void }, room: number, firefox = false) {
  const H = await loadHls();
  t.mock.method(H.prototype, "attachMedia", () => {});
  t.mock.method(H.prototype, "loadSource", () => {});
  const have = new Set<number>(), begins = new Map<number, number[]>();
  const chrome = chromeVideo(room, have, begins, firefox);
  const player = new CameraPlayer("synthetic", "1", chrome.video as unknown as HTMLVideoElement, "hls", { onUpdate() {}, onFatal: assert.fail });
  await player.start(null, 1);
  const hls = player.hls!;
  t.after(() => player.destroy());
  // 0 to 60 s, without the segment from 40 to 42 s (a hole: the recorder was off)
  const fragments = Array.from({ length: 30 }, (_, n) => ({
    sn: n, type: "main", start: 2 * n, duration: 2, relurl: `seg/a/${50 * n}-${50 * n + 50}.m4s`, programDateTime: 1_700_000_000_000 + 2000 * n,
    hasStreams: false, elementaryStreams: { video: null as object | null }, gap: false,
  })).filter((f) => f.sn !== 20);
  Object.defineProperty(hls, "levels", { value: [{ details: { fragments, live: true } }] });
  const flushed: [number, number][] = [];
  t.mock.method(hls, "trigger", (e: string, d: { startOffset: number; endOffset: number }) => {
    if (e === H.Events.BUFFER_FLUSHING) flushed.push([d.startOffset, d.endOffset]);
    return true;
  });
  const buffered = hls.listeners(H.Events.FRAG_BUFFERED).at(-1) as unknown as (e: string, d: object) => void;
  const appending = hls.listeners(H.Events.BUFFER_APPENDING).at(-1) as unknown as (e: string, d: object) => void;
  const come = (n: number, long?: number[]) => {
    const frag = fragments.find((f) => f.sn === n)!;
    have.add(n);
    if (long) {
      let at = 2 * n;
      begins.set(n, long.map((s) => (at += s) - s));
      appending(H.Events.BUFFER_APPENDING, { frag, data: segmentOf(long) });
    }
    Object.assign(frag, { hasStreams: true, elementaryStreams: { video: {} } });
    buffered(H.Events.FRAG_BUFFERED, { frag });
  };
  return { ...chrome, player, fragments, flushed, have, come };
}

test("The replay asks once more for a moment when the browser shows another picture than its own", async (t) => {
  // (the recorder's clock stepped by a second: one picture stood for 1.03 s, and Chrome is generous from then on)
  const { video, seeks, land, player, have, come } = await onChrome(t, 2.06);
  const at = () => { const w = player.wallNow(); return w === null ? null : Math.round(w - 1_700_000_000_000) / 1000; };
  come(10);
  player.seek(20.5);
  assert.deepEqual([land(), at()], [20.48, 20.5]);
  player.seek(19.5);
  assert.equal(land(), 20, "Chrome calls it done, with a picture half a second later");
  assert.equal(at(), null, "for the page it is still on its way (its preview stays, Play waits)");
  assert.deepEqual(seeks, [20.5, 19.5], "nothing to ask for before its segment is in");
  come(9);
  assert.deepEqual(seeks, [20.5, 19.5, 19.5]);
  assert.deepEqual([land(), at()], [19.48, 19.5]);
  come(8);
  come(11);
  assert.equal(seeks.length, 3, "once, and never again for this moment");

  // one picture back, from the first one of a segment
  player.seek(16.01);
  assert.equal(land(), 16);
  player.seek(15.97);
  assert.equal(land(), 16, "the same picture again");
  come(7);
  assert.deepEqual([seeks.at(-1), land()], [15.97, 15.96]);

  // a finger on the bar, over a segment that is still coming and over one that is in: only the last moment is looked at
  seeks.length = 0;
  for (let i = 0; i < 30; i++) player.seek((1390 - 5 * i) / 100);
  assert.equal(land(), 14);
  come(6);
  assert.deepEqual([seeks.length, seeks.at(-1), land()], [31, 12.45, 12.44]);
  seeks.length = 0;
  for (let i = 0; i < 30; i++) player.seek((161 + i) / 10);
  assert.deepEqual([land(), land()], [16.08, 19]);
  come(6);
  assert.deepEqual(seeks, [16.1, 19], "one after the other, as before");

  // playing: it is past that moment when the segment comes, and must not be thrown back
  seeks.length = 0;
  player.seek(11.5);
  video.paused = false;
  assert.equal(land(), 12);
  come(5);
  video.paused = true;
  come(4);
  assert.deepEqual(seeks, [11.5]);

  // the hole of the recordings, 40 to 42 s: no segment holds that moment, so there is nothing to ask for
  come(21);
  player.seek(41);
  assert.equal(land(), 42);
  come(22);
  come(19);
  assert.deepEqual(seeks, [11.5, 41]);

  // its segment is in and the picture is still another one (a damaged segment): asked for once, then left alone
  seeks.length = 0;
  player.seek(37.5);
  assert.equal(land(), 38);
  have.delete(18);
  come(18);
  for (let i = 0; i < 3; i++) {
    have.delete(18);
    assert.equal(land(), i ? null : 38);
    come(18);
  }
  assert.deepEqual(seeks, [37.5, 37.5]);
});

test("One picture on and one picture back, whatever the browser says of its pictures and however long each one stands", async (t) => {
  const even = Array.from({ length: 50 }, () => 0.04);
  // (a picture that stands 12 ms longer and its shorter neighbour, as the club's cameras send them; one that stands 0.4 s)
  const uneven = even.map((s, i) => (i === 12 ? s + 0.012 : i === 13 ? s - 0.012 : s)), long = [...even.slice(0, 40).with(20, 0.4), 0.04];
  for (const firefox of [false, true]) {
    const { video, seeks, land, player, come } = await onChrome(t, 2.06, firefox);
    const shown = () => Math.round(land()! * 1000);
    come(9, even);
    come(10, uneven);
    come(11, long);
    const all = [even, uneven, long].flatMap((of, k) => { let at = 18 + 2 * k; return of.map((s) => Math.round(((at += s) - s) * 1000)); });
    player.seek(19.51);
    const from = all.indexOf(shown());
    assert.equal(Math.round(player.frameTime! * 1000), all[from], "when it begins, not the moment that was asked for");
    const walk = (n: 1 | -1, many: number) => Array.from({ length: many }, () => { player.seek(player.besides(player.frameTime!, n)!, false); return shown(); });
    assert.deepEqual(walk(1, 90), all.slice(from + 1, from + 91), "on, over two borders between segments");
    assert.deepEqual(walk(-1, 90), all.slice(from, from + 90).reverse(), "and back over the same pictures");

    // Stopped out of the play, such a browser shows the next picture already and says nothing of it: asked for its own once more
    seeks.length = 0;
    video.currentTime = 20.09;
    land();
    video.seeking = false;
    player.rest();
    assert.deepEqual(seeks.slice(1).map((s) => Math.round(s * 1000)), firefox ? [20100] : [], "the middle of the picture it stopped on");
  }
});

test("When the pictures of a segment begin: out of order as in order, and nothing of what is no segment", () => {
  const of = (b: Uint8Array) => pictureTimes(b)?.map((x) => Math.round(x * 1000)) ?? null;
  assert.deepEqual(of(segmentOf([0.04, 0.04, 0.08, 0.04])), [0, 200, 400, 800]);
  // sent 1 3 2 4: each a picture later than its place, the third two, the second none
  assert.deepEqual(of(segmentOf([0.04, 0.04, 0.04, 0.04], [0.04, 0.08, 0, 0.04])), [0, 250, 500, 750]);
  // (hls.js hands it on inside a bigger buffer, too)
  const big = new Uint8Array(400);
  big.set(segmentOf([0.02, 0.06]), 100);
  assert.deepEqual(of(big.subarray(100, 220)), [0, 250]);
  for (const no of [new Uint8Array(0), new Uint8Array(500), segmentOf([]), segmentOf([0.04, 0.04]).subarray(0, 100), segmentOf([0, 0])]) assert.equal(of(no), null);
});

test("The replay waits out a hole in the internet line: no answer is asked again eight times, a refusal is not", async (t) => {
  const { player } = await onChrome(t, 2);
  const { manifestLoadPolicy, playlistLoadPolicy, fragLoadPolicy } = player.hls!.config;
  for (const { default: policy } of [manifestLoadPolicy, playlistLoadPolicy, fragLoadPolicy]) {
    const rule = policy.errorRetry!;
    /** After `tries` of them, and `own`: what hls.js itself would do. */
    const again = (code: number | undefined, tries: number, own = false) => rule.shouldRetry!(rule, tries, false, code === undefined ? undefined : { url: "", code }, own);
    assert.deepEqual([again(0, 0), again(0, 7), again(0, 8)], [true, true, false]);
    assert.deepEqual([again(502, 3, true), again(502, 8), again(410, 0), again(404, 0)], [true, false, false, false]);
    assert.equal(again(undefined, 0), false, "a damaged piece came: it does not get better");
    const waits = Array.from({ length: rule.maxNumRetry }, (_, n) => Math.min(rule.maxRetryDelayMs, rule.retryDelayMs * 2 ** n));
    assert.deepEqual([waits[0], waits.reduce((a, b) => a + b)], [500, 23_500]);
    assert.ok(policy.maxLoadTimeMs >= 20_000 && policy.timeoutRetry!.maxNumRetry >= 2, "a slow answer: as before");
  }
});

test("A line too slow is said after six seconds of standing still in half a minute, and a jump's own seconds are not", () => {
  /** Looked at ten times a second for `sec` seconds: when it says so, and when it takes it back. */
  const told = (sec: number, waits: (t: number) => boolean, asked: (t: number) => number | null = () => null) => {
    const s = new StandStill(), out: number[] = [];
    for (let i = 0; i <= 10 * sec; i++) if (s.look(waits(i / 10), 100 * i, asked(i / 10))) out.push(Math.round(i / 10));
    return out;
  };
  assert.deepEqual(told(60, (t) => t < 20), [6, 28], "in one piece, and gone eight seconds after the picture moves again");
  // twelve stops, 14 s of 56 s
  const stops = told(56, (t) => t % 4.7 < 1.2);
  assert.ok(stops.length === 1 && stops[0] > 15 && stops[0] < 27, `stop and go, said once and not taken back in between: ${stops}`);
  assert.deepEqual(told(90, (t) => t % 10 < 1), [], "a short stop now and then");
  // every three seconds somebody goes to another moment, and it takes 1.5 s to come
  assert.deepEqual(told(60, (t) => t % 3 < 1.5, (t) => (t % 3 < 1.5 ? Math.floor(t / 3) : null)), []);
  assert.deepEqual(told(60, (t) => t < 5, (t) => Math.floor(t)), [], "one jump after the other, before the first one is there");
  assert.deepEqual(told(30, (t) => t > 10 && t < 25, () => 1), [16], "but a jump that takes so long is the line");
  assert.deepEqual(told(60, (t) => t % 0.5 < 0.15), [], "a picture stepped on, again and again");
  // a tab nobody sees looks once a minute
  const asleep = new StandStill();
  assert.ok([0, 60, 120, 180, 240].every((s) => !asleep.look(true, 1000 * s)));
  // other cameras were chosen: the sentence goes with the next look, and they get their own six seconds
  const s = new StandStill();
  for (let i = 0; i <= 70; i++) s.look(true, 100 * i);
  assert.equal(s.slow, true);
  s.again();
  assert.deepEqual([s.look(true, 7100), s.slow], [true, false]);
  for (let i = 72; i <= 125; i++) s.look(true, 100 * i);
  assert.equal(s.slow, false);
});

test("The screen stays on while a picture plays and five minutes longer, and is asked for again when it was taken back", async () => {
  const MIN = 60_000, locks: { released: boolean; release(): Promise<void> }[] = [];
  let says: "yes" | "no" = "no", asked = 0;
  const awake = new StayAwake(async () => {
    asked++;
    if (says === "no") throw new DOMException("not now", "NotAllowedError");
    const lock = { released: false, async release() { lock.released = true; } };
    locks.push(lock);
    return lock;
  });
  const look = async (plays: boolean, now: number, touched = false) => { awake.look(plays, now, touched); await new Promise((r) => setImmediate(r)); return locks.some((l) => !l.released); };
  assert.deepEqual([await look(false, MIN), asked], [false, 0], "nothing plays: the device sleeps as it always does");
  // Safari says no until the screen is touched
  await look(true, 2 * MIN);
  assert.deepEqual([await look(true, 2 * MIN + 5000), asked], [false, 2]);
  says = "yes";
  assert.equal(await look(true, 2 * MIN + 7000, true), true);
  for (let i = 3; i < 20; i++) await look(true, i * MIN);
  assert.equal(asked, 3, "held, and not asked for again");
  // the page was out of sight: the device took it back
  locks[0].released = true;
  assert.deepEqual([await look(true, 20 * MIN), locks.length], [true, 2]);
  // stopped: five minutes longer, and from every touch on
  assert.equal(await look(false, 24.9 * MIN), true);
  assert.equal(await look(false, 24.95 * MIN, true), true);
  assert.equal(await look(false, 29.9 * MIN), true);
  assert.deepEqual([await look(false, 30 * MIN), await look(false, 40 * MIN), asked], [false, false, 4]);
  // it plays again, and the page is left before the device has answered
  awake.look(true, 41 * MIN);
  awake.let();
  await new Promise((r) => setImmediate(r));
  assert.deepEqual([locks.length, locks.every((l) => l.released)], [3, true]);
});

test("A segment that never came is not taken for downloaded when the browser joins what lies around it", async (t) => {
  const { flushed, come, have, fragments } = await onChrome(t, 2.06);
  come(10);
  come(12);
  assert.deepEqual(flushed.map((f) => f.map((s) => Math.round(s * 100) / 100)), [[22.67, 23.33]], "a slice out of the middle parts them again");
  flushed.length = 0;
  come(11);
  come(13);
  assert.deepEqual(flushed, [], "all of them are in");
  // a gap of the playlist is no segment to fetch
  fragments.find((f) => f.sn === 15)!.gap = true;
  come(14);
  come(16);
  assert.deepEqual(flushed, []);
  assert.equal(have.size, 6);
});

test("Live: a camera that came back is picked up at its first real segment", () => {
  const list = (s: string) => [...s].map((c, i) => ({ start: 100 + 2 * i, duration: 2, gap: c === "-" }));
  assert.equal(pastGaps(list("------x"), 110.8), 112);
  assert.equal(pastGaps(list("-----xx"), 105), 110);
  assert.equal(pastGaps(list("------x"), 112.5), null, "already in a real one");
  assert.equal(pastGaps(list("xxxxxxx"), 110.8), null);
  assert.equal(pastGaps(list("--xxxxx"), 110.8), null, "gaps further back do not matter");
  assert.equal(pastGaps(list("-------"), 110.8), null, "nothing real yet");
  assert.equal(pastGaps(list("------x"), 115), null, "past the end of the list");
  assert.equal(pastGaps(list("------x"), null), null);
  assert.equal(pastGaps([], 100), null);
});

test("Live: a tile that stands still while its camera goes on is started again, a slow or a paused one is not", () => {
  type Seen = { at: number; ahead: number; bytes: number; sn: number | null };
  /** Looks once a second at what `seen` says of that second; the second in which it is called stuck, or null. */
  const stuckAt = (seen: (s: number) => Partial<Seen>, idle: (s: number) => boolean = () => false, clock = (s: number) => s) => {
    const stuck = new Stuck();
    for (let s = 0; s <= 60; s++) {
      const v = { at: 0, ahead: 0, bytes: 0, sn: 100 + Math.floor(s / 2), ...seen(s) };
      if (stuck.look(idle(s), v, 1_700_000_000_000 + clock(s) * 1000)) return s;
    }
    return null;
  };
  assert.equal(stuckAt(() => ({})), 8, "playlists come, nothing else does");
  assert.equal(stuckAt((s) => ({ at: Math.min(s, 20), ahead: 3 })), 28, "its picture stopped with video enough in hand");
  assert.equal(stuckAt((s) => ({ ahead: 5, bytes: s * 1000 })), 8, "more and more comes in, and it does not play");
  assert.equal(stuckAt((s) => ({ at: s })), null, "it plays");
  assert.equal(stuckAt((s) => ({ bytes: s * 1000 })), null, "a slow line: its first segment is still coming");
  assert.equal(stuckAt((s) => ({ at: 5, ahead: .4, bytes: (s % 7) * 1000 })), null, "a slow line later on");
  assert.equal(stuckAt(() => ({ sn: 100 })), null, "the camera sends nothing: its playlist stands still too");
  assert.equal(stuckAt(() => ({ sn: null })), null, "no playlist yet");
  assert.equal(stuckAt(() => ({}), () => true), null, "paused, hidden, rewound, waiting for a tap");
  assert.equal(stuckAt(() => ({}), (s) => s < 30), 37, "from the moment on in which it should play again");
  assert.equal(stuckAt(() => ({}), undefined, (s) => s * 10), null, "the computer sleeps, or the browser slows a page nobody looks at");
});

test("A browser that cannot show a camera's format is found out, and one that can is never blamed", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const H = await loadHls();
  type Listener = (e: string, d: object) => void;
  /** One player of `camera`: `says` = what the library reports, `does` = what the video element does. */
  const play = (camera: string, codec: string) => {
    const hls: Record<string, Listener> = {};
    const on: Record<string, () => void> = {};
    const video = { error: null as { code: number } | null, addEventListener: (e: string, f: () => void) => { on[e] = f; }, removeEventListener: (e: string) => { delete on[e]; } };
    const stuck = t.mock.fn();
    const end = watchFormat(camera, video as unknown as HTMLVideoElement, { on: (e: string, f: Listener) => { hls[e] = f; } } as unknown as Hls, H, stuck);
    hls[H.Events.BUFFER_CODECS](H.Events.BUFFER_CODECS, { video: { codec } });
    return {
      says: (details: ErrorData["details"], name = "NotSupportedError") => hls[H.Events.ERROR](H.Events.ERROR, { details, fatal: false, error: new DOMException("", name) }),
      fails: (code: number) => { video.error = { code }; on.error?.(); },
      shows: () => on.loadeddata?.(),
      /** hls.js built the decoder again. */
      repaired: () => { video.error = null; },
      stuck: () => stuck.mock.callCount(),
      end,
    };
  };
  const h265 = "hvc1.1.6.L150.0";
  // asked beforehand, it says no: known at once, and taken back by the first picture
  const { ErrorDetails: D } = H;
  for (const no of [D.MANIFEST_INCOMPATIBLE_CODECS_ERROR, D.BUFFER_ADD_CODEC_ERROR]) {
    const p = play(`no ${no}`, h265);
    p.says(D.FRAG_LOAD_ERROR);
    p.says(D.LEVEL_LOAD_TIMEOUT);
    p.says(D.BUFFER_ADD_CODEC_ERROR, "QuotaExceededError"); // no room for one more camera on this device
    assert.equal(cannotShow(`no ${no}`), false);
    p.says(no);
    assert.equal(cannotShow(`no ${no}`), true);
  }
  // it said yes, and fails at the pictures: three times in a row, over the players the page makes one after the other
  // (that it shows a line camera's H.264 proves nothing)
  play("line", "avc1.640028").shows();
  let p = play("north", h265);
  p.fails(2);
  p.fails(3);
  p.fails(3);
  assert.equal(cannotShow("north"), false, "a download that broke off does not count");
  p.end();
  p.fails(3);
  p = play("north", h265);
  assert.equal(cannotShow("north"), false, "nor does a player that is gone");
  p.fails(3);
  assert.equal(cannotShow("north"), true);
  assert.equal(cannotShow("south"), false);
  // the first picture takes it back
  p.shows();
  assert.equal(cannotShow("north"), false);
  // from then on this page knows that the browser can: a damaged segment, too many cameras for the device
  for (let i = 0; i < 9; i++) { p.fails(3); play("south", h265).fails(3); }
  assert.deepEqual([cannotShow("north"), cannotShow("south")], [false, false]);

  // a picture error that hls.js repairs is its own business; one that it hears nothing of is the player's
  p = play("north", h265);
  p.fails(3);
  p.repaired();
  t.mock.timers.tick(5000);
  assert.equal(p.stuck(), 0);
  p.fails(3);
  t.mock.timers.tick(499);
  assert.equal(p.stuck(), 0);
  t.mock.timers.tick(1);
  assert.equal(p.stuck(), 1);
  p.fails(3);
  p.end();
  t.mock.timers.tick(5000);
  assert.equal(p.stuck(), 1, "not after the end of that player");
});

test("The replay: a picture error is repaired twice, then the camera starts again; not at all when the browser cannot show it", async (t) => {
  const H = await loadHls();
  t.mock.method(H.prototype, "attachMedia", () => {});
  t.mock.method(H.prototype, "loadSource", () => {});
  const on: Record<string, (() => void)[]> = {};
  const video = { error: null as { code: number } | null, addEventListener: (e: string, f: () => void) => { (on[e] ??= []).push(f); }, removeEventListener() {}, getAttribute() {} };
  const make = async (camera: string) => {
    const ends: string[] = [];
    const player = new CameraPlayer(camera, "1", video as unknown as HTMLVideoElement, "hls", { onUpdate() {}, onFatal: (why) => ends.push(why) });
    await player.start(null, 1);
    t.after(() => player.destroy());
    const rebuilt = t.mock.method(player.hls!, "recoverMediaError", () => { video.error = null; });
    const heard = player.hls!.listeners(H.Events.ERROR) as unknown as ((e: string, d: object) => void)[];
    return { ends, rebuilt: () => rebuilt.mock.callCount(), says: (details: string, fatal = true, name = "Error") => heard.slice(-2).forEach((f) => f(H.Events.ERROR, { type: H.ErrorTypes.MEDIA_ERROR, details, fatal, error: new DOMException("", name) })) };
  };
  let p = await make("a");
  for (let i = 0; i < 3; i++) p.says(H.ErrorDetails.BUFFER_APPEND_ERROR);
  assert.deepEqual([p.rebuilt(), p.ends], [2, [H.ErrorDetails.BUFFER_APPEND_ERROR]]);
  p = await make("b");
  p.says(H.ErrorDetails.BUFFER_ADD_CODEC_ERROR, true, "NotSupportedError");
  assert.deepEqual([p.rebuilt(), p.ends], [0, [H.ErrorDetails.BUFFER_ADD_CODEC_ERROR]]);
  // hls.js says nothing (the Firefox without a decoder)
  t.mock.timers.enable({ apis: ["setTimeout", "Date"] });
  on.error = [];
  p = await make("c");
  for (let i = 0; i < 3; i++) {
    video.error = { code: 3 };
    on.error.forEach((f) => f());
    t.mock.timers.tick(600);
  }
  assert.deepEqual([p.rebuilt(), p.ends.length, cannotShow("c")], [2, 1, true]);
});

test("A saved clip that does not play: the browser refuses its format, or the file did not come", async (t) => {
  const clip = (code: number | null, readyState = 0, videoWidth = 2560) =>
    ({ error: code === null ? null : { code }, readyState, videoWidth, currentSrc: "/api/clips/1/file?camera=a" }) as unknown as HTMLVideoElement;
  let answer: () => Promise<Response> = async () => new Response("x", { status: 206 });
  const asked = t.mock.method(globalThis, "fetch", (() => answer()) as unknown as typeof fetch);
  assert.equal(await refusesFile(clip(4)), true, "the file is there");
  assert.equal(await refusesFile(clip(3, 1)), true, "its length is known, its first picture fails");
  assert.equal(asked.mock.callCount(), 2);
  assert.equal(await refusesFile(clip(null)), false);
  assert.equal(await refusesFile(clip(2)), false);
  assert.equal(await refusesFile(clip(3, 2)), false, "it did show pictures: this file is damaged");
  assert.equal(await refusesFile(clip(null, 4)), false, "it plays");
  assert.equal(await refusesFile(clip(null, 4, 0)), true, "only its sound plays, over a black picture");
  assert.equal(asked.mock.callCount(), 2);
  for (const status of [401, 404, 502]) {
    answer = async () => new Response("{}", { status });
    assert.equal(await refusesFile(clip(4)), false, `answered ${status}`);
  }
  answer = async () => { throw new TypeError("Failed to fetch"); };
  assert.equal(await refusesFile(clip(4)), false, "no network");
});

test("The replay's address holds the moment on screen, and everything else stays in it", () => {
  const stands = { at: 1766527200123.4, paused: true }, plays = { at: 1766527200123.4, paused: false };
  for (const [search, moment, want] of [
    ["", stands, "?at=1766527200124&paused=1"],
    ["?at=5&paused=1", plays, "?at=1766527200124"],
    ["?game=multi_20261224-101500&at=5&camera=a", stands, "?game=multi_20261224-101500&camera=a&at=1766527200124&paused=1"],
    ["?ago=15&cams=a", plays, "?ago=&cams=a&at=1766527200124"], // (opened from the live page: its way back hangs on the word)
    ["?at=1766527200124&to=1766527220000", stands, "?to=1766527220000&at=1766527200124&paused=1"],
    ["?at=1766527190000&to=1766527220000", stands, "?at=1766527200124&paused=1"], // (that rally began at the moment that is gone)
    ["?back=15&at=5", null, "?back="],
    ["?at=5&paused=1", null, ""],
  ] as const) assert.equal(momentAddress(search, moment), want, search);
});

test("On the court's screen what somebody marked belongs to one game", async (t) => {
  const kept = new Map<string, string>();
  const was = Object.getOwnPropertyDescriptor(globalThis, "sessionStorage");
  Object.defineProperty(globalThis, "sessionStorage", { configurable: true, value: { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) } });
  t.after(() => (was ? Object.defineProperty(globalThis, "sessionStorage", was) : Reflect.deleteProperty(globalThis, "sessionStorage")));
  const [first, second] = [keptWith("multi_20261224-101500"), keptWith("multi_20261224-120000")];
  first.set("marks", "[1]");
  first.set("timeline", "off");
  assert.deepEqual([first.get("marks"), first.get("timeline"), second.get("marks")], ["[1]", "off", null]);
  second.set("marks", "[2]");
  assert.deepEqual([second.get("marks"), second.get("timeline"), first.get("marks")], ["[2]", null, null], "the game before is over");
  kept.set("var.screen", "{broken");
  assert.equal(second.get("marks"), null);

  for (const [search, game] of [["?game=multi_20261224-101500&at=5", "multi_20261224-101500"], ["?at=5", null], ["?game=", null], ["?game=../x", null], ["?game=multi_20261224-101500x", null]] as const) assert.equal(gameWatched(search), game, search);
  let answer: () => unknown = () => ({ phase: "recording", var_court: "court1", id: "multi_20261224-120000" });
  const asked = t.mock.method(globalThis, "fetch", (async () => Response.json(answer())) as unknown as typeof fetch);
  assert.equal(await gameHere("court1", "?game=multi_20261224-101500"), "multi_20261224-101500");
  assert.equal(asked.mock.callCount(), 0, "the one that is watched again needs nobody's word");
  assert.equal(await gameHere("court1", ""), "multi_20261224-120000");
  assert.equal(await gameHere("court2", ""), "", "another court's game");
  answer = () => ({ phase: "idle" });
  assert.equal(await gameHere("court1", ""), "");
  answer = () => { throw new TypeError("no network"); };
  assert.equal(await gameHere("court1", ""), "");
});

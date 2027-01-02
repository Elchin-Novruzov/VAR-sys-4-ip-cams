// The rules behind the players' own screens, by themselves, a second, no site and no browser (2026-12-27): where a touched rally begins and which one
// "Last rally again" plays (lib/touched-points.ts), how long its video is (lib/game-moments.ts), which court is free (lib/court-state.ts), and how this
// site knows a court's own screen (lib/court-screen.ts); what a camera that
// stopped still has (lib/replay-player.ts), and which keys the row has while the picture runs or stands (lib/easy-keys.ts). From var-replay run  pnpm exec tsx scripts/checks/easy-replay-check.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import vm from "node:vm";
import { SCREEN_COOKIE, SCREEN_KEY, SCREEN_SCRIPT, screenSlug } from "../../lib/court-screen";
import { courtNow, hhmm, type PcSaid } from "../../lib/court-state";
import { endAfter, gameAt, Hold, HOLD_AFTER_MS, HOLD_EVERY_MS, keysNow, keysOf, lineOf, placeOf, scaleOf, type EasyRow } from "../../lib/easy-keys";
import { allPoints, pointSpans } from "../../lib/game-moments";
import { goesOnAt, isHere, reviewSpan } from "../../lib/replay-opening";
import { CameraPlayer } from "../../lib/replay-player";
import { makeT } from "../../lib/i18n/translate";
import { courtOf, plainScore, pointScore, rallyAgain, rallyName, touchedRallies } from "../../lib/touched-points";
import type { CameraConfig } from "../../lib/types";

const GO = 1_798_350_000; // s
const tap = (s: number, more = {}) => ({ id: `p${s}`, t: GO + s, team: "A", after: { points: ["15", "0"], games: [0, 0], sets: [] }, ...more });
const said = (...points: object[]) => ({ t_go: GO, points }) as Parameters<typeof touchedRallies>[0];
const ms = (s: number) => (GO + s) * 1000;

test("a touched rally begins 25 s before the touch, not before the one before it was over, not before the game", () => {
  const r = touchedRallies(said(tap(12), tap(60), tap(72), tap(74)));
  assert.deepEqual(r.map((x) => [x.from, x.at]), [[ms(0), ms(12)], [ms(35), ms(60)], [ms(50), ms(72)], [ms(62), ms(74)]]);
  assert.equal(touchedRallies({ points: [tap(12)] })[0].from, ms(-13), "a game that does not say when it began");
  assert.deepEqual(touchedRallies(null), []);
  assert.deepEqual(touchedRallies(said({ team: "A" })), [], "a point without a time");
});

test("a rally is named by the score after it, a game and a set by theirs", () => {
  const r = touchedRallies(said(tap(10), tap(40, { ended: "game", after: { points: ["0", "0"], games: [3, 2], sets: [] } }), tap(80, { ended: "set", after: { points: ["0", "0"], games: [0, 0], sets: [[6, 2]] } })));
  assert.deepEqual(r.map((x) => x.score), ["15–0", "3–2", "6–2"]);
});

test("a game with line cameras says it the same way: no brackets, no English word", () => {
  assert.deepEqual(["[AD]-40", "40-[40]", "GAME [1]-1", "GAME 0-[1]", "SET [6]-4", "MATCH 6-[7]", "[10]-9", "0-[15]"].map(plainScore), ["AD–40", "40–40", "1–1", "0–1", "6–4", "6–7", "10–9", "0–15"]);
  assert.equal(plainScore(""), "");
  const r = { key: "1", from: 0, at: 1, score: "3–2", ended: "game" as const };
  assert.deepEqual((["en", "ru", "az"] as const).map((l) => rallyName(r, makeT(l))), ["Game 3–2", "Гейм, 3–2", "Geym, 3–2"]);
  assert.equal(rallyName({ ...r, ended: "match" }, makeT("az")), "Set, 3–2");
  assert.equal(rallyName({ ...r, ended: null }, makeT("ru")), "3–2");
  assert.equal(rallyName({ ...r, score: "" }, makeT("en")), "");
  assert.equal(rallyName(null, makeT("en")), "");
  assert.deepEqual([pointScore({ score: "GAME 0-[1]", ended: "game" }, makeT("az")), pointScore({ score: "SET [6]-4", ended: "set" }, makeT("ru")), pointScore({ score: "30-[40]", ended: null }, makeT("en"))], ["Geym, 0–1", "Сет, 6–4", "30–40"]);
});

test("the court comes from the game's own link", () => {
  assert.equal(courtOf({ replay: { page: "https://club.example/courts/court3?at=1" } }), "court3");
  assert.equal(courtOf({ replay: { page: "/courts/court12" } }), "court12");
  assert.equal(courtOf({ replay: {} }), null);
  assert.equal(courtOf(null), null);
});

test("Last rally again: the chosen one, else what the page was opened on, else the newest", () => {
  const rallies = touchedRallies(said(tap(30), tap(80)));
  const opened = { from: ms(70), to: ms(85) };
  const o = { chosen: null, opened, exact: false, rallies, oldest: null };
  assert.equal(rallyAgain({ ...o, chosen: rallies[0] })?.from, ms(5));
  assert.deepEqual(rallyAgain(o), { from: ms(55), to: ms(80), rally: rallies[1] });
  assert.deepEqual(rallyAgain({ ...o, exact: true }), { ...opened, rally: rallies[1] });
  assert.deepEqual(rallyAgain({ ...o, oldest: ms(60) }), { ...opened, rally: null }, "a rally whose beginning is not recorded any more");
  assert.deepEqual(rallyAgain({ ...o, rallies: [] }), { ...opened, rally: null });
  assert.equal(rallyAgain({ ...o, rallies: [], opened: null }), null);
});

test("the video of a touched point is as long as its rally, a camera's stays 10 + 10", () => {
  const t = [30, 42, 100].map(ms);
  assert.deepEqual(pointSpans([{ t: t[0], tap: true }, { t: t[1], tap: true }, { t: t[2] }], ms(0)), [[ms(5), ms(35)], [ms(20), ms(47)], [ms(90), ms(110)]]);
  assert.deepEqual(pointSpans([{ t: ms(8), tap: true }], ms(0)), [[ms(0), ms(13)]]);
  assert.deepEqual(allPoints([{ t: t[1], tap: true }, { t: t[0], tap: true }], ms(0)), [[ms(5), ms(47)]], "two that touch are one stretch, in whatever order they came");
});

const COURTS = [{ slug: "court1", name: "Court 1" }, { slug: "court2", name: "Kort 1" }, { slug: "court3", name: "Kort 2" }, { slug: "court4", name: "Kortlar" }];
const PC = [{ slug: "club-court", name: "Club court" }, { slug: "col", name: "col" }, { slug: "kort-1", name: "KORT 1" }, { slug: "kort-2", name: "Kort 2" }];
const now = (s: PcSaid) => Object.fromEntries(COURTS.map((c) => [c.slug, courtNow(s, c, COURTS, "court1")]));

test("nobody plays: free, and START leads to the court's own page", () => {
  const idle = now({ courts: PC, status: { phase: "saved" } });
  assert.deepEqual(idle.court2, { kind: "free", start: "court/kort-1" });
  assert.deepEqual(idle.court1, { kind: "free", start: "" }, "two courts nobody can tell apart: their list");
  assert.equal(idle.court4, null, "a court this computer does not have");
  assert.deepEqual(courtNow({ courts: [PC[0]], status: {} }, COURTS[0], COURTS, "court1"), { kind: "free", start: "court/club-court" });
});

test("one plays: until when, and the others of its computer wait for it", () => {
  const status = { phase: "recording", slug: "kort-2", now: GO, deadline: GO + 600, var_url: "https://club.example/courts/court3/live" };
  const s = now({ courts: PC, status });
  assert.deepEqual(s.court3, { kind: "plays", page: "court/kort-2", until: GO + 600 });
  assert.deepEqual(s.court2, { kind: "waits", until: GO + 600, game: "Kort 2" });
  assert.deepEqual(s.court1, { kind: "waits", until: GO + 600, game: "Kort 2" });
  assert.equal(s.court4, null);
  // the time is over and the last rally still goes on: no end is promised
  assert.deepEqual(now({ courts: PC, status: { ...status, now: GO + 620 } }).court3, { kind: "plays", page: "court/kort-2", until: null });
  // without an address it is the name, and without either the fallback
  assert.equal(now({ courts: PC, status: { ...status, var_url: null } }).court3?.kind, "plays");
  assert.deepEqual(now({ courts: PC, status: { ...status, slug: "col", var_url: null } }).court1, { kind: "plays", page: "court/col", until: GO + 600 });
});

test("a court website that names our courts is believed before any name", () => {
  const s = courtNow({ courts: [{ slug: "a", name: "Kort 2", var_court: "court4" }], status: {} }, COURTS[3], COURTS, "court1");
  assert.deepEqual(s, { kind: "free", start: "court/a" });
  assert.equal(hhmm(Date.UTC(2026, 11, 27, 13, 53) / 1000), "17:53");
});

const keys = (stands: boolean, model: boolean, o: EasyRow) => keysNow({ stands, model, ...o }).map((k) => `${placeOf(k, o)} ${k}`).join(", ");
const row = (stands: boolean, model = false, has3d = true) => keys(stands, model, { has3d });

test("while the picture stands four keys make room for the steps; Closer and Play never move", () => {
  assert.equal(row(false), "1 closer, 2 slow, 3 3d, 4 play, 5 save, 6 more");
  assert.equal(row(true), "1 closer, 2 back1, 3 frameback, 4 play, 5 frameon, 6 on1");
  assert.equal(row(false, false, false), "1 closer, 2 / span 2 slow, 4 play, 5 / span 2 save, 7 more", "no security camera, no 3D: no hole in the row");
  assert.equal(row(true, false, false), row(true), "the steps need no security camera");
  // its key is the only way to close the 3D
  assert.equal(row(true, true), row(false, true));
  assert.match(row(true, true), /3d/);
});

test("the court's own screen has one page: no More, and when the picture stands only the two keys beside Play change", () => {
  const all = { has3d: true, one: true, drawings: true };
  assert.equal(keys(false, false, all), "1 closer, 2 3d, 3 slow, 4 play, 5 save, 6 drawings, 7 pen");
  assert.equal(keys(true, false, all), "1 closer, 2 3d, 3 frameback, 4 play, 5 frameon, 6 drawings, 7 pen");
  assert.equal(keys(true, true, all), keys(true, false, all), "the 3D goes picture by picture too: its own key is in both rows");
  // nobody makes drawings there, or no security camera sees the court: no hole in the row
  assert.equal(keys(false, false, { ...all, drawings: false }), "1 closer, 2 3d, 3 slow, 4 play, 5 / span 2 save, 7 pen");
  assert.equal(keys(true, false, { ...all, drawings: false }), "1 closer, 2 3d, 3 frameback, 4 play, 5 / span 2 frameon, 7 pen");
  assert.equal(keys(false, false, { ...all, has3d: false }), "1 closer, 2 / span 2 slow, 4 play, 5 save, 6 drawings, 7 pen");
  assert.equal(keys(true, false, { ...all, has3d: false }), "1 closer, 2 / span 2 frameback, 4 play, 5 frameon, 6 drawings, 7 pen");
  // only the keys of this row are on the page, each once
  assert.equal(keysOf(all).join(), "closer,3d,slow,play,save,drawings,pen,frameback,frameon");
  assert.equal(keysOf({ has3d: false }).join(), "closer,slow,play,save,more,back1,frameback,frameon,on1");
});

test("the line under the pictures is the whole game", () => {
  const MIN = 60_000, began = GO * 1000, newest = began + 40 * MIN, line = (o: Partial<Parameters<typeof lineOf>[0]>) => {
    const l = lineOf({ game: { began, end: null }, oldest: null, newest, at: newest - 15_000, ...o });
    return [l.from, l.to].map((ms) => (ms - began) / MIN).join(" to ");
  };
  assert.equal(line({}), "0 to 40", "from START to now");
  assert.equal(line({ oldest: began + 10 * MIN }), "10 to 40", "what is deleted is not offered");
  assert.equal(line({ game: { began: newest - 20_000, end: null } }), "39 to 40", "a game that has just begun: a finger needs a minute");
  // a game that is over goes to its STOP (where nobody knows that, to a minute after its last point): behind it other people play
  const over = { began, end: began + 31 * MIN };
  assert.equal(line({ game: over, at: began + 12 * MIN }), "0 to 31");
  assert.equal(line({ game: { began, end: newest + 50_000 }, at: newest - MIN }), "0 to 40", "but no further than there are pictures");
  assert.deepEqual([endAfter(began), endAfter(null), endAfter(undefined)], [began + MIN, null, null]);
  // no game: the last hour, and for a picture that is older everything there is, so that it does not run along with the picture
  assert.equal(line({ game: null }), "-20 to 40");
  assert.equal(line({ game: null, oldest: began + 35 * MIN }), "35 to 40");
  for (const at of [-100, -60, -21]) assert.equal(line({ game: null, oldest: began - 200 * MIN, at: began + at * MIN }), "-200 to 40");
  assert.equal(line({ game: null, oldest: began - 200 * MIN, at: began - 20.25 * MIN }), "-20.25 to 40", "pulled to the very beginning it stays there, though the newest picture goes on");
  // the picture is always on it
  assert.equal(line({ at: began - 5 * MIN }), "-5 to 40");
  assert.equal(line({ game: over, at: began + 33 * MIN }), "0 to 33");
});

test("whose game the picture is in: the line begins and ends with it", () => {
  const S = 1000, hand = (began: number, over: boolean, end: number | null) => ({ began: began * S, over, end: end === null ? null : end * S }), marked = { began: 100 * S, end: 900 * S };
  const at = (s: number, ...o: [Parameters<typeof gameAt>[1], Parameters<typeof gameAt>[2]]) => { const g = gameAt(s * S, ...o); return g && [g.began / S, g.end === null ? "goes on" : g.end / S].join(", "); };
  assert.equal(at(5000, hand(4000, false, 4900), null), "4000, goes on");
  assert.equal(at(4500, hand(4000, true, 4900), null), "4000, 4900", "STOP was pressed while somebody watches: it keeps its beginning, and has an end");
  assert.equal(at(4900, hand(4000, true, 4900), null), "4000, 4900");
  assert.equal(at(5000, hand(4000, true, 4900), null), null, "the court after the game is nobody's game");
  assert.equal(at(4500, hand(4000, true, null), null), null, "without a point, and nobody says when it was stopped");
  assert.equal(at(3000, hand(4000, false, null), null), null, "an older moment while the next game is on: not that game's beginning");
  assert.equal(at(500, hand(4000, false, null), marked), "100, 900", "the line cameras knew that one");
  assert.equal(at(4500, hand(4000, false, null), marked), "4000, goes on", "a game without line cameras after one with them");
  assert.equal(at(2000, hand(4000, false, null), marked), null, "just before START, a game of this morning is not the one on the court");
  assert.equal(at(500, null, marked), "100, goes on", "the court computer does not answer");
  assert.equal(at(4000, null, marked), "100, goes on", "its last mark is not long ago");
  assert.equal(at(4600, null, marked), null, "but yesterday's game does not go on");
  assert.equal(at(500, null, null), null);
});

test("on the line every moment has its place, and the last minutes have the most room", () => {
  const MIN = 60_000, hour = { from: 0, to: 60 * MIN }, now = scaleOf(hour, true), over = scaleOf(hour, false);
  for (const s of [now, over, scaleOf({ from: 0, to: MIN }, true)]) for (const ms of [0, 7_000, 30_000, 59_000, MIN]) assert.ok(Math.abs(s.moment(s.place(ms)) - ms) < 1, `${ms}`);
  assert.deepEqual([now.place(0), now.place(60 * MIN), now.moment(0), now.moment(1), now.moment(1.3), now.moment(-2), now.place(70 * MIN)], [0, 1, 0, 60 * MIN, 60 * MIN, 0, 1]);
  assert.ok(Math.abs(now.place(59 * MIN) - 7 / 8) < 1e-9, "the last minute: an eighth");
  assert.equal(over.place(30 * MIN), 0.5, "a game that is over: a straight line");
  assert.equal(scaleOf({ from: 0, to: 6 * MIN }, true).place(3 * MIN), 0.5, "and a short one too");
  // (the 440 points it has on the court's screen: a rally of twenty seconds, three minutes ago, in a game of an hour and a half)
  const long = scaleOf({ from: 0, to: 90 * MIN }, true), wide = 440 * (long.place(87 * MIN + 20_000) - long.place(87 * MIN));
  assert.ok(wide > 4, `${wide}`);
});

test("a picture key: a touch is one step, a held one goes on eight times a second, and its click is not one more", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const hold = new Hold();
  let n = 0;
  const step = () => void n++;
  const click = () => { hold.stop(); if (hold.counts()) step(); };
  hold.start(step);
  t.mock.timers.tick(HOLD_AFTER_MS - 1);
  click();
  assert.equal(n, 1, "a slow finger");
  t.mock.timers.tick(5000);
  assert.equal(n, 1, "let go is let go");
  hold.start(step);
  t.mock.timers.tick(HOLD_AFTER_MS);
  assert.equal(n, 2);
  for (let i = 0; i < 8; i++) t.mock.timers.tick(HOLD_EVERY_MS);
  assert.equal(n, 10, "eight in a second");
  click();
  assert.equal(n, 10);
  click();
  assert.equal(n, 11, "the keyboard's click after it");
  // the row changed under the finger (the picture plays again), or the page went: no click comes
  hold.start(step);
  hold.stop();
  t.mock.timers.tick(5000);
  assert.equal(n, 11);
});

/** The page's first script in a made-up browser: what the cookie is after it, and whether the page is asked for again. */
function early(o: { kept: string | null; cookie?: string; path?: string; takes?: boolean }) {
  let jar = o.cookie ? `${SCREEN_COOKIE}=${o.cookie}` : "", again = 0;
  const document = {
    documentElement: { style: {} },
    get cookie() { return jar; },
    set cookie(v: string) { if (o.takes !== false) jar = v.split(";")[0]; },
  };
  vm.runInNewContext(SCREEN_SCRIPT, { document, localStorage: { getItem: (k: string) => (k === SCREEN_KEY ? o.kept : null) }, location: { pathname: o.path ?? "/courts/court3", reload: () => again++ } });
  return [jar.replace(`${SCREEN_COOKIE}=`, ""), again];
}

test("the browser's word becomes the cookie, and the page is asked for once more, once", () => {
  assert.deepEqual(early({ kept: "kort-2" }), ["kort-2", 1]);
  assert.deepEqual(early({ kept: "kort-2", cookie: "kort-2" }), ["kort-2", 0]);
  assert.deepEqual(early({ kept: null }), ["", 0]);
  assert.deepEqual(early({ kept: null, cookie: "kort-2" }), ["", 1], "no court's screen any more");
  assert.deepEqual(early({ kept: "kort-2", path: "/share/abc" }), ["kort-2", 0], "a page that looks the same for everybody");
  assert.deepEqual(early({ kept: "kort-2", takes: false }), ["", 0], "a browser that keeps no cookies: never round and round");
  assert.deepEqual(early({ kept: "x; path=/evil" }), ["", 0]);
  assert.equal(screenSlug("kort-2"), "kort-2");
  assert.equal(screenSlug("../x"), null);
});

test("a camera that sends no more: what was deleted since is not offered, though its finished playlist still names it", () => {
  // three pieces of 10 s, a hole of 20 s before the last one; its clock is 1 s behind the court's
  const piece = (at: number, start: number) => ({ programDateTime: ms(at), duration: 10, start });
  const fragments = [piece(0, 0), piece(10, 10), piece(40, 20)];
  const p = Object.assign(Object.create(CameraPlayer.prototype), { engine: "hls", offsetMs: 1000, oldest: null, rangesCache: null, keptCache: null, hls: { levels: [{ details: { fragments } }] } }) as CameraPlayer;
  assert.deepEqual(p.ranges(), [[ms(1), ms(21)], [ms(41), ms(51)]]);
  assert.equal(p.timeAt(ms(5)), 4);
  p.setOldest(ms(11));
  assert.deepEqual(p.ranges(), [[ms(11), ms(21)], [ms(41), ms(51)]]);
  assert.equal(p.timeAt(ms(5)), null, "deleted");
  assert.equal(p.timeAt(ms(5), true), 10, "the next moment there is");
  assert.equal(p.wallAt(4), ms(5), "the picture that is still on the screen keeps its time");
  assert.equal(p.liveEdge(), ms(51));
  p.setOldest(null);
  assert.equal(p.ranges().length, 2);
  assert.equal(p.timeAt(ms(5)), 4);
});

test("a review stays in the recording its mark is in", () => {
  const two: [number, number][] = [[ms(0), ms(100)], [ms(700), ms(900)]];
  assert.deepEqual(reviewSpan(ms(50), two, 200), [ms(48), ms(51)], "two seconds before the mark to one after it");
  assert.deepEqual(reviewSpan(ms(100), two, 200), [ms(98), ms(100) - 200], "the last ball of a game: not on into the next one");
  assert.deepEqual(reviewSpan(ms(700), two, 200), [ms(700), ms(701)], "the first one: not back into the pause");
  assert.deepEqual(reviewSpan(ms(100), [...two, [ms(0), ms(400)]], 200), [ms(98), ms(101)], "a camera that records on has what follows");
  assert.deepEqual(reviewSpan(ms(100), [], 200), [ms(98), ms(101)], "its list is not here yet");
});

test("a replay page that stood at the end of the game before goes on with the new one, and an empty place is no place", () => {
  const cam = (path: string, group = "detector") => ({ path, label: path, fps: 60, group }) as CameraConfig;
  const a = cam("k-cam1"), b = cam("k-local"), north = cam("k-north", "var");
  const now = (from: number, until: number, ended = false) => ({ segments: 3, ended, until: ms(until), ranges: [[ms(-3000), ms(-2000)], [ms(from), ms(until)]] as [number, number][] });
  const stood = ms(-2000);
  assert.deepEqual(goesOnAt([a, b], { [a.path]: now(20, 60), [b.path]: now(22, 58) }, 10, stood), { at: ms(48), anew: true }, "ten seconds before the newest moment both have");
  assert.deepEqual(goesOnAt([a, b], { [a.path]: now(20, 27), [b.path]: now(22, 26) }, 10, stood), { at: ms(22), anew: true }, "the new game is five seconds old: from the first picture both have, not in the pause before it");
  assert.deepEqual(goesOnAt([a, b], { [a.path]: now(20, 24), [b.path]: now(26, 27) }, 10, stood), { at: ms(24), anew: true }, "the second one has only just begun: never past what the first has");
  assert.equal(goesOnAt([a], {}, 10, stood), null);
  // a security camera records all day: that is no new game, and with one its moment is the line cameras'
  const day = { segments: 3, ended: false, until: ms(60), ranges: [[ms(-9000), ms(-2500)]] as [number, number][] }, all = { ...day, ranges: [[ms(-9000), ms(60)]] as [number, number][] };
  assert.equal(goesOnAt([north], { [north.path]: day }, 10, stood), null, "it has nothing newer than the picture on screen");
  assert.deepEqual(goesOnAt([north, a], { [north.path]: { ...day, ranges: [[ms(-9000), ms(-2500)], [ms(-1000), ms(60)]] }, [a.path]: now(20, 27) }, 10, stood)?.at, ms(20), "from the new game's first picture");
  // what comes next was only late (a stream that hung, a list not read again yet): on from the picture on screen, not at the newest one
  assert.deepEqual(goesOnAt([north], { [north.path]: all }, 10, stood), { at: stood + 100, anew: false });
  assert.equal(goesOnAt([a], { [a.path]: { ...now(20, 60), ranges: [[ms(-3000), stood + 300]] } }, 10, stood), null, "its own last pictures are not what comes next");
  // both security cameras off: they keep their places while nobody has a picture, and lose them to the cameras of the game
  const none = { segments: 0 }, some = { segments: 1 };
  assert.deepEqual([north, a].map((c) => isHere(c, { [north.path]: none, [a.path]: none })), [true, false]);
  assert.deepEqual([north, a].map((c) => isHere(c, { [north.path]: none, [a.path]: some })), [false, true]);
});

// The rules behind drawings that go on while the picture plays (lib/scene-shelf.ts), by themselves, a second, no site and no browser.
// From var-replay run  pnpm exec tsx scripts/checks/scene-shelf-check.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { comesTo, endOf, endsThere, forThem, onWay, Patience, SILENT_MS, showing, toAsk, WAIT_MS, waits, type Stretch } from "../../lib/scene-shelf";

test("a tap where nothing is: this moment is asked for and the picture waits, then goes on with the first piece", () => {
  assert.equal(toAsk([], 100, true), 100);
  assert.equal(waits([], 100, 1, false), false, "nobody is making anything");
  const s: Stretch = { t0: 99.4, t1: 99.4, until: 123.4, empty: true };
  assert.equal(toAsk([s], 100.1, true), null, "not asked for twice");
  assert.equal(waits([s], 100.1, 1, false), true);
  Object.assign(s, { t1: 102.4, more: true, empty: false });
  assert.equal(waits([s], 100.1, 1, true), false);
  assert.equal(waits([s], 100.1, 2, true), true, "at 2x the second piece too");
  assert.equal(waits([{ ...s, t1: 105.4 }], 100.1, 2, true), false);
});

test("the next stretch is asked for before this one ends, once, and taken over inside the seconds both have", () => {
  const a: Stretch = { t0: 100, t1: 124 };
  assert.equal(toAsk([a], 105, true), null);
  assert.equal(toAsk([a], 105, true, 2), 123.1);
  assert.equal(toAsk([a], 114, true), 123.1);
  assert.equal(toAsk([a], 114, false), null, "a picture that stands needs nothing more");
  const b: Stretch = { t0: 122.5, t1: 122.5, until: 146.5, empty: true };
  assert.equal(toAsk([a, b], 114, true), null);
  Object.assign(b, { t1: 146.5, empty: false });
  assert.equal(showing([a, b], 123, a), a);
  assert.equal(showing([a, b], 123.7, a), b);
  assert.equal(waits([a, b], 123.95, 1, false), false);
});

test("a rally that was made before the tap is part of the way", () => {
  const all: Stretch[] = [{ t0: 100, t1: 108 }, { t0: 106.5, t1: 130 }];
  assert.equal(toAsk(all, 104, true), null);
  assert.equal(waits(all, 107.9, 1, false), false);
});

test("it waits only for what is coming", () => {
  const a: Stretch = { t0: 100, t1: 110, more: true, until: 120 };
  assert.equal(waits([a], 109.9, 1, false), true);
  assert.equal(waits([a], 109, 1, false), false);
  assert.equal(waits([{ ...a, more: false }], 109.9, 1, false), false, "nothing more is made: the picture plays on");
  assert.equal(waits([{ ...a, until: 110 }], 109.9, 1, false), false, "only seconds before it are still made");
});

test("a jump far behind what is being made is asked for by itself", () => {
  const a: Stretch = { t0: 100, t1: 103, more: true, until: 124 };
  assert.equal(toAsk([a], 107, true), null);
  assert.equal(toAsk([a], 118, true), 118);
  assert.equal(toAsk([a], 90, true), 90);
});

/** A picture that plays from `from` on, and a court computer that makes what the page asks for, one 3D after the other (`first` s for the first three
 *  seconds of one, `next` s for every further stretch, `warmUp` s once; `dies`: after so many stretches nothing more is heard of it). As the page does it:
 *  what is missing is asked for about four times a second, and ten times a second the picture is held, or goes on. */
function play({ from = 100, first = 2, next = 3, s = 60, rate = 1, dies = Infinity, warmUp = 0 }) {
  type Made = Stretch & { at: number; made: number; heard: number };
  let all: Made[] = [], job: Made | undefined, doneAt = 0, t = from, before = from, held = -1;
  const patience = new Patience(), asked: number[] = [], stood: { at: number; s: number }[] = [], bare: number[] = [];
  const onItsWay = (x: Made) => !!(x.more || x.empty);
  for (let ms = 1000; ms < 1000 + s * 1000; ms += 100) {
    if (ms % 300 === 100) {
      const ran = t >= before - 1.5 && t <= before + 1.5 + 0.3 * rate;
      before = t;
      all = all.filter((x) => !onItsWay(x) || onWay(all, x, t));
      const at = toAsk(all, t, true, rate, ran);
      if (at !== null) { asked.push(at); all.push({ at, t0: at - 0.6, t1: at - 0.6, until: at + 23.4, empty: true, made: 0, heard: ms }); }
    }
    // (the court computer: the first seconds of every 3D before the further ones of any)
    if (!job || !all.includes(job)) {
      const todo = all.filter(onItsWay);
      job = todo.find((x) => x.empty) ?? todo[0];
      if (job) doneAt = ms + 1000 * (job.empty ? first + (job.at === from ? warmUp : 0) : next);
    }
    if (job && ms >= doneAt && job.made < dies) {
      job.t1 = job.at + [2.4, 5.4, 11.4, 17.4, 23.4][job.made++];
      Object.assign(job, { empty: false, more: job.made < 5 });
      job = undefined;
    }
    for (const x of all) if (x.made < dies) x.heard = ms;      // (it says every few seconds that it is at work)
    const shows = !!showing(all, t), heard = Math.max(0, ...all.filter(onItsWay).map((x) => x.heard));
    if (patience.holds(waits(all, t, rate, patience.waiting), shows, heard, ms)) {
      if (held < 0) held = stood.push({ at: t, s: 0 }) - 1;
      stood[held].s += 0.1;
    } else {
      if (!shows) bare.push(t);
      t += 0.1 * rate;
      held = -1;
    }
  }
  return { asked, stood, bare, t };
}
const inARow = (asked: number[]) => asked.slice(1).every((at, i) => at - asked[i] > 20);

test("the evening of 1 January: the first 3D after START takes 17 s. The picture waits for it, and there is one 3D of these seconds, not three", () => {
  const { asked, stood, bare, t } = play({ first: 2, warmUp: 15, next: 3.5 });
  assert.equal(stood[0].at, 100, "it stands where the 3D was tapped");
  assert.ok(Math.abs(stood[0].s - 17) < 0.2, `until the first seconds are there: ${stood[0].s}`);
  assert.deepEqual(bare, [], "and nothing is played without its 3D");
  assert.ok(asked[0] === 100 && inARow(asked), `${asked}`);
  assert.ok(t > 100 + 60 - 17 - 8, `and it plays: ${t}`);
});

test("made as fast as it mostly is, it waits once, and then nobody sees it wait", () => {
  const { asked, stood, bare } = play({ first: 1.8, next: 2.3, s: 90 });
  assert.deepEqual(bare, []);
  assert.ok(stood[0].s <= 2 && stood.slice(1).every((x) => x.s <= 1.5), JSON.stringify(stood));
  assert.ok(inARow(asked), `${asked}`);
});

test("slower than the picture: it waits in the middle too, and plays nothing without its 3D", () => {
  const { asked, stood, bare } = play({ first: 2, next: 7, s: 90 });
  assert.deepEqual(bare, []);
  assert.ok(stood.length > 3 && stood.every((x) => x.s < 15), JSON.stringify(stood));
  assert.ok(inARow(asked), `${asked}`);
});

test("longer than thirty seconds: the picture plays on, no second 3D is asked for, and where the first one catches up they go on together", () => {
  const { asked, stood, bare } = play({ first: 2, warmUp: 33, next: 2, s: 75 });
  assert.ok(Math.abs(stood[0].s - WAIT_MS / 1000) < 0.2, `${stood[0].s}`);
  assert.ok(bare.length > 0 && bare.at(-1)! < 123, `it was there at ${bare.at(-1)}`);
  assert.ok(inARow(asked), `${asked}`);
});

test("a court computer that says nothing any more holds nobody for long", () => {
  const never = play({ dies: 0, s: 20 }), soon = play({ dies: 2, s: 20 });
  assert.ok(Math.abs(never.stood[0].s - SILENT_MS / 1000) < 0.2, JSON.stringify(never.stood));
  assert.ok(soon.stood.every((x) => x.s < SILENT_MS / 1000 + 0.2), JSON.stringify(soon.stood));
  assert.ok(never.t > 111 && soon.t > 108, `it played on: ${never.t}, ${soon.t}`);
});

test("a 3D that could not be made, and a hole in the recording: nothing is on its way, and nothing waits", () => {
  const p = new Patience(), a: Stretch = { t0: 100, t1: 110, more: true, until: 123 };
  assert.equal(p.holds(waits([a], 109.9, 1, false), true, 1000, 1000), true);
  Object.assign(a, { more: false });
  assert.equal(p.holds(waits([a], 109.9, 1, true), true, 1100, 1100), false, "the recording ends there");
  assert.equal(p.holds(waits([], 110.2, 1, false), false, 1200, 1200), false);
  assert.equal(toAsk([a], 110.2, true, 1, true), 110.2, "behind it is asked anew");
});

test("patience begins anew with a tap, with Play, and with every 3D that came", () => {
  const p = new Patience(), up = 1000 + WAIT_MS;
  for (let ms = 1000; ms < up; ms += 100) assert.equal(p.holds(true, false, ms, ms), true);
  assert.equal(p.holds(true, false, up, up), false);
  assert.equal(p.holds(true, false, up + 100, up + 100), false, "not again in the same place");
  assert.equal(p.holds(false, false, up + 200, up + 200), false);
  assert.equal(p.holds(true, false, up + 300, up + 300), false, "nor a little later, while nothing has come");
  p.again();
  assert.equal(p.holds(true, false, up + 400, up + 400), true, "a tap");
  for (let ms = up + 500; ms < 2 * up + 1000; ms += 100) p.holds(true, false, ms, ms);
  assert.equal(p.holds(true, false, 2 * up + 1000, 2 * up + 1000), false);
  assert.equal(p.holds(true, false, 2 * up + 3000, 2 * up + 3000), true, "it stood, and plays again");
  for (let ms = 2 * up + 3100; ms < 3 * up + 4000; ms += 100) p.holds(true, false, ms, ms);
  p.holds(false, true, 3 * up + 4000, 3 * up + 4000);
  assert.equal(p.holds(true, true, 3 * up + 4100, 3 * up + 4100), true, "its 3D has come");
});

test("what is made for a place the picture has left is let go, what takes over from this one is not", () => {
  const a: Stretch = { t0: 100, t1: 124 }, next: Stretch = { t0: 122.5, t1: 122.5, until: 146, empty: true };
  assert.equal(onWay([a, next], next, 105), true);
  assert.equal(onWay([a, next], next, 90), false, "ten seconds back, and another one is made there");
  assert.equal(onWay([next], next, 105), false);
  const slow: Stretch = { t0: 100, t1: 103, more: true, until: 123 };
  assert.equal(onWay([slow], slow, 118), true, "the picture ran ahead of it");
  assert.equal(toAsk([slow], 118, true, 1, true), 122.1, "and the next one begins where it ends");
  assert.equal(onWay([slow], slow, 124), false, "behind its end it is for nobody");
  assert.ok(comesTo(slow, 122.9) && !comesTo(slow, 123.1) && endOf(slow) === 123);
});

test("a standing picture put back while its 3D grows: what is made for that place is on its way, and the picture waits for it", () => {
  // tapped at 100: [99, 102] is there, then [102, 105], then [96, 99], and the court computer says so
  const s: Stretch = { t0: 99, t1: 102, more: true, until: 120, from: 96 };
  assert.equal(showing([s], 98), undefined, "nothing of it is there");
  assert.ok(comesTo(s, 98) && onWay([s], s, 98), "but it comes");
  assert.equal(toAsk([s], 98, false), null, "and is not asked for again and again");
  assert.equal(waits([s], 98, 1, false), true, "Play waits for it");
  assert.equal(comesTo(s, 95.9), false, "another place further back is a question of its own");
  assert.equal(toAsk([s], 95.9, false), 95.9);
  // those seconds could not be made (a hole in one camera), or a late camera has not sent yet what comes first: it says that too
  const not: Stretch = { ...s, from: 99 };
  assert.equal(comesTo(not, 98) || waits([not], 98, 1, false), false, "then nobody waits for them");
  assert.equal(toAsk([not], 98, false), 98, "and that place is asked for anew");
  Object.assign(s, { t0: 96, t1: 105 });
  assert.equal(showing([s], 98), s);
  const never: Stretch = { t0: 99, t1: 120, more: false, from: 97.9 };
  assert.equal(comesTo(never, 98), false, "it ended, and those seconds did not come: nothing is on its way");
  assert.equal(waits([never], 98, 1, false), false);
});

test("one 3D takes over from another with seconds that are still to come: it is asked for once, not four times a second", () => {
  // the rally's own 3D ends at 95; somebody tapped at 100, and went back into the rally, which plays towards that
  const rally: Stretch = { t0: 60, t1: 95 }, tap: Stretch = { t0: 99, t1: 102, more: true, until: 120, from: 94 };
  assert.ok(onWay([rally, tap], tap, 90), "what is asked about is not let go");
  assert.equal(toAsk([rally, tap], 90, true), null, "and the same seconds are not asked for again");
  assert.equal(waits([rally, tap], 90, 1, false), false, "the picture plays on until there");
  assert.equal(waits([rally, tap], 94.9, 1, false), true, "and waits for them at the end");
  const other: Stretch = { ...tap, from: 99 };
  assert.ok(!onWay([rally, other], other, 90) && toAsk([rally, other], 90, true) !== null, "one that does not reach back to it is no answer");
});

test("somebody begins to wait: what is being made for nobody is theirs when it comes here soon, and everything else is let go", () => {
  const made: Stretch = { t0: 100, t1: 108, more: true, until: 123 };
  assert.equal(forThem(made, 110, false), true, "two seconds from now: asking anew would take longer");
  assert.equal(forThem(made, 120, false), false, "twelve seconds away: made anew from here it is there sooner");
  assert.equal(forThem(made, 104, true), false, "it shows this moment already: what comes after it is asked for anew, for somebody who waits");
  assert.equal(forThem({ t0: 109.4, t1: 109.4, until: 133, empty: true }, 110, false), true, "nothing of it is there yet, but it begins here");
  // (asked for by the page itself, and not begun, for a late camera or because a game is on: what the picture has left since would be made first)
  const wish: Stretch = { t0: 109.4, t1: 109.4, until: 133, empty: true };
  assert.deepEqual([111.3, 111.5, 114].map((t) => forThem(wish, t, false, false)), [true, false, false]);
  assert.equal(forThem(wish, 114, false, true), true, "begun: it is sooner here than a new one");
  assert.equal(forThem(made, 95, false), false);
});

test("a moment is a whole tenth, and half a tenth beside a 3D is no gap", () => {
  // (tapped while the picture played, 1.4 s watched, and two seconds back: exactly at the first picture of the 3D, which lies a hair behind the tenth)
  const s: Stretch = { t0: 99.404, t1: 102.4, more: true, until: 123.4, from: 99.4 };
  assert.equal(showing([s], 99.4), s);
  assert.equal(waits([s], 99.4, 1, false), false);
  assert.equal(comesTo({ ...s, from: 99.41 }, 99.4), true);
  assert.equal(showing([{ t0: 80, t1: 99.3 }], 99.4), undefined, "a whole tenth is one");
});

test("at double speed a 3D that begins where the other one ends is there: nobody waits for the rest of it", () => {
  // (the first one was cut off by a hole of the north camera 3.6 s after the tap, and its seconds before the tap are still being made)
  const one: Stretch = { t0: 99, t1: 103.6, more: true, until: 103.6, from: 96 }, two: Stretch = { t0: 103.5, t1: 109.5, more: true, until: 127, from: 103.5 };
  assert.equal(waits([one, two], 102.2, 2, true), false);
  assert.equal(waits([one, { ...two, t1: 104.5 }], 102.2, 2, true), true, "too little of it yet");
  assert.equal(showing([one, two], 103.5, one), two);
});

test("what answers the question for the next seconds makes the way longer, or says that it ends there: the same is never asked again at the next look", () => {
  let same = 0;
  for (let e = 0; e < 100; e++) for (let d = -100; d <= 60; d++) {
    const one: Stretch = { t0: 100, t1: 124 + e / 100 }, t = one.t1 - 5, tenth = (x: number | null) => x === null ? null : Math.round(x * 10) / 10;
    const at = tenth(toAsk([one], t, true))!, two: Stretch = { t0: at - 0.6, t1: one.t1 + d / 100 };
    if (tenth(toAsk([one, two], t, true)) !== at) continue;
    same++;
    assert.ok(endsThere(two.t1, at), `a 3D until ${one.t1}, and the next one until ${two.t1}`);
  }
  assert.ok(same > 9000, `${same} of 16,100`);
});

// The rules behind drawings that go on while the picture plays (lib/scene-shelf.ts), by themselves, a second, no site and no browser.
// From var-replay run  pnpm exec tsx scripts/checks/scene-shelf-check.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { showing, toAsk, waits, type Stretch } from "../../lib/scene-shelf";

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

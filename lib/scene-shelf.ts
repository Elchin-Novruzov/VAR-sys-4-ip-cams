/** The 3Ds of a court that are on this page, each a stretch of seconds, and the picture that runs through them (29 December 2026, the founder: "it
 *  should start drawing without stopping and loading again"). Which one shows the moment, how far one gets without a hole, what has to be asked for
 *  so that the next is here before this one ends, and when the picture waits. Seconds on the recordings' clock. No page and no network in here. */
export type Stretch = {
  t0: number; t1: number;
  /** more seconds are still being made; it will be as long as `until` */
  more?: boolean; until?: number;
  /** asked for, and nothing of it here yet */
  empty?: boolean;
};

/** The next stretch is asked for so long before the last one ends (at 2x twice as long). */
export const AHEAD_S = 11;
/** It begins so long before the other's end: the change is made inside the seconds both have. */
const LAP_S = 0.9;
/** A picture that waited goes on when so much lies in front of it: at 1x the next piece comes in less, at 2x it plays as fast as they are made. */
const readyS = (rate: number) => (rate > 1 ? 4 : 1.2 * rate);
/** A place this far behind what is made at this moment is asked for by itself: that comes sooner. */
const SOON_S = 5.5;

const here = (s: Stretch, t: number) => !s.empty && s.t0 <= t && t <= s.t1;
export const endOf = (s: Stretch) => (s.more || s.empty ? Math.max(s.t1, s.until ?? s.t1) : s.t1);

/** The one that shows this moment. The one on the screen stays until just before its end, then the one that goes on longest. */
export function showing<S extends Stretch>(all: S[], t: number, now?: S | null): S | undefined {
  const can = all.filter((s) => here(s, t));
  if (now && can.includes(now) && t < now.t1 - 0.4) return now;
  return can.sort((a, b) => b.t1 - a.t1)[0];
}

function run(all: Stretch[], from: number, end: (s: Stretch) => number) {
  for (let far = from; ; ) {
    const next = Math.max(...all.filter((s) => s.t0 <= far - 0.3 && end(s) > far + 0.3).map(end), -Infinity);
    if (next === -Infinity) return far;
    far = next;
  }
}

/** The moment to ask for now, or null. Nothing shows this one: this one; the picture plays towards the last seconds there are or will be: just
 *  before those. */
export function toAsk(all: Stretch[], t: number, playing: boolean, rate = 1): number | null {
  const first = all.find((s) => here(s, t)) ?? all.find((s) => s.t0 <= t && t <= Math.min(endOf(s), s.t1 + SOON_S));
  if (!first) return t;
  if (!playing) return null;
  const end = run(all, endOf(first), endOf);
  return end - t < AHEAD_S * Math.max(1, rate) ? end - LAP_S : null;
}

/** Does the picture stand still until its next seconds are here? Only while they are on their way. */
export function waits(all: Stretch[], t: number, rate: number, waiting: boolean): boolean {
  const first = all.find((s) => here(s, t));
  const far = first ? run(all.filter((s) => !s.empty), first.t1, (s) => s.t1) : t;
  if (first && far - t >= (waiting ? readyS(rate) : 0.2)) return false;
  return all.some((s) => s.t0 <= far && endOf(s) > far + 0.3 && far <= s.t1 + SOON_S);
}

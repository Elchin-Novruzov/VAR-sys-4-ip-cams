/** The 3Ds of a court that are on this page, each a stretch of seconds, and the picture that runs through them (29 December 2026, the founder: "it
 *  should start drawing without stopping and loading again"). Which one shows the moment, how far one gets without a hole, what has to be asked for
 *  so that the next is here before this one ends, when the picture waits, and how long. Seconds on the recordings' clock. No page and no network in
 *  here. */
export type Stretch = {
  t0: number; t1: number;
  /** more seconds are still being made; it will be as long as `until` */
  more?: boolean; until?: number;
  /** asked for, and nothing of it here yet */
  empty?: boolean;
  /** from here on it is there soon, also where that lies before all that is here: the seconds before a tap are made after the ones behind it. The court computer
   *  says it in every answer, and moves it when they cannot be made, or not yet (2 January 2027: "there is no 3D here", a second before it came) */
  from?: number;
};

/** The next stretch is asked for so long before the last one ends (at 2x twice as long). */
export const AHEAD_S = 11;
/** It begins so long before the other's end: the change is made inside the seconds both have. */
const LAP_S = 0.9;
/** A picture that waited goes on when so much lies in front of it: at 1x the next piece comes in less, at 2x it plays as fast as they are made. */
const readyS = (rate: number) => (rate > 1 ? 4 : 1.2 * rate);
/** A place this far behind what is made at this moment is asked for by itself: that comes sooner. */
const SOON_S = 5.5;
/** A picture waits at most this long for its drawings or its 3D (it was ten seconds, and the first 3D after START takes 17: the picture played on,
 *  past everything that was made for it), and this long for a court computer that says nothing: it answers every five seconds while it works. */
export const WAIT_MS = 30_000;
export const SILENT_MS = 8_000;

/** The first seconds of a 3D show a moment that lies so far behind its beginning, with one second more after it (PLAY_WINDOW and COVER in court_web/quick3d.py). */
const FIRST_S = 2;
/** A moment is asked for in whole tenths of a second, and a 3D's own pictures lie a hair beside those: half a tenth is no gap. */
const TENTH_S = 0.05;
/** So little more is not counted as more. */
const LITTLE_S = 0.3;

const here = (s: Stretch, t: number) => !s.empty && s.t0 - TENTH_S <= t && t <= s.t1 + TENTH_S;
export const endOf = (s: Stretch) => (s.more || s.empty ? Math.max(s.t1, s.until ?? s.t1) : s.t1);
const startOf = (s: Stretch) => (s.more && s.from !== undefined ? Math.min(s.t0, s.from) : s.t0);
/** It shows this moment, or will. */
export const comesTo = (s: Stretch, t: number) => startOf(s) - TENTH_S <= t && t <= endOf(s) + TENTH_S;

/** The one that shows this moment. The one on the screen stays until just before its end, then the one that goes on longest. */
export function showing<S extends Stretch>(all: S[], t: number, now?: S | null): S | undefined {
  const can = all.filter((s) => here(s, t));
  if (now && can.includes(now) && t < now.t1 - 0.4) return now;
  return can.sort((a, b) => b.t1 - a.t1)[0];
}

/** How far the seconds go without a hole. `end`: endOf, also those on their way; or only what is here (that one may begin right where the other ends). */
function run(all: Stretch[], from: number, end: (s: Stretch) => number) {
  for (let far = from; ; ) {
    const next = Math.max(...all.filter((s) => (end === endOf ? startOf(s) + LITTLE_S : s.t0) <= far && end(s) > far + LITTLE_S).map(end), -Infinity);
    if (next === -Infinity) return far;
    far = next;
  }
}

/** The moment to ask for now, or null. Nothing shows this one: this one; the picture plays towards the last seconds there are or will be: just
 *  before those. `ran`: nobody put the picture here, it played up to here and its 3D did not keep up: what is being made for it comes to this place too,
 *  and another one from here on would only hold that up (1 January 2027: three of the same seconds, in turn, and none kept up). */
export function toAsk(all: Stretch[], t: number, playing: boolean, rate = 1, ran = false): number | null {
  const first = all.find((s) => here(s, t)) ?? all.find((s) => comesTo(s, t) && (ran || t <= s.t1 + SOON_S));
  if (!first) return t;
  if (!playing) return null;
  const end = run(all, endOf(first), endOf);
  return end - t < AHEAD_S * Math.max(1, rate) ? end - LAP_S : null;
}

/** The next seconds were asked for at `asked` (toAsk), and what came ends here (t1): is there nothing behind it? Whatever does not make the way longer is such an end, else the same
 *  would be asked for again at every look. */
export const endsThere = (t1: number, asked: number) => t1 < asked + LAP_S + LITTLE_S + TENTH_S + 0.01;

/** Somebody begins to wait at this moment (`there`: something shows it already). Is this one, which is being made for nobody so far, what they wait for? Only when it comes here soon;
 *  while nothing of it is begun only when its first seconds do: the picture has played on since it was asked for, and what it has left would be made before this moment.
 *  Everything else is let go: what is needed of it is asked for anew, for somebody who waits, and that goes before all that is made ahead. */
export const forThem = (s: Stretch, t: number, there: boolean, begun = true) => !there && comesTo(s, t) && t <= s.t1 + (begun ? SOON_S : FIRST_S);

/** Is what is being made still for this picture? It comes to this moment, or takes over from what does. (Anything else is asked about no more: the court
 *  computer then lets it go for what somebody waits for.) */
export function onWay(all: Stretch[], s: Stretch, t: number): boolean {
  if (comesTo(s, t)) return true;
  const rest = all.filter((x) => x !== s), first = rest.find((x) => comesTo(x, t));
  return !!first && endOf(s) > t && startOf(s) <= run(rest, endOf(first), endOf);
}

/** Does the picture stand still until its next seconds are here? Only while they are on their way. */
export function waits(all: Stretch[], t: number, rate: number, waiting: boolean): boolean {
  const first = all.find((s) => here(s, t));
  const far = first ? run(all.filter((s) => !s.empty), first.t1, (s) => s.t1) : t;
  if (first && far - t >= (waiting ? readyS(rate) : 0.2)) return false;
  return all.some((s) => startOf(s) <= far && endOf(s) > far + LITTLE_S && far <= s.t1 + SOON_S);
}

/** How long a picture that wants to play lets itself be held (asked ten times a second, in ms). */
export class Patience {
  private since = 0;
  private over = false;
  private asked = -Infinity;
  get waiting() {
    return this.since > 0 && !this.over;
  }
  /** The picture was put somewhere else, or somebody asks anew. */
  again() {
    this.since = 0;
    this.over = false;
  }
  /** `waits`: what it needs is on its way; `shows`: it has what it needs; `heard`: when the court computer last said something about it. */
  holds(waits: boolean, shows: boolean, heard: number, now: number): boolean {
    // (not asked for a while: it stood, and somebody has pressed Play)
    if (now - this.asked > 1000) this.again();
    this.asked = now;
    if (!waits) {
      if (shows) this.again();
      return false;
    }
    this.since ||= now;
    if (now - this.since >= WAIT_MS) this.over = true;
    return !this.over && now - heard < SILENT_MS;
  }
}

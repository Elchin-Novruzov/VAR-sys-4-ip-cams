/** From when to when there are pictures: [from, to] pairs in order, none touching the next.
 *
 *  A camera's film in a saved clip holds only what that camera recorded (lib/clip-film.ts): around a hole of its own it
 *  is shorter than the other cameras' films, and the same second of two films is not the same moment. With these the
 *  server says how long a clip really is and what is missing in it (lib/clips.ts), and the clip's page keeps the
 *  cameras together (components/clip-players.tsx).
 *
 *  No imports: both use it, and scripts/checks/transport-check.ts. Any unit of time, the same in one call. */
export type Stretches = [number, number][];

/** A film without a hole, from the clip's first moment on. */
export const EVERYTHING: Stretches = [[0, Infinity]];

export const lengthOf = (s: Stretches): number => s.reduce((sum, [a, b]) => sum + b - a, 0);

/** Where at least one of them has pictures; two stretches no more than `near` apart become one. */
export function together(all: Stretches[], near = 0): Stretches {
  const out: Stretches = [];
  for (const [a, b] of all.flat().sort((x, y) => x[0] - y[0])) {
    const last = out[out.length - 1];
    if (last && a - last[1] <= near) last[1] = Math.max(last[1], b);
    else out.push([a, b]);
  }
  return out;
}

/** Whether there is a picture of moment `t`, or one no more than `near` away. */
export const covers = (s: Stretches, t: number, near = 0): boolean => s.some(([a, b]) => t >= a - near && t <= b + near);

/** How much of it comes before moment `t`: where in its film that moment is. In a hole: where the next picture is. */
export function filmTime(s: Stretches, t: number): number {
  return s.reduce((sum, [a, b]) => sum + Math.max(0, Math.min(b, t) - a), 0);
}

/** The moment a film shows at `sec`: the other way round. On a seam it is the later one, and a browser that says
 *  11.9999 for 12 means 12. */
export function momentOf(s: Stretches, sec: number): number {
  let rest = sec;
  for (const [a, b] of s) {
    if (rest < b - a - 0.01) return a + Math.max(0, rest);
    rest -= b - a;
  }
  return s.length ? s[s.length - 1][1] : 0;
}

/** One camera of a court in a clip: what it has of the window, ms of the court's clock. */
export type Take = {
  label: string;
  /** A line camera records during games only: before its first picture and after its last nothing is missing. */
  line: boolean;
  has: Stretches;
  /** Up to when there could be pictures: the window's end, or the newest one of a camera that is still recording. */
  until: number;
};
/** What of the window asked for is not in the clip, when it is worth a word (components/clip-missing.tsx). */
export type ClipMissing = {
  /** Seconds asked for. */
  of: number;
  /** The clip as a whole has clearly less; how much says its own length. */
  short?: true;
  /** The moment it was saved for is not in it. */
  moment?: true;
  /** The cameras with clearly less than the clip, and the seconds they have; 0 = nothing, so no film either. */
  cameras?: { label: string; sec: number }[];
};

/** A tenth of the time and more is worth a word, a second is not: now and then a camera puts its clock right by one,
 *  and the newest pictures of a camera come up to a second later than another's. */
const WORTH_MS = 1100;
const clearlyLess = (has: number, of: number) => of - has > Math.max(WORTH_MS, of / 10);
const seconds = (ms: number) => Math.round(ms) / 1000;

/** What a clip of these films is: when it begins, how long it really is, which film shows what of it, what is missing.
 *  The clip's clock leaves out what no camera recorded, so its last second is its length. Null without a picture. */
export function describeTakes(window: { from: number; to: number; at?: number }, takes: Take[]) {
  const all = together(takes.map((t) => t.has));
  if (!all.length) return null;
  const length = lengthOf(all);
  /** Only for a film that is not simply the clip from its beginning on: then its seconds are not the clip's. */
  const has = takes.map((t): Stretches | undefined => {
    const own = together([t.has.map(([a, b]) => [filmTime(all, a), filmTime(all, b)])], 50);
    const whole = own.length === 1 && own[0][0] <= 50 && length - own[0][1] <= WORTH_MS;
    return own.length && !whole ? own.map(([a, b]) => [seconds(a), seconds(b)]) : undefined;
  });

  // (while one of them still records, nobody has the last second yet)
  const short = clearlyLess(length, Math.min(...takes.map((t) => t.until)) - window.from);
  const moment = window.at !== undefined && !covers(all, window.at, 1000);
  const cameras = takes.flatMap((t) => {
    const recorded = lengthOf(t.has);
    const due = !t.line ? t.until - window.from : t.has.length ? t.has[t.has.length - 1][1] - t.has[0][0] : 0;
    return clearlyLess(recorded, Math.min(due, length)) ? [{ label: t.label, sec: seconds(recorded) }] : [];
  });
  const missing: ClipMissing | undefined =
    short || moment || cameras.length
      ? { of: seconds(window.to - window.from), ...(short ? { short } : {}), ...(moment ? { moment } : {}), ...(cameras.length ? { cameras } : {}) }
      : undefined;
  return { start: Math.round(all[0][0]), durationSec: seconds(length), has, missing };
}

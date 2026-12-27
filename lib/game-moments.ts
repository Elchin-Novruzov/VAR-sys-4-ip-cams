/**
 * THE VIDEOS OF ONE GAME, what the server and the page both count with (lib/games.ts, components/game-videos.tsx).
 * The founder, 26 December 2026: "download all score points like 20 sec video, 10 sec before and 10 sec after the
 * score, and they can choose the clip download, let's say from there to there in the game".
 */
/** A point's video: this long before the point was given, and after it. */
export const BEFORE_MS = 10_000;
export const AFTER_MS = 10_000;
/** A point TOUCHED on a screen comes some seconds after the rally, people walk to it (the same day, his yes to the UX review): its video begins this
 *  long before the touch, but no more than so long before the point before it, and ends soon after. The court website's replay of a point counts the
 *  same way (padel_analytics court_web static/score_court.js BACK_S, LATE_S), and so does this site's (lib/touched-points.ts). */
export const TAP_BEFORE_MS = 25_000;
export const TAP_LATE_MS = 10_000;
export const TAP_AFTER_MS = 5_000;
/** The longest part somebody can choose in one video. */
export const PART_MAX_MS = 10 * 60_000;
export const PART_MIN_MS = 3000;
/** Points this near each other become one stretch of the video of all points: nothing is seen twice. */
const JOIN_MS = 3000;

export type GamePoint = {
  /** When it was given, ms on the recordings' clock. */
  t: number;
  team: "A" | "B";
  /** 1, 2, ...: the set, and the game of it. */
  set: number;
  game: number;
  /** The score after it: "40:15", and of what it ended. */
  score: string;
  ended: "game" | "set" | "match" | null;
  /** It was touched on a screen; without it a camera gave it, or an older court computer does not say. */
  tap?: true;
};

export type Span = [from: number, to: number];

/** When the rally of a touched point began, as near as the touches tell. `before`: the point before it, or the game's start. */
export const tapBegin = (t: number, before = -Infinity): number => Math.max(t - TAP_BEFORE_MS, before);

/** The video of each point. `points` in the order they were given, `start`: the game's. */
export function pointSpans(points: readonly { t: number; tap?: true }[], start = -Infinity): Span[] {
  return points.map((p, i) => (p.tap ? [tapBegin(p.t, i ? points[i - 1].t - TAP_LATE_MS : start), p.t + TAP_AFTER_MS] : [p.t - BEFORE_MS, p.t + AFTER_MS]));
}

/** All points one after the other, as stretches of the game. */
export function allPoints(points: readonly { t: number; tap?: true }[], start?: number): Span[] {
  const out: Span[] = [];
  for (const [a, b] of pointSpans([...points].sort((x, y) => x.t - y.t), start).sort((x, y) => x[0] - y[0])) {
    const last = out[out.length - 1];
    if (last && a - last[1] < JOIN_MS) last[1] = Math.max(last[1], b);
    else out.push([a, b]);
  }
  return out;
}

export const lengthOf = (spans: readonly Span[]) => spans.reduce((sum, [a, b]) => sum + b - a, 0);

/** What the page of a game's videos knows (nothing else of the game leaves the server). */
export type GameVideos = {
  token: string;
  court: string;
  start: number;
  end: number;
  names: { A: string; B: string };
  /** The sets as they ended: [[6, 4], [3, 6]]; empty when no score was kept. */
  sets: [number, number][];
  points: GamePoint[];
  cameras: { path: string; label: string; /** bytes of a second of it */ rate: number }[];
  /** Its videos go then. */
  until: number;
};

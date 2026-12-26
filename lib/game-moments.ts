/**
 * THE VIDEOS OF ONE GAME, what the server and the page both count with (lib/games.ts, components/game-videos.tsx).
 * The founder, 26 December 2026: "download all score points like 20 sec video, 10 sec before and 10 sec after the
 * score, and they can choose the clip download, let's say from there to there in the game".
 */
/** A point's video: this long before the point was given, and after it. */
export const BEFORE_MS = 10_000;
export const AFTER_MS = 10_000;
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
};

export type Span = [from: number, to: number];

export const pointSpan = (p: { t: number }): Span => [p.t - BEFORE_MS, p.t + AFTER_MS];

/** All points one after the other, as stretches of the game. */
export function allPoints(points: readonly { t: number }[]): Span[] {
  const out: Span[] = [];
  for (const [a, b] of points.map(pointSpan).sort((x, y) => x[0] - y[0])) {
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

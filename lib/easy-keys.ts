/** The one row of round keys in the players' replay (components/easy-deck.tsx), its rules by themselves (scripts/checks/easy-replay-check.ts). While
 *  the picture runs: Closer, Slow, 3D, Play, Save, More. While it STANDS (30 December 2026) four of them make room for the steps, in the order of the
 *  court page's own Look: a second back, a picture back, Play, a picture on, a second on. */
export type EasyKey = "closer" | "slow" | "3d" | "play" | "save" | "more" | "back1" | "frameback" | "frameon" | "on1" | "drawings" | "pen";

const RUNS: EasyKey[] = ["closer", "slow", "3d", "play", "save", "more"];
const STANDS: EasyKey[] = ["closer", "back1", "frameback", "play", "frameon", "on1"];
/** The court's own screen has one replay page, and no other behind it (2 January 2027, the founder: "why is there like 3 different replay pages"): no
 *  "More"; the two things people went there for, the drawings and the pen, stand in this row. Seven places, with Play in the middle. Only the two beside
 *  Play change when the picture stands: a picture back, a picture on (the seconds are beside the line then). */
const ONE_RUNS: EasyKey[] = ["closer", "3d", "slow", "play", "save", "drawings", "pen"];
const ONE_STANDS: EasyKey[] = ["closer", "3d", "frameback", "play", "frameon", "drawings", "pen"];

/** What the row is made for. `has3d`: a security camera sees the court. `one`: the court's own screen. `drawings`: somebody makes drawings there. */
export type EasyRow = { has3d: boolean; one?: boolean; drawings?: boolean };
const rows = (o: EasyRow) => (o.one ? [ONE_RUNS, ONE_STANDS] : [RUNS, STANDS]).map((row) => row.filter((k) => (k !== "3d" || o.has3d) && (k !== "drawings" || !!o.drawings)));

/** The keys one can touch now, from left to right. `model`: with the 3D open a phone's row stays as it is while the picture runs, because its key is the
 *  only way to close the 3D. */
export function keysNow(o: EasyRow & { stands: boolean; model: boolean }): EasyKey[] {
  return rows(o)[o.stands && (o.one || !o.model) ? 1 : 0];
}

/** All the keys of the row, in either state. */
export const keysOf = (o: EasyRow): EasyKey[] => [...new Set(rows(o).flat())];

/** Where a key stands in the row, for the grid: a place, or the middle of two where its neighbour is missing. Closer and Play never move: whoever stops
 *  the picture and lets it go on again does not move his finger. On a phone six places; without a 3D seven, so that the five keys of a running picture are
 *  as far from each other. */
export function placeOf(key: EasyKey, o: EasyRow): string {
  const [runs, stands] = o.one ? [ONE_RUNS, ONE_STANDS] : [RUNS, STANDS], place = 1 + (runs.includes(key) ? runs : stands).indexOf(key);
  if (!o.has3d && (o.one ? place === 3 : key === "slow")) return "2 / span 2";
  if (o.one ? !o.drawings && place === 5 : !o.has3d && key === "save") return "5 / span 2";
  return !o.one && !o.has3d && key === "more" ? "7" : String(place);
}

/** A game shorter than this has a line as long as this: a finger has to find a place on it. */
export const LINE_LEAST_MS = 60_000;
/** No game known (somebody looks at the court from home): the last hour. */
export const LINE_NO_GAME_MS = 3600_000;
/** ... also for a picture a little older than that: pulled to the very beginning it stays there, though the newest picture goes on. */
const LINE_STILL_MS = 30_000;
/** A game that is over goes to its STOP. Where nobody knows that, to a minute after its last point: behind it other people play. */
export const LINE_AFTER_MS = 60_000;
export const endAfter = (last: number | null | undefined) => (last == null ? null : last + LINE_AFTER_MS);

/** The game the picture is in: when it began, and when it ended (null: it goes on). `hand`: the running or the last game of this court, as the court
 *  computer says it; `marked`: the one the line cameras' marks tell for this moment. Null: nobody knows of a game there. */
export type LineGame = { began: number; end: number | null };
export function gameAt(wall: number, hand: { began: number; over: boolean; end: number | null } | null, marked: LineGame | null): LineGame | null {
  if (hand && wall >= hand.began - 1000) {
    if (!hand.over) return { began: hand.began, end: null };
    // (behind its end, or where nobody knows it, this is nobody's game)
    return hand.end !== null && wall <= hand.end ? { began: hand.began, end: hand.end } : null;
  }
  // (one before the game the court computer speaks of is over, and in the break after it nobody plays. Where no computer answers it may still go on)
  if (!marked || (marked.end !== null && wall > marked.end + (hand ? 0 : LINE_NO_GAME_MS))) return null;
  return { began: marked.began, end: hand ? marked.end : null };
}

/** What the line under the pictures covers, as people know it from every video: the whole game, from its start to the newest picture, or to its end
 *  when it is over. (It was the last rally with a little round it: nobody could go back three minutes.) `oldest`: the oldest picture there is;
 *  `at`: where the picture is, always on the line. Without a game the last hour, and everything there is for a picture that is older. */
export function lineOf(o: { game: LineGame | null; oldest: number | null; newest: number; at: number }): { from: number; to: number } {
  const end = o.game?.end ? Math.min(o.newest, o.game.end) : o.newest, hour = end - LINE_NO_GAME_MS;
  const start = o.game && o.game.began < end ? o.game.began : o.at >= hour - LINE_STILL_MS ? hour : (o.oldest ?? o.at - LINE_NO_GAME_MS);
  const from = Math.max(o.oldest ?? -Infinity, Math.min(start, end - LINE_LEAST_MS));
  return { from: Math.min(from, o.at), to: Math.max(end, o.at) };
}

/** Where a moment stands on that line (0 to 1), and which moment a finger means there. A line that ends with "now" is the finer the nearer it is to
 *  it: what people want to see again are the last minutes, and on a straight line over an hour a rally is two or three points wide. The last minute
 *  has an eighth of it. A game that is over has a straight one. */
export function scaleOf(line: { from: number; to: number }, now: boolean): { place: (ms: number) => number; moment: (x: number) => number } {
  const all = line.to - line.from, bend = now ? Math.max(1, Math.log(all / 60_000) / Math.log(8)) : 1, part = (x: number) => Math.min(1, Math.max(0, x));
  return { place: (ms) => 1 - part((line.to - ms) / all) ** (1 / bend), moment: (x) => line.to - all * (1 - part(x)) ** bend };
}

/** A key that goes on while a finger holds it: after this long, and then about eight times a second. */
export const HOLD_AFTER_MS = 400;
export const HOLD_EVERY_MS = 125;

/** A short touch is a click and one step. A held one steps by itself, and the click it ends with is not one more. */
export class Hold {
  private timer: ReturnType<typeof setTimeout> | null = null;
  private went = false;

  start(step: () => void) {
    this.stop();
    this.went = false;
    const again = () => {
      this.went = true;
      this.timer = setTimeout(again, HOLD_EVERY_MS);
      step();
    };
    this.timer = setTimeout(again, HOLD_AFTER_MS);
  }

  stop() {
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
  }

  /** Whether this click still is a step. (One without a finger, from the keyboard or a screen reader, always is.) */
  counts(): boolean {
    const own = !this.went;
    this.went = false;
    return own;
  }
}

/** The one row of round keys in the players' replay (components/easy-deck.tsx), its rules by themselves (scripts/checks/easy-replay-check.ts). While
 *  the picture runs: Closer, Slow, 3D, Play, Save, More. While it STANDS (30 December 2026) four of them make room for the steps, in the order of the
 *  court page's own Look: a second back, a picture back, Play, a picture on, a second on. */
export type EasyKey = "closer" | "slow" | "3d" | "play" | "save" | "more" | "back1" | "frameback" | "frameon" | "on1";

const RUNS: EasyKey[] = ["closer", "slow", "3d", "play", "save", "more"];
const STANDS: EasyKey[] = ["closer", "back1", "frameback", "play", "frameon", "on1"];

/** The keys one can touch now, from left to right. `model`: with the 3D open the row stays as it is while the picture runs, because its key is the
 *  only way to close the 3D. `has3d`: a security camera sees the court. */
export function keysNow(o: { stands: boolean; model: boolean; has3d: boolean }): EasyKey[] {
  if (o.stands && !o.model) return STANDS;
  return o.has3d ? RUNS : RUNS.filter((k) => k !== "3d");
}

/** Where a key stands in the row, for the grid: a place, or the middle of two. Closer and Play never move: whoever stops the picture and lets it go on
 *  again does not move his finger. Six places; without a 3D seven, so that the five keys of a running picture are as far from each other. */
export function placeOf(key: EasyKey, has3d: boolean): string {
  if (!has3d && key === "slow") return "2 / span 2";
  if (!has3d && key === "save") return "5 / span 2";
  if (!has3d && key === "more") return "7";
  return String(1 + (RUNS.includes(key) ? RUNS : STANDS).indexOf(key));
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

  /** Whether this click still is a step. One without a finger (`detail` 0: the keyboard, a screen reader) always is: a finger that slid off the key it
   *  held leaves no click behind, and the next press of the keyboard was taken for it. */
  counts(detail = 1): boolean {
    const own = !this.went || detail === 0;
    this.went = false;
    return own;
  }
}

/** Whether the pictures of a visitor outside the club stand still for want of data (components/slow-line.tsx): the
 *  club's own internet line carries them, and one camera needs half of what two do.
 *
 *  Six seconds of standing still within half a minute say it, in one piece or in many short stops. A picture that somebody
 *  has just asked for (a jump) may take its three seconds: they are not the line's fault. Eight seconds without a stop take
 *  it back, and it counts from nothing again. */
export class StandStill {
  slow = false;
  /** Seconds this page has looked; the stops are timed by them. */
  private clock = 0;
  private at: number | null = null;
  private stands = false;
  private stops: { from: number; to: number; asked: number | null }[] = [];

  /** `waiting` now (`now`: performance.now(), ms)? `asked`: when somebody asked for the picture it waits for, if that is
   *  what it waits for. True when `slow` changed. */
  look(waiting: boolean, now: number, asked: number | null = null): boolean {
    // (a browser slows the clocks of a tab nobody sees: a long pause between two looks is one second at most)
    const s = this.at === null ? 0 : Math.min(1000, Math.max(0, now - this.at)) / 1000;
    this.at = now;
    this.clock += s;
    const last = this.stands ? this.stops.at(-1) : undefined;
    if (waiting && last && (asked === null || asked === last.asked)) last.to = this.clock;
    else if (waiting) this.stops.push({ from: this.clock - s, to: this.clock, asked });
    this.stands = waiting;
    const since = this.clock - WITHIN_S;
    this.stops = this.stops.filter((x) => x.to > since);
    const count = this.stops.filter((x) => x.to - x.from > (x.asked === null ? SEEN_S : ASKED_S));
    const was = this.slow;
    if (this.slow && this.clock - (count.at(-1)?.to ?? -Infinity) >= GONE_S) {
      this.slow = false;
      this.stops = this.stops.filter((x) => !count.includes(x));
    } else if (count.reduce((sum, x) => sum + x.to - Math.max(x.from, since), 0) >= SAY_S) this.slow = true;
    return this.slow !== was;
  }

  /** Other cameras were chosen: they get their own six seconds (the next look says whether the line goes). */
  again() {
    this.stops = [];
    this.stands = false;
  }
}
const SAY_S = 6;
const WITHIN_S = 30;
/** Nobody sees a stop this short (every frame step is one). */
const SEEN_S = 0.3;
const ASKED_S = 3;
const GONE_S = 8;

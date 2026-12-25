/** One rally is one point, however weak the Wi-Fi is: the rules of a tap on the score (components/court-score.tsx), without the page, so
 *  scripts/checks/transport-check.ts can try them. The court website's own pages do the same (padel_analytics inout/court_web/static/app.js,
 *  askScore); 2026-12-24: weak Wi-Fi gave two points for one rally, because often only the ANSWER is lost.
 *
 *  Every tap has its own number, and the court computer carries a number out once, however often it arrives. A tap that had no answer keeps its
 *  number when it is tapped again soon after the page has said so, as long as the score has not moved: it is the same rally. */

/** Nothing came back: the question was lost, or only its answer. Nobody knows here whether it counted. */
export class NoAnswer extends Error {}
/** It came too late (`until`), and the court computer says its time (`now`): this device's idea of it was wrong. */
export class TooLate extends Error { constructor(readonly now: number, message: string) { super(message); } }

/** `of`: the last point this page shows; an Undo means that one. */
type Ask = { action: "point" | "undo"; team?: string; of?: string };
type Last = { id?: string; team: string; why: string; t?: number };
type Seen = { points_played?: number; last_point?: Last | null; rev?: number };
/** What the court computer says to a tap: which game it is and its score as it stands now. `point`: the one this tap has given; `same`: this press, or
 *  somebody else's for the same rally, had been counted before. (An older computer says none of it.) */
export type Answer = { id?: string | null; score?: Seen | null; point?: string; same?: boolean };
type Lost = Ask & { tap: string; first: number; at: number; n: number; spent: boolean; unheard?: string; told?: number };

const SAME_RALLY_MS = 20_000;
/** "Tap again", and he does: so long after the page's last word a tap has the number of the one before (the game page does the same, app.js tapFor). */
const AGAIN_MS = 12_000;
/** Two points so close together are one rally for the court computer too (score.py, SAME_RALLY_S). */
const RALLY_S = 8;
/** How long the page waits for an answer (court-score.tsx, send). */
const WAIT_S = 8;
/** An answer that took longer was a slow one: an impatient finger is on its way again by then. */
const SLOW_MS = 400;
/** Whoever had pressed while it was on its way, and presses once more so soon after it, means the same rally. */
const HASTY_MS = 4000;

export class ScoreTaps {
  private lost: Lost | null = null;
  private game: string | null | undefined = undefined;
  private n: number | null = null;
  moves = 0;      // how often the score has moved, or another game has begun (there and back is two)
  private rev = 0;
  private given: string | undefined;      // the last point this page has given
  private asked: string | undefined;      // the system's own point that a tap was told about
  private early = 0;      // how often somebody pressed while a tap waited, or while the buttons rested after it
  private slow: { team?: string; at: number } | null = null;      // the last tap counted, and its answer was slow
  /** The tap that waits for its answer; `shown` ends the wait. */
  private going: (Ask & { n: number; first: number; shown: () => void }) | null = null;

  /** `send`: puts the question to the court computer; throws NoAnswer when nothing came back. */
  constructor(private send: (body: object) => Promise<Answer | void>, readonly clock: () => number = () => Date.now()) {}

  /** The court computer's clock less this device's, in seconds; null: it has not said its time. */
  private ahead: number | null = null;
  private told = 0;

  /** It says its time. Its word can lie in the air for seconds and is an old time then, never one to come: the word that puts its clock furthest on counts, for a minute. */
  clockIs(now?: number) {
    if (!now) return;
    const at = this.clock(), ahead = now - at / 1000;
    if (this.ahead === null || ahead > this.ahead || Math.abs(at - this.told) > 60_000) [this.ahead, this.told] = [ahead, at];
  }

  /** The answer to a tap and the feed come by two ways, and either can be the later one: false for a score older than the one shown (every score has a
   *  rising number). `first`: a feed's first word, whatever its number is. */
  newer(rev = 0, first = false) {
    if (!first && rev && rev <= this.rev) return false;
    this.rev = rev;
    return true;
  }

  /** The score has gone the way a tap wanted: only its answer is missing. The point of a later rally is not the tapped one, nor is one given well
   *  before the tap (the page was behind, and shows it only now). */
  came(l: Ask & { n: number; first: number }, n: number, last?: Last | null) {
    if (l.action === "undo") return n < l.n;
    const after = last?.t && this.ahead !== null ? last.t - (l.first / 1000 + this.ahead) : 0, tapped = last?.why === "tap";
    return n > l.n && last?.team === l.team && after <= (tapped ? RALLY_S : 1) && after >= -(tapped ? RALLY_S : SAME_RALLY_MS / 1000);
  }

  /** The feed's score (`n`: the points played; null: no game; `last`: the last of them). Once it has moved, or another game is on, a tap's number is spent.
   *  A tap whose point it shows waits no longer for its answer. */
  heard(n: number | null, game?: string | null, last?: Last | null) {
    if (n !== this.n || (game !== undefined && game !== this.game)) this.moves++;
    if (n === null || (game !== undefined && game !== this.game)) this.lost = null;
    else if (this.lost && n !== this.lost.n) this.lost.spent = true;
    if (game !== undefined) this.game = game;
    this.n = n;
    if (n !== null && this.going && this.came(this.going, n, last)) this.going.shown();
  }

  /** The tap that had no answer did count, the score shows it now: "Tap again" is no longer true. Said once. */
  arrived(v: Seen) {
    const l = this.lost;
    if (!l || l.told || this.since(l) > SAME_RALLY_MS || !this.came(l, v.points_played ?? 0, v.last_point)) return null;
    l.told = this.clock();
    return l.action;
  }

  /** The tap before had no answer, and the score shows its point now: the next one for this team is the same rally again. Said once. */
  counted(team: string, v: Seen) {
    const l = this.lost;
    if (!l || l.action !== "point" || l.team !== team || this.since(l) > SAME_RALLY_MS || !this.came(l, v.points_played ?? 0, v.last_point)) return false;
    this.lost = null;                                          // (tapped, or given by the system itself: one rally)
    return !l.told || this.clock() - l.told < 3000;            // (the page has said so by itself: only a finger that was on its way already means that rally)
  }

  /** The system has just given this rally's point by itself, to this team or to the other one: a tap now is nearly always the same rally. Said once; the
   *  next tap counts. */
  own(v: Seen) {
    const p = v.last_point, age = p?.t && this.ahead !== null ? this.clock() / 1000 + this.ahead - p.t : Infinity;
    if (!p || p.why === "tap" || !p.id || p.id === this.asked || age >= RALLY_S) return false;
    this.asked = p.id;
    return true;
  }

  /** How long ago it had no answer. (A device whose clock was put back meanwhile: long ago, or the next rally would be taken for it.) */
  private since(l: { at: number }) { const d = this.clock() - l.at; return d < 0 ? Infinity : d; }

  /** Pressed while a tap waits for its answer, or while the buttons rest after it: nothing is sent, and it is remembered. */
  tooSoon() { this.early++; }
  get impatient() { return this.early > 0; }

  /** Pressed once more by whoever had pressed again and again while a slow answer was on its way (the game page: app.js, again): the same rally, its
   *  point is there. Said once; the next tap counts. */
  hasty(team: string) {
    const s = this.slow;
    this.slow = null;
    return !!s && s.team === team && this.impatient && this.since(s) < HASTY_MS;
  }

  /** The tap before, when this one is the same again: it had no answer, he taps soon after the page has said so, and the score has not moved (later it is the next rally). */
  private repeats(ask: Ask, n: number) {
    const l = this.lost;
    return l && !l.spent && l.action === ask.action && l.team === ask.team && l.n === n && this.since(l) < AGAIN_MS ? l : null;
  }

  /** When the rally of a tap made now was over: at the first press, when this is the same tap again. */
  first(ask: Ask, n: number) { return this.repeats(ask, n)?.first ?? this.clock(); }

  /** A tap, with the points played as the page shows them. Gives the answer (none: the feed has shown the point first). `before`: the number was that of
   *  the tap before, and that one had been counted. `none`: the +1 that an Undo was to take back had never arrived. */
  async tap(ask: Ask, n: number): Promise<(Answer & { before?: boolean; none?: boolean }) | void> {
    const l = this.lost, again = this.repeats(ask, n);
    this.lost = this.slow = null;
    this.early = 0;
    // Undo again because no answer came, and the score has gone back since: that was it. Another one would take a point that counts
    if (ask.action === "undo" && l?.action === "undo" && n < l.n && this.since(l) < SAME_RALLY_MS) return;
    const pressed = this.clock();
    const tap = again ? again.tap : pressed.toString(36) + Math.random().toString(36).slice(2, 10);
    const first = again ? again.first : pressed;       // when it was pressed (the first time)
    let shown = () => {};
    const seen = new Promise<void>((yes) => { shown = yes; });
    const mine = this.going = { ...ask, n, first, shown };
    const stood = this.moves, game = this.game;
    const unheard = again ? again.unheard : ask.action === "undo" && l && !l.spent && this.since(l) < SAME_RALLY_MS ? (l.action === "point" ? "no:" + l.tap : l.unheard) : undefined;
    try {
      // seen: the points this page knew of; the court computer then knows when a tap means the point it has just given by itself
      // said, until: when it was pressed, and how long this page waits for an answer, in the court computer's time. What comes later is refused there:
      // by then the page has said that nothing answered, and somebody has tapped the rally again, here or on the tablet
      // (an Undo after a +1 without an answer means that one, by its number: nobody knows here whether it counted, and if not, the rally before keeps its point)
      // mine: the last point on this page is its own, so a second one at once is meant: somebody puts the score right
      const put = () => this.send({ ...ask, of: ask.action === "point" ? undefined : unheard ?? ask.of, tap,
        ...(ask.action === "point" && { seen: n, ...(ask.of && ask.of === this.given && { mine: true }) }),
        ...(this.ahead !== null && { said: first / 1000 + this.ahead, until: this.clock() / 1000 + this.ahead + WAIT_S }) });
      const sent = put().catch((e) => { if (!(e instanceof TooLate)) throw e; this.clockIs(e.now); return put(); });
      // (the feed is nearly always the faster one. The answer that comes after it still says which point is this page's own)
      sent.then((a) => { if (a?.point) this.given = a.point; }, () => {});
      const a = await Promise.race([sent, seen]);
      if (ask.action === "point" && (again || this.clock() - pressed > SLOW_MS)) this.slow = { team: ask.team, at: this.clock() };      // (one that had to be tapped again was slow)
      // the number of the tap before: was it that one which counted? Then this one may have been meant for the next rally, and the page says so
      const rev = a ? a.score?.rev : this.rev;      // (no answer yet: the feed was the faster one, and its score has a number as well)
      const before = !!again && ask.action === "point" && (!!a?.same || (!!rev && this.ahead !== null && rev / 1000 < pressed / 1000 + this.ahead - 0.5));
      return a ? { ...a, before, none: !!unheard && !!a.same } : before ? { before } : undefined;
    } catch (e) {
      if (e instanceof NoAnswer && game === this.game && this.n !== null) this.lost = { ...ask, tap, n, first, at: this.clock(), spent: this.moves !== stood, unheard };
      throw e;
    } finally {
      if (this.going === mine) this.going = null;
    }
  }
}

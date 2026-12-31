"use client";

/** The running game's score on the VAR pages (2026-12-19): a chip with the score on the live page's bar and in the
 *  replay console's action row (so also beside the 3D pane), and a sheet behind it with +1 per team, Undo and the
 *  way to the game page. The score is kept by the court computer under this site's /court (padel_analytics
 *  inout/court_web: GET / POST /court/api/score, the live feed /court/api/events), the same as its own game page and
 *  the players' watches. Shown only while that computer records a game whose cameras go to THIS court
 *  (`var_court`); anything else -- no court computer (the public clone, a local dev server), no game, no court rights,
 *  another court -- shows nothing. Whoever only looks on (`may: false`: at home, or on another court's screen) sees
 *  the score without +1 and Undo. */

import { type ReactNode, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Activity, Undo2, X } from "lucide-react";
import { useT } from "@/lib/i18n/client";
import type { Key } from "@/lib/i18n/dictionary";
import type { TFn } from "@/lib/i18n/translate";
import { courtFeed, courtHeaders } from "@/lib/court-screen";
import { type Answer, NoAnswer, ScoreTaps, TooLate } from "@/lib/score-taps";
import { teamName } from "@/lib/team-name";
import { useGamePage } from "./site-mode";
import "./court-score.css";

type Team = "A" | "B";
type View = {
  games: number[];
  points: string[];
  sets?: number[][];
  names?: Record<Team, string>;
  winner?: Team | null;
  points_played?: number;
  tiebreak?: boolean;
  match_tiebreak?: boolean;
  golden_point?: boolean;
  last_point?: { id?: string; team: Team; why: string; t?: number; ended?: string | null } | null;
  rev?: number;
};
type Feed = { type: string; phase?: string; var_court?: string | null; id?: string | null; score?: View | null; now?: number; may?: boolean } & Partial<View>;

const URL_SCORE = "/court/api/score";
const URL_FEED = "/court/api/events?beat=1";      // (beat: a sign of life every five seconds, server.py events_stream)
const DEAF_MS = 12_000;                           // none for so long: the connection has died without a word
/** Why the last point was given (the court computer's word -> dictionary key); an unknown word shows as it is. */
const WHY: Record<string, Key> = { out: "score.why.out", "double bounce": "score.why.double", tap: "score.why.tap" };

const nameOf = (v: View, team: Team, t: TFn) => teamName(v.names?.[team], team, t);
const line = (v: View, t: TFn) =>
  v.winner
    ? t("score.wins", { team: nameOf(v, v.winner, t) })
    : t("score.line", { a: v.games[0], b: v.games[1], x: v.points[0], y: v.points[1] });

/** Looks at the score now instead of at the feed's next turn, when the feed was closed: the court computer has just answered a tap. */
let wake: ((anew?: boolean) => void) | null = null;
/** Shows the score that came with the answer to a tap, at once: after a hole in the Wi-Fi the feed can stand and say nothing. */
let tell: ((a: Answer) => void) | null = null;

/** When a game began (ms), read from its name: "multi_20261224-105012", in the court's local time. null = the name does not
 *  say, or not to somebody in another time zone: a game that is on began before now. */
function beganAt(game: string | null | undefined): number | null {
  const m = /(\d{4})(\d\d)(\d\d)-(\d\d)(\d\d)(\d\d)$/.exec(game ?? "");
  const at = m ? new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]).getTime() : NaN;
  return at < Date.now() + 60_000 ? at : null;
}

/** The score of the game on `court`, live, and whether this device may change it; `view` null while there is none to show.
 *  `began`: when that game was started, known before it has a score: its line cameras need some 20 seconds to be ready.
 *  `plain`: a game without line cameras (points only by hand): no camera begins with it. */
export function useCourtScore(court: string): { view: View | null; began: number | null; plain: boolean; may: boolean } {
  const [view, setShown] = useState<View | null>(null);
  const [began, setBegan] = useState<number | null>(null);
  const [plain, setPlain] = useState(false);
  const [may, setMay] = useState(true);
  useEffect(() => {
    let on: string | null | undefined, misses = 0, heardAt = 0;      // on: the game whose score is shown
    const setView = (v: View | null, game?: string | null, first = true) => {
      if (v && !taps.newer(v.rev, first)) return;
      if (!v) on = undefined; else if (game !== undefined) on = game;
      taps.heard(v ? v.points_played ?? 0 : null, game, v?.last_point);
      setShown(v);
      if (game !== undefined) setBegan(beganAt(game));
    };
    // The court computer does not answer: look again. The sheet goes when it stays silent, not at the first look that is lost: somebody keeps the score
    // on it (a tap without an answer is not forgotten)
    const away = () => { if (++misses < 6) return later(5000); setShown(null); later(on === undefined ? 60000 : 15000); };
    let es: EventSource | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let done = false;
    const close = () => { es?.close(); es = null; };
    const later = (ms: number) => { clearTimeout(timer); timer = setTimeout(check, ms); };
    const ours = (d: { phase?: string; var_court?: string | null }) => d.phase === "recording" && d.var_court === court;
    async function check() {
      if (done || document.visibilityState !== "visible") return;
      try {
        const r = await fetch(URL_SCORE, { headers: courtHeaders(), cache: "no-store", credentials: "same-origin", signal: AbortSignal.timeout?.(8000) });
        if (done) return;
        // no court computer behind this site (404), or no rights on it (401 / 403): nothing to show, ever
        if (r.status === 404 || r.status === 401 || r.status === 403) { setView(null); return; }
        if (!r.ok) return away();
        const d = await r.json();
        if (done) return;
        misses = 0;
        setMay(d.may !== false);      // (an older court computer does not say)
        const begins = d.phase === "starting" && d.var_court === court;
        if (begins || ours(d)) { setBegan(beganAt(d.id)); setPlain(d.mode === "score"); }
        if (ours(d) && d.score) { setView(d.score, d.id); listen(); } else { setView(null); later(begins ? 3000 : 15000); }
      } catch { if (!done) away(); }
    }
    function listen() {
      if (es) return;
      es = new EventSource(courtFeed(URL_FEED));
      if (heardAt) heardAt = Date.now();
      es.onmessage = (m) => {
        let e: Feed;
        try { e = JSON.parse(m.data); } catch { return; }
        if (heardAt || e.type === "beat") heardAt = Date.now();      // (0: an older court computer, which gives no sign of life)
        if (e.type === "beat") taps.clockIs(e.now);
        else if (e.type === "score") setView(e as View, undefined, false);
        else if (e.type === "snapshot" || e.type === "phase") {
          taps.clockIs(e.now);
          if (ours(e)) setMay(e.may !== false);
          if (!ours(e)) { close(); setView(null); later(5000); }
          else if (e.type === "snapshot" && e.score) setView(e.score, e.id);
        }
      };
      es.onerror = () => { if (es && es.readyState === EventSource.CLOSED) { close(); later(15000); } };
    }
    const seen = () => {
      if (document.visibilityState === "visible") { if (!es) check(); }
      else { close(); clearTimeout(timer); }
    };
    document.addEventListener("visibilitychange", seen);
    const now = (anew = false) => { if (anew) close(); if (!es) { clearTimeout(timer); check(); } };
    const answered = (a: Answer) => { if (a.score && on !== undefined && a.id === on) setView(a.score as View, undefined, false); };
    const ear = setInterval(() => { if (es && heardAt && Date.now() - heardAt > DEAF_MS) { close(); listen(); } }, 2000);
    wake = now;
    tell = answered;
    check();
    return () => {
      done = true;
      if (wake === now) wake = null;
      if (tell === answered) tell = null;
      clearInterval(ear);
      close();
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", seen);
    };
  }, [court]);
  return { view, began, plain, may };
}

/** The court computer refused; its own words (`error`), or none. */
class Refused extends Error {}

async function send(body: object): Promise<Answer> {
  const stood = taps.moves;
  const r = await fetch(URL_SCORE, {
    method: "POST", credentials: "same-origin", cache: "no-store", signal: AbortSignal.timeout?.(8000),
    headers: { ...courtHeaders(), "Content-Type": "application/json" }, body: JSON.stringify(body),
  }).catch(() => { throw new NoAnswer(); });
  if (r.status >= 502 && r.status <= 504) throw new NoAnswer();      // a proxy on the way lost the computer: it may have counted
  if (!r.ok) {
    const d = await r.json().catch(() => ({}));
    throw r.status === 409 && d.now ? new TooLate(d.now, d.error || "") : new Refused(d.error || "");
  }
  const a: Answer = await r.json().catch(() => ({}));
  wake?.();
  // (an older court computer does not say the score) counted, and it does not move: after a hole in the Wi-Fi the feed can stand and say nothing
  if (!a.score) setTimeout(() => { if (taps.moves === stood) wake?.(true); }, 1500);
  return a;
}

const taps = new ScoreTaps(send);

type Shown = { court: string; variant: "live" | "replay"; moment?: number | null; old?: boolean };

/** The chip with its sheet. */
export function CourtScore(shown: Shown) {
  const { chip, over } = useScoreSheet(shown);
  return <>{chip}{over}</>;
}

/** The chip and what lies over the page (its sheet, a word), for the page to put where they belong: the replay moves the chip when the phone is turned,
 *  and the sheet stays open. `variant`: where the chip sits (the live page's bar, the replay console's action row). The replay
 *  says what it shows: `moment` (ms) and whether that is `old` (lib/replay-opening.ts longAgo). Over a moment of long ago, or
 *  of before this game, the chip says "now": it was taken for the score of then. `played`: how many points there are, for whoever lists them. */
export function useScoreSheet({ court, variant, moment = null, old = false }: Shown): { chip: ReactNode; over: ReactNode; open: boolean; close: () => void; played: string; began: number | null; plain: boolean } {
  const { view, began, plain, may } = useCourtScore(court);
  const t = useT();
  const game = useGamePage();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ text: string; undo: boolean; bad?: boolean } | null>(null);
  const want = useRef<{ team: Team; n: number; first: number } | null>(null);
  const born = useRef(0);      // when the message came
  const first = useRef<HTMLButtonElement>(null);
  const chipAt = useRef<HTMLButtonElement>(null);
  const close = () => setOpen(false);

  // a point we asked for, once the score has it: "Point to Reds · Games 2–1 · 15–0", with Undo. And when the page has said "Tap again" meanwhile: it did count
  useEffect(() => {
    if (!view) return;
    const w = want.current;
    if (w && taps.came({ action: "point", ...w }, view.points_played ?? 0, view.last_point)) {
      want.current = null;
      setNote({ text: t("score.pointTo", { team: nameOf(view, w.team, t), line: line(view, t) }), undo: true });
      return;
    }
    const it = taps.arrived(view);
    if (it === "undo") setNote({ text: t("score.undone"), undo: false });
    else if (it && view.last_point) setNote({ text: t("score.counted", { team: nameOf(view, view.last_point.team, t) }), undo: false });
  }, [view, t]);
  useEffect(() => {
    if (!note) return;
    born.current = taps.clock();
    const t = setTimeout(() => setNote(null), 6000);
    return () => clearTimeout(t);
  }, [note]);
  useEffect(() => {
    if (!open) return;
    first.current?.focus({ preventScroll: true });
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") { setOpen(false); chipAt.current?.focus(); } };
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  }, [open]);
  // the game ended with the sheet open: it stays closed for the next one (adjusted while rendering, not in an effect)
  const [had, setHad] = useState(view !== null);
  if ((view !== null) !== had) {
    setHad(view !== null);
    if (!view) setOpen(false);
  }

  if (!view) return { chip: null, over: null, open: false, close, played: "", began, plain };
  const v = view;
  const later = old || (moment !== null && began !== null && moment < began);

  const say = (e: unknown) =>
    setNote({ text: e instanceof NoAnswer ? t("score.noAnswer") : e instanceof Refused || e instanceof TooLate ? e.message || t("score.courtRefused") : t("score.notTaken"), undo: false, bad: true });
  /** The buttons rest a moment after every tap. After a slow answer longer: an impatient finger is on its way again, and nobody can have seen the new score yet
   *  (longest after an Undo: nothing is asked there). */
  const rest = (pressed: number, undoing = false) => {
    const slow = taps.clock() - pressed > 400, done = () => setBusy(false);
    setTimeout(() => (undoing && slow && taps.impatient ? setTimeout(done, 900) : done()), slow ? 600 : 350);
  };
  /** Nothing more is counted: this rally's point is there already. The next tap counts. */
  const there = (word: Key, undo: boolean, p: { team: Team; why: string } | null | undefined = v.last_point) => p && setNote({ text: t(word, { team: nameOf(v, p.team, t), why: WHY[p.why] ? t(WHY[p.why]) : p.why }), undo });
  async function point(team: Team) {
    const hold = () => { setBusy(true); rest(0); };      // (nobody has read it yet when the second of two quick taps comes)
    if (taps.counted(team, v)) { hold(); return there("score.counted", false); }        // the tap before had no answer, and the score shows its point by now: the same rally again
    if (taps.hasty(team)) { hold(); return there("score.counted", false, { team, why: "tap" }); }      // (pressed again and again while its answer was slow)
    if (taps.own(v)) { hold(); return there("score.byItself", true); }
    setBusy(true);
    const n = v.points_played ?? 0, asked = { team, n, first: taps.first({ action: "point", team }, n) };
    want.current = asked;
    try {
      const a = await taps.tap({ action: "point", team, of: v.last_point?.id }, asked.n);
      if (a?.before || a?.same) {
        want.current = null;
        there(a.before ? "score.counted" : "score.otherDevice", !a.before, a.before ? { team, why: "tap" } : (a.score as View | null | undefined)?.last_point);
      }
      if (a) tell?.(a);
    }
    catch (e) { if (want.current === asked) { want.current = null; say(e); } }      // (else the feed has shown it: it counted)
    finally { rest(asked.first); }      // (one that had to be tapped again was slow, however fast its answer is)
  }
  async function undo() {
    const pressed = taps.clock();
    setBusy(true);
    try { const a = await taps.tap({ action: "undo", of: v.last_point?.id }, v.points_played ?? 0); if (a) tell?.(a); setNote({ text: t(a?.none ? "score.undoNone" : "score.undone"), undo: false }); }
    catch (e) { say(e); }
    finally { rest(pressed, true); }
  }

  const sets = v.sets ?? [];
  const lp = v.last_point;
  const setsWord = sets.map((s) => `${s[0]}–${s[1]}`).join(", ");
  const sheet = (
    <div className="cs-layer" onClick={(e) => { if (e.target === e.currentTarget) setOpen(false); }}>
      <div className="cs-sheet" role="dialog" aria-modal="false" aria-label={t("score.title")}>
        <div className="cs-head">
          <span className="cs-title">{t("score.title")}</span>
          {later && <span className="cs-badge">{t("score.now")}</span>}
          {v.tiebreak && <span className="cs-badge">{v.match_tiebreak ? t("score.matchTiebreak") : t("score.tiebreak")}</span>}
          {v.golden_point && <span className="cs-badge">{t("score.golden")}</span>}
          <button className="cs-close" onClick={() => setOpen(false)} aria-label={t("score.closeSheet")}><X aria-hidden /></button>
        </div>
        <div className={`cs-board${may ? "" : " is-only"}`}>
          {/* (after 6-0 a small score of three zeros said nothing to anybody) */}
          <div className="cs-row cs-words" aria-hidden>
            <span />
            <span />
            <span className="cs-sets">{sets.length > 0 && t("score.sets")}</span>
            <span>{t("score.games")}</span>
            <span>{t("score.points")}</span>
          </div>
          {(["A", "B"] as Team[]).map((team, i) => (
            <div key={team} className={`cs-row cs-${team}`}>
              <span className="cs-bar" aria-hidden />
              <span className="cs-name">{nameOf(v, team, t)}</span>
              <span className="cs-sets">{sets.map((s, k) => <span key={k}>{s[i]}</span>)}</span>
              <span className="cs-games" aria-label={t("score.games")}><span key={v.games[i]} className="cs-roll">{v.games[i]}</span></span>
              <b className="cs-pts" aria-label={t("score.points")}><span key={v.points[i]} className="cs-roll">{v.winner ? "–" : v.points[i]}</span></b>
              {may && <button ref={i === 0 ? first : undefined} className={`cs-plus cs-${team}`} disabled={!!v.winner} aria-disabled={busy}
                onClick={() => (busy ? taps.tooSoon() : point(team))} aria-label={t("score.pointFor", { team: nameOf(v, team, t) })}>+1</button>}
            </div>
          ))}
        </div>
        {!may && <p className="cs-only">{t("score.onlyLook")}</p>}
        <div className="cs-foot">
          {may && <button className="cs-undo" onClick={() => (busy ? taps.tooSoon() : undo())} disabled={!(v.points_played ?? 0)} aria-disabled={busy}><Undo2 aria-hidden />{t("c.undo")}</button>}
          <span className="cs-last">
            {v.winner
              ? t("score.wins", { team: nameOf(v, v.winner, t) })
              : lp
                ? t("score.last", { team: nameOf(v, lp.team, t), why: WHY[lp.why] ? t(WHY[lp.why]) : lp.why })
                : ""}
          </span>
          <a className="cs-game" href={game}><Activity aria-hidden />{t("score.gamePage")}</a>
        </div>
        {note && (
          <div className={`cs-note${note.bad ? " is-bad" : ""}`} role="status">
            <span>{note.text}</span>
            {/* (it can come up under a finger that is on its way elsewhere: nobody has read it yet) */}
            {note.undo && may && <button onClick={() => { if (busy || taps.clock() - born.current < 500) return taps.tooSoon(); setNote(null); undo(); }}><Undo2 aria-hidden />{t("c.undo")}</button>}
          </div>
        )}
      </div>
    </div>
  );

  return {
    open, close, played: `${v.points_played ?? 0}`, began, plain,
    chip: (
      <button ref={chipAt} className={`cs-chip cs-${variant}${later ? " is-now" : ""}`} aria-expanded={open} aria-haspopup="dialog"
        onClick={() => setOpen(!open)} title={t(later ? "score.nowTip" : may ? "score.chipTip" : "score.title")}
        aria-label={`${later ? `${t("score.now")} · ` : ""}${setsWord ? `${t("score.sets")} ${setsWord} · ` : ""}${t("score.chipAria", { a: nameOf(v, "A", t), ga: v.games[0], pa: v.points[0], b: nameOf(v, "B", t), gb: v.games[1], pb: v.points[1] })}`}>
        {later && <span className="cs-now">{t("score.now")}</span>}
        {sets.map((s, k) => <span key={k} className="cs-set">{s[0]}–{s[1]}</span>)}
        <span className="cs-bar cs-A" aria-hidden />
        <span className="cs-cg">{v.games[0]}</span>
        <b className="cs-cp"><span key={v.points[0]} className="cs-roll">{v.points[0]}</span></b>
        <span className="cs-dash" aria-hidden>–</span>
        <b className="cs-cp"><span key={v.points[1]} className="cs-roll">{v.points[1]}</span></b>
        <span className="cs-cg">{v.games[1]}</span>
        <span className="cs-bar cs-B" aria-hidden />
      </button>
    ),
    over: typeof document === "undefined" ? null : open ? createPortal(sheet, document.fullscreenElement ?? document.body) : note ? createPortal(
      <div className={`cs-toast${note.bad ? " is-bad" : ""}`} role="status"><span>{note.text}</span></div>,
      document.fullscreenElement ?? document.body) : null,
  };
}

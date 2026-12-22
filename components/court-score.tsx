"use client";

/** The running game's score on the VAR pages (2026-12-19): a chip with the score on the live page's bar and in the
 *  replay console's action row (so also beside the 3D pane), and a sheet behind it with +1 per team, Undo and the
 *  way to the game page. The score is kept by the court computer under this site's /court (padel_analytics
 *  inout/court_web: GET / POST /court/api/score, the live feed /court/api/events), the same as its own game page and
 *  the players' watches. Shown only while that computer records a game whose cameras go to THIS court
 *  (`var_court`); anything else -- no court computer (the public clone, a local dev server), no game, no court rights,
 *  another court -- shows nothing. */

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Activity, Undo2, X } from "lucide-react";
import { useT } from "@/lib/i18n/client";
import type { Key } from "@/lib/i18n/dictionary";
import type { TFn } from "@/lib/i18n/translate";
import { teamName } from "@/lib/team-name";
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
  last_point?: { team: Team; why: string; ended?: string | null } | null;
};
type Feed = { type: string; phase?: string; var_court?: string | null; score?: View | null } & Partial<View>;

const URL_SCORE = "/court/api/score";
const URL_FEED = "/court/api/events";
const HEAD = { "X-Padel": "1" };
/** Why the last point was given (the court computer's word -> dictionary key); an unknown word shows as it is. */
const WHY: Record<string, Key> = { out: "score.why.out", "double bounce": "score.why.double", tap: "score.why.tap" };

const nameOf = (v: View, team: Team, t: TFn) => teamName(v.names?.[team], team, t);
const line = (v: View, t: TFn) =>
  v.winner
    ? t("score.wins", { team: nameOf(v, v.winner, t) })
    : t("score.line", { a: v.games[0], b: v.games[1], x: v.points[0], y: v.points[1] });

/** The score of the game on `court`, live; null while there is none to show. */
export function useCourtScore(court: string): View | null {
  const [view, setView] = useState<View | null>(null);
  useEffect(() => {
    let es: EventSource | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let done = false;
    const close = () => { es?.close(); es = null; };
    const later = (ms: number) => { clearTimeout(timer); timer = setTimeout(check, ms); };
    const ours = (d: { phase?: string; var_court?: string | null }) => d.phase === "recording" && d.var_court === court;
    async function check() {
      if (done || document.visibilityState !== "visible") return;
      try {
        const r = await fetch(URL_SCORE, { headers: HEAD, cache: "no-store", credentials: "same-origin" });
        if (done) return;
        // no court computer behind this site (404), or no rights on it (401 / 403): nothing to show, ever
        if (r.status === 404 || r.status === 401 || r.status === 403) { setView(null); return; }
        if (!r.ok) { setView(null); return later(60000); }      // the court computer is off: look again later
        const d = await r.json();
        if (done) return;
        if (ours(d) && d.score) { setView(d.score); listen(); } else { setView(null); later(15000); }
      } catch { if (!done) { setView(null); later(60000); } }
    }
    function listen() {
      if (es) return;
      es = new EventSource(URL_FEED);
      es.onmessage = (m) => {
        let e: Feed;
        try { e = JSON.parse(m.data); } catch { return; }
        if (e.type === "score") setView(e as View);
        else if (e.type === "snapshot" || e.type === "phase") {
          if (!ours(e)) { close(); setView(null); later(5000); }
          else if (e.type === "snapshot" && e.score) setView(e.score);
        }
      };
      es.onerror = () => { if (es && es.readyState === EventSource.CLOSED) { close(); later(15000); } };
    }
    const seen = () => {
      if (document.visibilityState === "visible") { if (!es) check(); }
      else { close(); clearTimeout(timer); }
    };
    document.addEventListener("visibilitychange", seen);
    check();
    return () => { done = true; close(); clearTimeout(timer); document.removeEventListener("visibilitychange", seen); };
  }, [court]);
  return view;
}

/** The court computer's own refusal words (`error`) are shown as they come; `fallback` when it says none. */
async function send(body: object, fallback: string) {
  const r = await fetch(URL_SCORE, {
    method: "POST", credentials: "same-origin", cache: "no-store",
    headers: { ...HEAD, "Content-Type": "application/json" }, body: JSON.stringify(body),
  });
  if (!r.ok) {
    const d = await r.json().catch(() => ({}));
    throw Error(d.error || fallback);
  }
}

/** The chip and its sheet. `variant`: where it sits (the live page's bar, the replay console's action row). */
export function CourtScore({ court, variant }: { court: string; variant: "live" | "replay" }) {
  const view = useCourtScore(court);
  const t = useT();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ text: string; undo: boolean; bad?: boolean } | null>(null);
  const want = useRef<{ team: Team; n: number } | null>(null);
  const first = useRef<HTMLButtonElement>(null);
  const chip = useRef<HTMLButtonElement>(null);

  // a point we asked for, once the feed has it: "Point to Reds · Games 2–1 · 15–0", with Undo
  useEffect(() => {
    const w = want.current;
    if (!view || !w || (view.points_played ?? 0) <= w.n) return;
    want.current = null;
    setNote({ text: t("score.pointTo", { team: nameOf(view, w.team, t), line: line(view, t) }), undo: true });
  }, [view, t]);
  useEffect(() => {
    if (!note) return;
    const t = setTimeout(() => setNote(null), 6000);
    return () => clearTimeout(t);
  }, [note]);
  useEffect(() => {
    if (!open) return;
    first.current?.focus({ preventScroll: true });
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") { setOpen(false); chip.current?.focus(); } };
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  }, [open]);
  // the game ended with the sheet open: it stays closed for the next one (adjusted while rendering, not in an effect)
  const [had, setHad] = useState(view !== null);
  if ((view !== null) !== had) {
    setHad(view !== null);
    if (!view) setOpen(false);
  }

  if (!view) return null;
  const v = view;

  async function point(team: Team) {
    setBusy(true);
    want.current = { team, n: v.points_played ?? 0 };
    try { await send({ action: "point", team }, t("score.courtRefused")); }
    catch (e) { want.current = null; setNote({ text: e instanceof Error ? e.message : t("score.notTaken"), undo: false, bad: true }); }
    finally { setTimeout(() => setBusy(false), 350); }
  }
  async function undo() {
    setBusy(true);
    try { await send({ action: "undo" }, t("score.courtRefused")); setNote({ text: t("score.undone"), undo: false }); }
    catch (e) { setNote({ text: e instanceof Error ? e.message : t("score.notTaken"), undo: false, bad: true }); }
    finally { setTimeout(() => setBusy(false), 350); }
  }

  const sets = v.sets ?? [];
  const lp = v.last_point;
  const sheet = (
    <div className="cs-layer" onClick={(e) => { if (e.target === e.currentTarget) setOpen(false); }}>
      <div className="cs-sheet" role="dialog" aria-modal="false" aria-label={t("score.title")}>
        <div className="cs-head">
          <span className="cs-title">{t("score.title")}</span>
          {v.tiebreak && <span className="cs-badge">{v.match_tiebreak ? t("score.matchTiebreak") : t("score.tiebreak")}</span>}
          {v.golden_point && <span className="cs-badge">{t("score.golden")}</span>}
          <button className="cs-close" onClick={() => setOpen(false)} aria-label={t("score.closeSheet")}><X aria-hidden /></button>
        </div>
        <div className="cs-board">
          {(["A", "B"] as Team[]).map((team, i) => (
            <div key={team} className={`cs-row cs-${team}`}>
              <span className="cs-bar" aria-hidden />
              <span className="cs-name">{nameOf(v, team, t)}</span>
              <span className="cs-sets">{sets.map((s, k) => <span key={k}>{s[i]}</span>)}</span>
              <span className="cs-games" aria-label={t("score.games")}><span key={v.games[i]} className="cs-roll">{v.games[i]}</span></span>
              <b className="cs-pts" aria-label={t("score.points")}><span key={v.points[i]} className="cs-roll">{v.winner ? "–" : v.points[i]}</span></b>
              <button ref={i === 0 ? first : undefined} className={`cs-plus cs-${team}`} disabled={busy || !!v.winner}
                onClick={() => point(team)} aria-label={t("score.pointFor", { team: nameOf(v, team, t) })}>+1</button>
            </div>
          ))}
        </div>
        <div className="cs-foot">
          <button className="cs-undo" onClick={undo} disabled={busy || !(v.points_played ?? 0)}><Undo2 aria-hidden />{t("c.undo")}</button>
          <span className="cs-last">
            {v.winner
              ? t("score.wins", { team: nameOf(v, v.winner, t) })
              : lp
                ? t("score.last", { team: nameOf(v, lp.team, t), why: WHY[lp.why] ? t(WHY[lp.why]) : lp.why })
                : ""}
          </span>
          <a className="cs-game" href="/court/#/live"><Activity aria-hidden />{t("score.gamePage")}</a>
        </div>
        {note && (
          <div className={`cs-note${note.bad ? " is-bad" : ""}`} role="status">
            <span>{note.text}</span>
            {note.undo && <button onClick={() => { setNote(null); undo(); }}><Undo2 aria-hidden />{t("c.undo")}</button>}
          </div>
        )}
      </div>
    </div>
  );

  return (
    <>
      <button ref={chip} className={`cs-chip cs-${variant}`} aria-expanded={open} aria-haspopup="dialog"
        onClick={() => setOpen(!open)} title={t("score.chipTip")}
        aria-label={t("score.chipAria", { a: nameOf(v, "A", t), ga: v.games[0], pa: v.points[0], b: nameOf(v, "B", t), gb: v.games[1], pb: v.points[1] })}>
        <span className="cs-bar cs-A" aria-hidden />
        <span className="cs-cg">{v.games[0]}</span>
        <b className="cs-cp"><span key={v.points[0]} className="cs-roll">{v.points[0]}</span></b>
        <span className="cs-dash" aria-hidden>–</span>
        <b className="cs-cp"><span key={v.points[1]} className="cs-roll">{v.points[1]}</span></b>
        <span className="cs-cg">{v.games[1]}</span>
        <span className="cs-bar cs-B" aria-hidden />
      </button>
      {open && typeof document !== "undefined" && createPortal(sheet, document.fullscreenElement ?? document.body)}
      {!open && note && typeof document !== "undefined" && createPortal(
        <div className={`cs-toast${note.bad ? " is-bad" : ""}`} role="status"><span>{note.text}</span></div>,
        document.fullscreenElement ?? document.body)}
    </>
  );
}

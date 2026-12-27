"use client";

import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { Loader2, Pause, Play, RotateCcw, ScanSearch, SlidersHorizontal, Smartphone, ZoomOut } from "lucide-react";
import { courtHeaders } from "@/lib/court-screen";
import { useT } from "@/lib/i18n/client";
import type { TFn } from "@/lib/i18n/translate";
import { gameWatched } from "@/lib/kept";
import { courtOf, touchedRallies, type Rally } from "@/lib/touched-points";
import { useMedia, useWhenGone } from "./page-hooks";
import "./easy-deck.css";

/**
 * THE REPLAY FOR PLAYERS (2026-12-26, the UX review: about forty buttons, and they need five). Last rally again, Pause, Slow, Closer, Save to my
 * phone; the referees' whole deck is behind "More tools", one touch away and one touch back. On a court's own screen and on phones; tablets and
 * computers have the whole deck, as the founder decided. It asks nothing of the player that the whole deck does not: the console
 * (components/replay-console.tsx) does the work, this only draws the keys.
 */
const PHONE = "(max-width: 639px), (max-height: 520px) and (min-width: 480px) and (orientation: landscape)";
export const usePhone = () => useMedia(PHONE);

/** The court website is asked for the touched points this often while somebody looks, and once in a minute where it had none. */
const ASK_MS = 10_000;
const REST_MS = 60_000;

/** The rallies of this court's game that were given by a touch, the oldest first; empty where no court computer answers, or it plays on another
 *  court. `on`: only where they are drawn; `score`: the score just shown, a new one asks at once. */
export function useRallies(court: string, on: boolean, score = ""): Rally[] {
  const [list, setList] = useState<Rally[]>([]);
  useEffect(() => {
    if (!on) return;
    let gone = false;
    let timer: ReturnType<typeof setTimeout>;
    const game = gameWatched(window.location.search);
    const ask = async () => {
      let next = REST_MS;
      try {
        if (document.hidden) next = ASK_MS;
        else {
          const get = async (url: string) => {
            const r = await fetch(url, { headers: courtHeaders(), cache: "no-store", credentials: "same-origin", redirect: "manual", signal: AbortSignal.timeout?.(8000) });
            return r.ok ? await r.json() : null;
          };
          const said = await get(`/court/api/points${game ? `?game=${game}` : ""}`);
          // (it says its court in its own link into this replay; where it has none, the running game does)
          let at = courtOf(said);
          if (!at && said?.points?.length) at = (await get("/court/api/score"))?.var_court ?? null;
          if (gone) return;
          const mine = at === court ? touchedRallies(said) : [];
          setList((was) => (was.length === mine.length && was.at(-1)?.key === mine.at(-1)?.key && was.at(-1)?.score === mine.at(-1)?.score ? was : mine));
          if (mine.length || said?.running) next = ASK_MS;
        }
      } catch {
        // (no court website here, or it is away)
      }
      if (!gone) timer = setTimeout(ask, next);
    };
    void ask();
    return () => {
      gone = true;
      clearTimeout(timer);
    };
  }, [court, on, score]);
  return list;
}

/** "12 s ago", "3 min ago". */
export function agoWords(ms: number, t: TFn): string {
  const s = Math.max(0, Math.round(ms / 1000));
  return s < 90 ? t("ez.ago", { n: s }) : t("ez.agoMin", { n: Math.round(s / 60) });
}

export type EasyProps = {
  ready: boolean;
  playing: boolean;
  rate: number;
  closer: boolean;
  saving: boolean;
  /** What "again" plays, and the moment on screen; `newest`: the last one there is. */
  again: { from: number; to: number; rally: Rally | null } | null;
  chosen: string | null;
  wall: number | null;
  newest: number | null;
  /** The points one can choose, the newest first. */
  rallies: Rally[];
  onAgain: () => void;
  onRally: (r: Rally) => void;
  onPlay: () => void;
  onSlow: () => void;
  onCloser: () => void;
  onSave: () => void;
  onMore: () => void;
  onDrag: { start: () => void; to: (ms: number) => void; end: (ms: number) => void };
  children?: ReactNode;
};

export function EasyDeck(p: EasyProps) {
  const t = useT();
  const off = !p.ready;
  return (
    <div className="ez" data-easy>
      <EasyLine {...p} />
      <div className="ez-keys">
        <button type="button" className="ez-key ez-again" onClick={p.onAgain} disabled={off}>
          <RotateCcw aria-hidden strokeWidth={2.6} />
          <span>{t(p.chosen ? "ez.againThis" : "ez.again")}</span>
        </button>
        <button type="button" className="ez-key ez-play" onClick={p.onPlay} disabled={off}>
          {p.playing ? <Pause aria-hidden fill="currentColor" strokeWidth={0} /> : <Play aria-hidden fill="currentColor" strokeWidth={0} />}
          <span>{t(p.playing ? "c.pause" : "c.play")}</span>
        </button>
        <button type="button" className="ez-key ez-slow" onClick={p.onSlow} disabled={off} aria-pressed={p.rate !== 1}>
          {/* the slow motion sign of a recorder's keys: a bar and an arrow */}
          <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden>
            <rect x="3.5" y="4.5" width="3.4" height="15" rx="1" />
            <path d="M10 5.6c0-.9 1-1.5 1.8-1l10 6.4c.7.5.7 1.5 0 2l-10 6.4c-.8.5-1.8-.1-1.8-1z" />
          </svg>
          <span>{t(p.rate < 0.5 ? "ez.slower" : "ez.slow")}</span>
          <i aria-hidden data-on={p.rate === 1 ? 0 : p.rate < 0.5 ? 2 : 1} />
        </button>
        <button type="button" className="ez-key ez-closer" onClick={p.onCloser} disabled={off} aria-pressed={p.closer}>
          {p.closer ? <ZoomOut aria-hidden strokeWidth={2} /> : <ScanSearch aria-hidden strokeWidth={2} />}
          <span>{t(p.closer ? "ez.whole" : "ez.closer")}</span>
        </button>
        <button type="button" className="ez-key ez-save" onClick={p.onSave} disabled={off || p.saving}>
          {p.saving ? <Loader2 className="animate-spin" aria-hidden /> : <Smartphone aria-hidden strokeWidth={2.2} />}
          <span>{t(p.saving ? "rc.saving" : "ez.save")}</span>
        </button>
      </div>
      {p.rallies.length > 0 && (
        <div className="ez-points" role="group" aria-label={t("ez.earlier")}>
          <span className="ez-label">{t("ez.earlier")}</span>
          <div className="no-scrollbar">
            {p.rallies.map((r) => (
              <button key={r.key} type="button" className={`ez-point${r.team ? ` is-${r.team.toLowerCase()}` : ""}`} aria-pressed={(p.chosen ?? p.again?.rally?.key) === r.key} onClick={() => p.onRally(r)} disabled={off}>
                <b className="display">{r.score || "·"}</b>
                <small>{p.newest === null ? "" : agoWords(p.newest - r.at, t)}</small>
              </button>
            ))}
          </div>
        </div>
      )}
      <button type="button" className="ez-more" onClick={p.onMore}>
        <SlidersHorizontal aria-hidden />
        <b>{t("ez.more")}</b>
        <span>{t("ez.moreWhat")}</span>
      </button>
      {p.children}
    </div>
  );
}

/** The minute round the rally as one line to pull: where it lies, and where the picture is. */
function EasyLine({ again, wall, newest, ready, onDrag }: EasyProps) {
  const t = useT();
  const box = useRef<HTMLDivElement>(null);
  /** Where the finger holds it (the picture follows a little later). */
  const [held, setHeld] = useState<number | null>(null);
  const holding = useRef<number | null>(null);
  useWhenGone(() => {
    if (holding.current !== null) onDrag.end(holding.current);
  });
  const at = held ?? wall;
  if (at === null || newest === null) return <div className="ez-line is-empty" aria-hidden />;
  // it shows the rally with a little round it, and always the picture; near the end it goes on to "now"
  let from = Math.min(at, (again?.from ?? newest - 20_000) - 4000);
  let to = Math.min(newest, Math.max(at, (again?.to ?? newest) + 8000));
  if (newest - to < 40_000) to = newest;
  if (to - from < 20_000) from = to - 20_000;
  const pct = (ms: number) => Math.min(100, Math.max(0, (100 * (ms - from)) / (to - from)));
  const timeAt = (e: PointerEvent) => {
    const r = box.current!.getBoundingClientRect();
    return from + Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)) * (to - from);
  };
  const go = (ms: number, how: "to" | "end") => {
    holding.current = how === "end" ? null : ms;
    setHeld(how === "end" ? null : ms);
    onDrag[how](ms);
  };
  const key = (e: KeyboardEvent) => {
    const step = { ArrowLeft: -1000, ArrowDown: -1000, ArrowRight: 1000, ArrowUp: 1000 }[e.key];
    if (!step || !ready) return;
    e.preventDefault();
    e.stopPropagation();
    onDrag.start();
    onDrag.end(Math.min(to, Math.max(from, at + step)));
  };
  return (
    <div className="ez-line">
      <div
        ref={box}
        className="ez-rail"
        role="slider"
        tabIndex={0}
        aria-label={t("ez.line")}
        aria-valuemin={0}
        aria-valuemax={Math.round((to - from) / 1000)}
        aria-valuenow={Math.round((at - from) / 1000)}
        aria-valuetext={newest - at < 3000 ? t("ez.now") : agoWords(newest - at, t)}
        onKeyDown={key}
        onPointerDown={(e) => {
          if (e.button || !ready) return;
          box.current!.setPointerCapture(e.pointerId);
          onDrag.start();
          go(timeAt(e), "to");
        }}
        onPointerMove={(e) => holding.current !== null && go(timeAt(e), "to")}
        onPointerUp={(e) => holding.current !== null && go(timeAt(e), "end")}
        onPointerCancel={() => holding.current !== null && go(holding.current, "end")}
      >
        {again && <i className="ez-rally" style={{ left: `${pct(again.from)}%`, right: `${100 - pct(again.to)}%` }} />}
        <i className="ez-played" style={{ left: `${pct(Math.max(from, Math.min(again?.from ?? from, at)))}%`, right: `${100 - pct(at)}%` }} />
        <i className="ez-head" style={{ left: `${pct(at)}%` }} />
      </div>
      <div className="ez-ends" aria-hidden>
        <span>{agoWords(newest - from, t)}</span>
        <span>{newest - to < 3000 ? t("ez.now") : agoWords(newest - to, t)}</span>
      </div>
    </div>
  );
}

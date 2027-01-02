"use client";

import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { Box, ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, Ellipsis, Eye, Loader2, Pause, Pencil, Play, RotateCcw, RotateCw, Smartphone, ZoomIn, ZoomOut } from "lucide-react";
import { courtHeaders } from "@/lib/court-screen";
import { Hold, keysNow, keysOf, lineOf, placeOf, scaleOf, type EasyKey, type LineGame } from "@/lib/easy-keys";
import { useT } from "@/lib/i18n/client";
import type { TFn } from "@/lib/i18n/translate";
import { fmtClock } from "@/lib/time";
import { gameWatched } from "@/lib/kept";
import { courtOf, rallyName, touchedRallies, type Rally } from "@/lib/touched-points";
import { useMedia, useWhenGone } from "./page-hooks";
import "./easy-deck.css";

/**
 * THE REPLAY FOR PLAYERS (2026-12-26, the UX review: about forty buttons, and they need five). Last rally again, Pause, Slow, Closer, 3D (the founder,
 * 29 December), Save to my phone. On a phone the referees' whole deck is behind "More", one touch away and one touch back; the court's own screen has one
 * replay page (2 January 2027, the founder: "why is there like 3 different replay pages"): Drawings and the pen stand in the row, and there is no "More".
 * Above the keys the whole game on one line, to pull as in every video. While the picture STANDS four of
 * them make room for the steps: a second and a picture, back and on (30 December; the row's rules are in lib/easy-keys.ts). On a court's own screen and
 * on phones; tablets and computers have the whole deck, as the founder decided. It asks nothing of the player that the whole deck does not: the console
 * (components/replay-console.tsx) does the work, this only draws the keys.
 *
 * Its look is the START page's (28 December 2026, the founder: "minimalistic, modern, expensive looking like the game start page"; the court
 * website's static/start.css says the rules): near-black, Inter, three strengths of white, what is chosen is white, no boxes. The one thing with a
 * colour is what one comes here for: the last rally again.
 */
const PHONE = "(max-width: 639px), (max-height: 520px) and (min-width: 480px) and (orientation: landscape)";
export const usePhone = () => useMedia(PHONE);

/** The court website is asked for the touched points this often while somebody looks, and once in a minute where it had none. */
const ASK_MS = 10_000;
const REST_MS = 60_000;

/** The rallies of this court's game that were given by a touch, the oldest first; empty where no court computer answers, or it plays on another
 *  court. `began`: when that game began; `over`: it is not on any more, and `end`: when it was stopped. (The game that is watched again, else the one that
 *  is on, else the last one.) `on`: only where they are drawn; `score`: the score just shown, a new one asks at once. */
export function useRallies(court: string, on: boolean, score = ""): { list: Rally[]; began: number | null; over: boolean; end: number | null } {
  const [list, setList] = useState<Rally[]>([]);
  const [began, setBegan] = useState<number | null>(null);
  const [over, setOver] = useState(false);
  const [end, setEnd] = useState<number | null>(null);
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
            // (the court computer is away for a moment: what was known stays)
            if (r.status >= 500) throw new Error(String(r.status));
            return r.ok ? await r.json() : null;
          };
          const said = await get(`/court/api/points${game ? `?game=${game}` : ""}`);
          // (it says its court in its own link into this replay; where it has none, the running game does)
          let at = courtOf(said);
          if (!at && (said?.points?.length || said?.running)) at = (await get("/court/api/score"))?.var_court ?? null;
          if (gone) return;
          const mine = at === court ? touchedRallies(said) : [];
          const when = (s: unknown) => (at === court && typeof s === "number" && s > 0 ? Math.round(s * 1000) : null);
          setBegan(when(said?.t_go));
          setEnd(when(said?.t_end));
          setOver(!said?.running);
          setList((was) => (was.length === mine.length && was.at(-1)?.key === mine.at(-1)?.key && was.at(-1)?.score === mine.at(-1)?.score ? was : mine));
          if (mine.length || said?.running) next = ASK_MS;
        }
      } catch {
        next = ASK_MS;
      }
      if (!gone) timer = setTimeout(ask, next);
    };
    void ask();
    return () => {
      gone = true;
      clearTimeout(timer);
    };
  }, [court, on, score]);
  return { list, began, over, end };
}

/** "12 s ago", "3 min ago", "2 h ago". */
export function agoWords(ms: number, t: TFn): string {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s >= 5400) return t("ez.agoHour", { n: Math.round(s / 3600) });
  return s < 90 ? t("ez.ago", { n: s }) : t("ez.agoMin", { n: Math.round(s / 60) });
}

export type EasyProps = {
  ready: boolean;
  playing: boolean;
  /** Somebody stopped it. (`playing` is also false for the moment a jump loads: the keys must not change for that.) */
  stands: boolean;
  rate: number;
  closer: boolean;
  /** The 3D is open; `on3d` is missing where no security camera sees the court. */
  model: boolean;
  on3d?: () => void;
  saving: boolean;
  /** It is drawn on the player's own phone. */
  phone: boolean;
  /** What "again" plays, and the moment on screen; `newest`: the last one there is. */
  again: { from: number; to: number; rally: Rally | null } | null;
  chosen: string | null;
  wall: number | null;
  newest: number | null;
  /** So much later than `newest` is it now: no camera sends any more (ms, else 0). */
  late: number;
  /** The oldest picture there is, and the game the picture is in (null: none that is known): the line covers it all. */
  oldest: number | null;
  game: LineGame | null;
  /** The picture runs at the newest moment; and the way there (not drawn while the picture is in a game that is over: there other people play now). */
  live: boolean;
  liveWord: string;
  onLive: () => void;
  /** The court's own screen: no "More", and these two in the row (`drawings`: null where nobody makes any). */
  one?: { drawings: { on: boolean; press: () => void } | null; pen: { on: boolean; press: () => void } };
  /** The points one can choose, the newest first; `marks`: all of them, as the line shows them. */
  rallies: Rally[];
  marks: Rally[];
  onAgain: () => void;
  onRally: (r: Rally) => void;
  onPlay: () => void;
  /** So many seconds, and one picture, back or on: every camera on the page goes along. */
  onSecond: (seconds: number) => void;
  onPicture: (n: 1 | -1) => void;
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
  const [again, ago] = [p.chosen ?? p.again?.rally?.key, (r: Rally) => (p.newest === null ? "" : agoWords(p.newest - r.at + p.late, t))];
  const has3d = !!p.on3d;
  const what = { has3d, one: !!p.one, drawings: !!p.one?.drawings };
  const now = keysNow({ stands: p.stands, model: p.model, ...what }), mine = keysOf(what);
  const row = useRef<HTMLDivElement>(null);
  const [hold] = useState(() => new Hold());
  // The keys that go: a finger that still holds one steps no further, and the keyboard goes on at Play, the one that stays.
  const which = now.join();
  useLayoutEffect(() => {
    hold.stop();
    if (document.activeElement?.matches(".ez-key.is-off")) row.current?.querySelector<HTMLElement>(".ez-play")?.focus({ preventScroll: true });
  }, [which, hold]);
  useWhenGone(() => hold.stop());
  /** A round key with its word under it. `full`: what it says to whoever does not see it, where the word is short. All of them are always there, two in
   *  one place, and only `now` is seen: the row is as high as its longest word in either state, so nothing moves when it changes. */
  const key = (name: EasyKey, icon: ReactNode, word: string, press: () => void, more?: { on?: boolean; full?: string; rest?: boolean; holds?: boolean }) => {
    if (!mine.includes(name)) return null;
    const holding = more?.holds && {
      onPointerDown: (e: PointerEvent) => { if (!e.button) hold.start(press); },
      onPointerUp: () => hold.stop(),
      onPointerLeave: () => hold.stop(),
      onPointerCancel: () => hold.stop(),
      onContextMenu: (e: { preventDefault: () => void }) => e.preventDefault(), // (a long touch asks for a menu)
    };
    return (
      <button type="button" className={`ez-key ez-${name}${now.includes(name) ? "" : " is-off"}`} style={{ gridColumn: placeOf(name, what) }} onClick={more?.holds ? () => { if (hold.counts()) press(); } : press} disabled={more?.rest ?? off} aria-pressed={more?.on} aria-label={more?.full} title={more?.full} {...holding}>
        <i>{icon}</i>
        <span>{word}</span>
      </button>
    );
  };
  return (
    <div className="ez" data-easy data-screen={p.one ? "" : undefined}>
      <EasyLine {...p} />
      {p.rallies.length > 0 && (
        <div className="ez-points no-scrollbar" role="group" aria-label={t("ez.earlier")}>
          {/* (the oldest first, as on the line over them) */}
          {[...p.rallies].reverse().map((r) => (
            <button key={r.key} type="button" className={`ez-point${r.team ? ` is-${r.team.toLowerCase()}` : ""}`} aria-pressed={again === r.key} aria-label={`${rallyName(r, t) || t("ez.earlier")}, ${ago(r)}`} onClick={() => p.onRally(r)} disabled={off}>
              {/* (a game or a set that ended with it: its number is another kind of number) */}
              {r.score && r.ended && <i>{t(r.ended === "game" ? "ez.gameWord" : "ez.setWord")}</i>}
              <b>{r.score || "·"}</b>
              <small>{ago(r)}</small>
            </button>
          ))}
        </div>
      )}
      <button type="button" className="ez-again" onClick={p.onAgain} disabled={off}>
        <RotateCcw aria-hidden strokeWidth={2} />
        <span>{t(p.chosen ? "ez.againThis" : "ez.again")}</span>
      </button>
      <div className={`ez-keys${has3d ? "" : " no-3d"}`} ref={row}>
        {key("closer", p.closer ? <ZoomOut aria-hidden strokeWidth={1.7} /> : <ZoomIn aria-hidden strokeWidth={1.7} />, t(p.closer ? "ez.whole" : "ez.closer"), p.onCloser, { on: p.closer })}
        {key("slow", <b>{p.rate < 0.5 ? "¼" : "½"}</b>, t("ez.slow"), p.onSlow, { on: p.rate !== 1, full: t(p.rate < 0.5 ? "ez.slower" : "ez.slow") })}
        {key("back1", <ChevronsLeft aria-hidden strokeWidth={1.7} />, t("ez.seconds", { n: 1 }), () => p.onSecond(-1), { full: t("ez.secondBack") })}
        {key("3d", <Box aria-hidden strokeWidth={1.7} />, "3D", () => p.on3d?.(), { on: p.model, full: t("rc.moment3d") })}
        {key("frameback", <ChevronLeft aria-hidden strokeWidth={1.7} />, t("ez.frame"), () => p.onPicture(-1), { full: t("rc.stepBack"), holds: true })}
        {key("play", p.playing ? <Pause aria-hidden fill="currentColor" strokeWidth={0} /> : <Play aria-hidden fill="currentColor" strokeWidth={0} />, t(p.playing ? "c.pause" : "c.play"), p.onPlay)}
        {key("frameon", <ChevronRight aria-hidden strokeWidth={1.7} />, t("ez.frame"), () => p.onPicture(1), { full: t("rc.stepFwd"), holds: true })}
        {key("on1", <ChevronsRight aria-hidden strokeWidth={1.7} />, t("ez.seconds", { n: 1 }), () => p.onSecond(1), { full: t("ez.secondOn") })}
        {key("save", p.saving ? <Loader2 className="animate-spin" aria-hidden /> : <Smartphone aria-hidden strokeWidth={1.7} />, t(p.saving ? "rc.saving" : p.phone ? "c.save" : "ez.toPhone"), p.onSave, { full: t(p.saving ? "rc.saving" : "ez.save"), rest: off || p.saving })}
        {key("drawings", <Eye aria-hidden strokeWidth={1.7} />, t("rc.drawings"), () => p.one?.drawings?.press(), { on: p.one?.drawings?.on, full: t("rc.drawingsTip") })}
        {key("pen", <Pencil aria-hidden strokeWidth={1.7} />, t(p.one?.pen.on ? "rc.done" : "rc.annotate"), () => p.one?.pen.press(), { on: p.one?.pen.on })}
        {key("more", <Ellipsis aria-hidden strokeWidth={2.2} />, t("ez.moreShort"), p.onMore, { full: `${t("ez.more")}: ${t("ez.moreWhat")}`, rest: false })}
      </div>
      {p.children}
    </div>
  );
}

/** The whole game as one line to pull, as every video has it (2 January 2027, the founder: "roll back, you know, YouTube kind"): ten seconds back and on
 *  beside it (one second while the picture stands), "Live" at its end, the rallies brighter on it, and over the finger the time it stands on. */
function EasyLine({ wall, newest, oldest, game, late, live, liveWord, marks, ready, stands, onDrag, onSecond, onLive }: EasyProps) {
  const t = useT();
  const box = useRef<HTMLDivElement>(null);
  /** Where the finger holds it (the picture follows a little later), and the line as it was then: under a finger it stays as it is, whatever is heard of
   *  the game meanwhile, and wherever the picture has gone. */
  const [held, setHeld] = useState<{ ms: number; from: number; to: number; over: boolean } | null>(null);
  const holding = useRef<typeof held>(null);
  useWhenGone(() => {
    if (holding.current) onDrag.end(holding.current.ms);
  });
  const at = held?.ms ?? wall;
  if (at === null || newest === null) return <div className="ez-line is-empty" aria-hidden />;
  const { from, to, over } = held ?? { ...lineOf({ game, oldest, newest, at }), over: !!game?.end };
  const scale = scaleOf({ from, to }, !over);
  // (to a thousandth of the line: it is not painted again for every picture that is shown)
  const pct = (ms: number) => Math.round(1000 * scale.place(ms)) / 10;
  const timeAt = (e: PointerEvent) => {
    const r = box.current!.getBoundingClientRect();
    return scale.moment((e.clientX - r.left) / r.width);
  };
  const hold = (ms: number) => {
    holding.current = { ms, from, to, over };
    setHeld(holding.current);
    onDrag.to(ms);
  };
  const drop = (ms: number) => {
    holding.current = null;
    setHeld(null);
    onDrag.end(ms);
    // (let go at its very end: "now", and it goes on with it)
    if (ms >= to && !over) onLive();
  };
  const key = (e: KeyboardEvent) => {
    const step = { ArrowLeft: -1000, ArrowDown: -1000, ArrowRight: 1000, ArrowUp: 1000 }[e.key];
    if (!step || !ready) return;
    e.preventDefault();
    e.stopPropagation();
    onDrag.start();
    onDrag.end(Math.min(to, Math.max(from, at + step)));
  };
  const by = stands ? 1 : 10;
  const jump = (n: 1 | -1) => {
    const said = t(stands ? (n < 0 ? "ez.secondBack" : "ez.secondOn") : n < 0 ? "rc.back10" : "rc.fwd10");
    return (
      <button type="button" className="ez-jump" onClick={() => onSecond(n * by)} disabled={!ready || (n > 0 && live)} aria-label={said} title={said}>
        {n < 0 ? <RotateCcw aria-hidden strokeWidth={1.5} /> : <RotateCw aria-hidden strokeWidth={1.5} />}
        <b aria-hidden>{by}</b>
      </button>
    );
  };
  return (
    <div className="ez-line">
      {jump(-1)}
      <div
        ref={box}
        className="ez-rail"
        role="slider"
        tabIndex={0}
        aria-label={t("ez.line")}
        aria-valuemin={0}
        aria-valuemax={Math.round((to - from) / 1000)}
        aria-valuenow={Math.round((at - from) / 1000)}
        aria-valuetext={newest - at + late < 3000 ? t("ez.now") : agoWords(newest - at + late, t)}
        onKeyDown={key}
        onPointerDown={(e) => {
          if (e.button || !ready) return;
          box.current!.setPointerCapture(e.pointerId);
          onDrag.start();
          hold(timeAt(e));
        }}
        onPointerMove={(e) => holding.current && hold(timeAt(e))}
        onPointerUp={(e) => holding.current && drop(timeAt(e))}
        onPointerCancel={() => holding.current && drop(holding.current.ms)}
      >
        {marks.map((r) => r.at > from && r.from < to && <i key={r.key} className="ez-rally" style={{ left: `${pct(r.from)}%`, right: `${100 - pct(r.at)}%` }} />)}
        <i className="ez-played" style={{ left: 0, right: `${100 - pct(at)}%` }} />
        <i className="ez-head" style={{ left: `${pct(at)}%` }} />
        {held && <b className="ez-when" style={{ left: `${pct(at)}%` }} aria-hidden>{fmtClock(at)}</b>}
      </div>
      {jump(1)}
      {/* (no camera sends any more: how old the newest picture is) */}
      {!over && <button type="button" className="ez-live" aria-pressed={live} onClick={onLive} disabled={!ready} title={t("rc.goLiveTip")}>
        {late < 3000 && <i aria-hidden />}
        {late < 3000 ? liveWord : agoWords(late, t)}
      </button>}
    </div>
  );
}

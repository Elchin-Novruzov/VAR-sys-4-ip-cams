"use client";

import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { Box, ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, Ellipsis, Loader2, Pause, Play, RotateCcw, Smartphone, ZoomIn, ZoomOut } from "lucide-react";
import { courtHeaders } from "@/lib/court-screen";
import { Hold, keysNow, placeOf, type EasyKey } from "@/lib/easy-keys";
import { useT } from "@/lib/i18n/client";
import type { TFn } from "@/lib/i18n/translate";
import { gameWatched } from "@/lib/kept";
import { courtOf, rallyName, touchedRallies, type Rally } from "@/lib/touched-points";
import { useMedia, useWhenGone } from "./page-hooks";
import "./easy-deck.css";

/**
 * THE REPLAY FOR PLAYERS (2026-12-26, the UX review: about forty buttons, and they need five). Last rally again, Pause, Slow, Closer, 3D (the founder,
 * 29 December), Save to my phone; the referees' whole deck is behind "More tools", one touch away and one touch back. While the picture STANDS four of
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
  /** The points one can choose, the newest first. */
  rallies: Rally[];
  onAgain: () => void;
  onRally: (r: Rally) => void;
  onPlay: () => void;
  /** So many seconds, and one picture, back or on: every camera on the page goes along. */
  onSecond: (n: 1 | -1) => void;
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
  const now = keysNow({ stands: p.stands, model: p.model, has3d });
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
    const holding = more?.holds && {
      onPointerDown: (e: PointerEvent) => { if (!e.button) hold.start(press); },
      onPointerUp: () => hold.stop(),
      onPointerLeave: () => hold.stop(),
      onPointerCancel: () => hold.stop(),
      onContextMenu: (e: { preventDefault: () => void }) => e.preventDefault(), // (a long touch asks for a menu)
    };
    return (
      <button type="button" className={`ez-key ez-${name}${now.includes(name) ? "" : " is-off"}`} style={{ gridColumn: placeOf(name, has3d) }} onClick={more?.holds ? (e) => { if (hold.counts(e.detail)) press(); } : press} disabled={more?.rest ?? off} aria-pressed={more?.on} aria-label={more?.full} title={more?.full} {...holding}>
        <i>{icon}</i>
        <span>{word}</span>
      </button>
    );
  };
  return (
    <div className="ez" data-easy>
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
        {p.on3d && key("3d", <Box aria-hidden strokeWidth={1.7} />, "3D", p.on3d, { on: p.model, full: t("rc.moment3d") })}
        {key("frameback", <ChevronLeft aria-hidden strokeWidth={1.7} />, t("ez.frame"), () => p.onPicture(-1), { full: t("rc.stepBack"), holds: true })}
        {key("play", p.playing ? <Pause aria-hidden fill="currentColor" strokeWidth={0} /> : <Play aria-hidden fill="currentColor" strokeWidth={0} />, t(p.playing ? "c.pause" : "c.play"), p.onPlay)}
        {key("frameon", <ChevronRight aria-hidden strokeWidth={1.7} />, t("ez.frame"), () => p.onPicture(1), { full: t("rc.stepFwd"), holds: true })}
        {key("on1", <ChevronsRight aria-hidden strokeWidth={1.7} />, t("ez.seconds", { n: 1 }), () => p.onSecond(1), { full: t("ez.secondOn") })}
        {key("save", p.saving ? <Loader2 className="animate-spin" aria-hidden /> : <Smartphone aria-hidden strokeWidth={1.7} />, t(p.saving ? "rc.saving" : p.phone ? "c.save" : "ez.toPhone"), p.onSave, { full: t(p.saving ? "rc.saving" : "ez.save"), rest: off || p.saving })}
        {key("more", <Ellipsis aria-hidden strokeWidth={2.2} />, t("ez.moreShort"), p.onMore, { full: `${t("ez.more")}: ${t("ez.moreWhat")}`, rest: false })}
      </div>
      {p.children}
    </div>
  );
}

/** The minute round the rally as one line to pull: where it lies, and where the picture is. */
function EasyLine({ again, wall, newest, late, ready, onDrag }: EasyProps) {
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
  const since = (ms: number) => (newest - ms + late < 3000 ? t("ez.now") : agoWords(newest - ms + late, t));
  const [began, ends] = [since(from), since(to)];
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
      <span aria-hidden>{began}</span>
      <div
        ref={box}
        className="ez-rail"
        role="slider"
        tabIndex={0}
        aria-label={t("ez.line")}
        aria-valuemin={0}
        aria-valuemax={Math.round((to - from) / 1000)}
        aria-valuenow={Math.round((at - from) / 1000)}
        aria-valuetext={since(at)}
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
      {/* ("3 min ago" at both ends says nothing) */}
      {ends !== began && <span aria-hidden>{ends}</span>}
    </div>
  );
}

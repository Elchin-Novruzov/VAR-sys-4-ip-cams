"use client";

import { useEffect, useState, type ReactNode } from "react";
import { useSearchParams } from "next/navigation";
import { ArrowLeft, TriangleAlert } from "lucide-react";
import { gameWatched } from "@/lib/kept";
import { useT } from "@/lib/i18n/client";
import { useCourtSite, useGamePage } from "./site-mode";

/** Left alone this long, the screen goes back there by itself: the next players find the game, not a paused replay. */
const AWAY_MS = 180_000;
/** While a recording plays (the replay page says so: `data-plays`) it waits this long: whoever watches the game again does
 *  not touch the screen for minutes. Not for as long as it plays: a game is an hour, and the next group would find it. */
const WATCH_MS = 900_000;
/** The last seconds are counted on the button. */
const WARN_MS = 20_000;
/** An answer from the game's page takes this long at most, and without one it is asked again after so long. */
const ANSWER_MS = 3_000;
const AGAIN_MS = 5_000;

/** Whether the game's page would open now. While the network or the court computer is away the browser would show its
 *  own error page instead, and on that the screen stays: it has neither a button nor a clock that leads back. */
async function answers(game: string): Promise<boolean> {
  const at = new URL(game, window.location.href);
  // (a page on https cannot ask an http address, only go there)
  if (window.location.protocol === "https:" && at.protocol === "http:") return true;
  try {
    // (at another address the answer cannot be read, only that there is one; at this one the front door says 503 for a
    // court website that is not up, padel_analytics court_web/front.mjs)
    const mode = at.origin === window.location.origin ? "same-origin" : "no-cors";
    const r = await fetch(at, { method: "HEAD", mode, cache: "no-store", signal: AbortSignal.timeout?.(ANSWER_MS) });
    return r.type === "opaque" || r.status < 500;
  } catch {
    return false;
  }
}

const APPLE = () => /iP(ad|hone|od)/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);

/** Nobody leaves the court's screen from here, as on the game's own pages (court_web static/screen.js): no link that leads anywhere but to this
 *  website or the game's (`site`: beside this one, or at the address the screen came from), opens a window or downloads; no menu at a long press
 *  (it offers a search on the web). As an app the page has the whole glass; in a browser's window a touch asks for it (not on an iPad, which puts a
 *  cross and a clock over it). */
function useCourtScreen(site: string) {
  useEffect(() => {
    const game = new URL(`${site}/`, window.location.href).href; // (as a browser writes it in a link: without ":80")
    const leaves = (e: MouseEvent) => {
      const a = e.target instanceof Element ? e.target.closest("a") : null;
      if (!a?.href || ((a.origin === window.location.origin || a.href.startsWith(game)) && !a.target && !a.hasAttribute("download"))) return;
      e.preventDefault();
      e.stopImmediatePropagation();
    };
    const none = (e: Event) => e.preventDefault();
    const whole = (e: PointerEvent) => {
      if (e.pointerType === "mouse" || APPLE() || document.fullscreenElement || window.matchMedia("(display-mode: fullscreen)").matches) return;
      document.documentElement.requestFullscreen?.({ navigationUI: "hide" })?.catch(() => {});
    };
    window.addEventListener("click", leaves, { capture: true });
    window.addEventListener("contextmenu", none, { capture: true });
    window.addEventListener("dragstart", none, { capture: true });
    window.addEventListener("pointerup", whole, { capture: true });
    return () => {
      window.removeEventListener("click", leaves, { capture: true });
      window.removeEventListener("contextmenu", none, { capture: true });
      window.removeEventListener("dragstart", none, { capture: true });
      window.removeEventListener("pointerup", whole, { capture: true });
    };
  }, [site]);
}

/** The bar of the court's own touch screen (role "screen", lib/screen-rules.ts), in place of the menu: one large way
 *  back to the game: to the one that is on, or to the results of the game whose replay this is (its number is in the
 *  address). Any touch, key or turn of a wheel starts the minutes again. `children`: the club's logo. */
export function ScreenBar({ children }: { children: ReactNode }) {
  const t = useT();
  const site = useCourtSite();
  const game = useGamePage(gameWatched(useSearchParams().toString()));
  /** Whole seconds until it goes back, once they are counted; null before. */
  const [left, setLeft] = useState<number | null>(null);
  /** It wanted to go back and nobody answered there: it stays, says so, and goes as soon as somebody does. */
  const [stuck, setStuck] = useState(false);
  useCourtScreen(site);
  useEffect(() => {
    let last = Date.now();
    /** Since when no recording plays: from a pause, or from its end, it is the three minutes. */
    let stood = last;
    /** This wish to go back; a touch, or a newer one, ends it. */
    let wish: symbol | null = null;
    const leave = async (to = game) => {
      const mine = (wish = Symbol());
      const there = await answers(to);
      if (wish !== mine) return;
      setLeft(null);
      setStuck(!there);
      if (!there) return void setTimeout(() => wish === mine && leave(to), AGAIN_MS);
      // (and should the page still be here in three minutes, it tries again)
      wish = null;
      last = stood = Date.now();
      window.location.assign(to);
    };
    const touched = () => {
      last = Date.now();
      wish = null;
      setLeft(null);
      setStuck(false);
    };
    const tick = setInterval(() => {
      if (wish) return;
      const now = Date.now();
      const plays = document.querySelector("[data-plays]") !== null;
      if (plays) stood = now;
      const rest = (plays ? last + WATCH_MS : Math.max(last, stood) + AWAY_MS) - now;
      if (rest <= 0) void leave();
      else setLeft(rest <= WARN_MS ? Math.ceil(rest / 1000) : null);
    }, 250);
    // every link to the court website: the bar's button, and the one on the score (components/court-score.tsx)
    const clicked = (e: MouseEvent) => {
      const to = e.target instanceof Element ? e.target.closest("a")?.getAttribute("href") : null;
      if (!to?.startsWith(`${site}/#/`)) return;
      e.preventDefault();
      void leave(to);
    };
    const events = ["pointerdown", "keydown", "wheel"] as const;
    for (const e of events) window.addEventListener(e, touched, { capture: true, passive: true });
    window.addEventListener("click", clicked, { capture: true });
    return () => {
      wish = null;
      clearInterval(tick);
      for (const e of events) window.removeEventListener(e, touched, { capture: true });
      window.removeEventListener("click", clicked, { capture: true });
    };
  }, [game, site]);

  return (
    <header className="screen-bar">
      <a href={game} className="screen-back display">
        <ArrowLeft aria-hidden strokeWidth={2.4} />
        <span className="tabular-nums">{left === null ? t("scr.back") : t("scr.backIn", { n: left })}</span>
      </a>
      {stuck ? (
        // (on a narrow screen too, in smaller letters: here the words are what the bar is for)
        <span className="flex items-center gap-2.5 text-[1.05rem] leading-tight text-balance max-sm:text-[0.8rem]" role="status">
          <TriangleAlert className="size-5 shrink-0 text-[var(--warn)] max-sm:hidden" aria-hidden />
          {t("scr.noAnswer")}
        </span>
      ) : left === null ? (
        <span className="screen-brand">{children}</span>
      ) : (
        <span className="screen-stay" role="status">
          {t("scr.stay")}
        </span>
      )}
      {left !== null && <span className="screen-left" style={{ transform: `scaleX(${left / (WARN_MS / 1000)})` }} aria-hidden />}
    </header>
  );
}

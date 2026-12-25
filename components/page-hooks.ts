"use client";

import { useCallback, useEffect, useRef, useSyncExternalStore } from "react";
import { momentAddress } from "@/lib/moment-address";

/** A phone on its side: Tailwind's `short` (app/globals.css), for what the page itself must know. (No phone that lies is narrower than 480: an upright
 *  one is, and with its keyboard open its page is wider than high.) */
export const ON_ITS_SIDE = "(max-height: 520px) and (min-width: 480px) and (orientation: landscape)";

/** Whether a media query holds, also when that changes while the page is open (a phone is turned round). The server
 *  cannot know: false there and until the page's scripts run, so the style sheet says the same thing by itself. */
export function useMedia(query: string): boolean {
  const watch = useCallback(
    (changed: () => void) => {
      const m = window.matchMedia(query);
      m.addEventListener("change", changed);
      return () => m.removeEventListener("change", changed);
    },
    [query],
  );
  return useSyncExternalStore(
    watch,
    () => window.matchMedia(query).matches,
    () => false,
  );
}

/** What must still be done for a thing that goes away in somebody's hand: the phone is turned while a finger holds the timeline, and nothing would
 *  hear any more that it lets go. */
export function useWhenGone(done: () => void) {
  const latest = useRef(done);
  useEffect(() => {
    latest.current = done;
  });
  useEffect(() => () => latest.current(), []);
}

/** How many entries this page has put over its own in the browser's history, as the one that is open says. null: it does
 *  not say (Next writes an entry's state new with every address). */
const over = () => {
  const n = (window.history.state as { over?: unknown } | null)?.over;
  return typeof n === "number" ? n : null;
};

/** The phone's Back takes away what lies over the page (`things`: the lowest first; a picture over the whole page, a sheet)
 *  instead of leaving the page: each has an entry of its own in the browser's history, and Back leaves that one.
 *  Closed by its own button, a thing leaves its entry behind, for the next one that opens; with nothing open, Back leaves
 *  the page and all of them at once. (To go back at the closing itself throws away an address that Next is just writing:
 *  tapped in full screen, another camera did not come.)
 *  `where`: what the page shows by its address, the cameras. Back brings the address of the entry beneath with it, so that
 *  one has to be the address of now, or the cameras somebody has just chosen would go away again. */
export function useBackCloses(things: { open: boolean; close: () => void }[], where: string) {
  const latest = useRef(things);
  useEffect(() => {
    latest.current = things;
  });
  /** `where` in each of this page's entries, the last one is open; null: not known (from before a reload). */
  const entries = useRef<(string | null)[]>([null]);
  useEffect(() => {
    const n = over() ?? 0;
    if (entries.current.length <= n) entries.current = Array<null>(n + 1).fill(null);
    const went = () => {
      const were = entries.current.length - 1;
      const now = over() ?? Math.max(0, were - 1);
      if (now >= were) return void entries.current.push(...Array<null>(now - were).fill(null)); // (forward)
      entries.current.length = now + 1;
      const open = latest.current.filter((x) => x.open);
      if (open.length) open[open.length - 1].close();
      else window.history.go(-1 - now);
    };
    window.addEventListener("popstate", went);
    return () => window.removeEventListener("popstate", went);
  }, []);
  const lying = things.filter((x) => x.open).length;
  useEffect(() => {
    const all = entries.current;
    all[all.length - 1] = where;
    // the one that is open and, for each thing that lies there, one beneath it. (Next puts its own page into a new entry's
    // state by itself. An entry that is not one of ours, though something lies there: a link of the menu led to this same page
    // anew, and Back would only have left the address)
    while (all.length <= lying || all.slice(-1 - lying).some((x) => x !== where) || (lying > 0 && over() === null)) {
      window.history.pushState({ over: all.length }, "");
      all.push(where);
    }
  }, [lying, where]);
}

/** While the picture plays, the moment in the address may be this far behind it. */
const PLAYED_MS = 10_000;

/** Keeps the moment on screen in the page's address (lib/moment-address.ts). `now`: what is on screen at this moment, null
 *  while nothing is. It looks once a second and writes when the picture stands still or has jumped, and every ten seconds
 *  of playing: Safari takes no more than a hundred changes in half a minute. (A picture that stands is compared with the
 *  address itself: another language, and Next has written the one back that it knows.) */
export function useMomentInAddress(now: () => { wall: number; playing: boolean; live: boolean } | null) {
  const latest = useRef(now);
  useEffect(() => {
    latest.current = now;
  });
  useEffect(() => {
    /** The moment written last while it played; null: it stood still, or this is the first look. */
    let said: number | null = null;
    const every = setInterval(() => {
      const m = latest.current();
      if (!m) return;
      const atLive = m.live && m.playing;
      if (m.playing && !atLive && said !== null && m.wall >= said && m.wall - said < PLAYED_MS) return;
      said = m.playing && !atLive ? m.wall : null;
      const search = momentAddress(window.location.search, atLive ? null : { at: m.wall, paused: !m.playing });
      if (search === window.location.search) return;
      // (with the entry's own state, Next leaves its router out of it. Without, every change would be a navigation to it,
      // and one that is just under way, a link that was tapped, would be thrown away)
      window.history.replaceState({ ...(window.history.state as object | null) }, "", window.location.pathname + search + window.location.hash);
    }, 1000);
    return () => clearInterval(every);
  }, []);
}

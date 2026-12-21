"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Activity, CirclePlay, Clapperboard, History, LayoutGrid, Radio, Settings, Trophy } from "lucide-react";
import { useT } from "@/lib/i18n/client";
import { COURT_COOKIE, courtFromPath } from "@/lib/last-court";

/** Header navigation of the one website (2026-12-09): this VAR part (Control room, Cameras, Replay, Clips) and the
 *  court PC's part under /court (Courts = START / STOP, Game = the live score and calls, Games = the results,
 *  Admin for admins), in the same order and look as the court pages' own bar (padel_analytics
 *  inout/court_web/static/app.js siteMenu). The court part's items are plain links: whole pages, no Next prefetch
 *  (another server behind the same address). Below 1280 px each name sits under its icon; the bar
 *  scrolls sideways when it does not fit, the open tab in view. Replay and Cameras go straight to the
 *  court when the club has one, else to the court list.
 *
 *  Since 2026-12-10 (the load-time overhaul) this lives apart from components/motion.tsx and uses no animation
 *  library: the dashboard layout loaded motion (44 KB compressed) on every replay and live open just to slide this
 *  pill. The open tab's lime pill is CSS (`.nav-pill`, globals.css): it pops in where you land instead of sliding
 *  over. No Next prefetch on the tabs either: the 10-16 page prefetches they fired while the replay and live pages
 *  started their players (measured 2026-12-10) competed with the first video; a tap loads the page then, one
 *  round trip later. */
const noSubscribe = () => () => {};
const readCourtCookie = () => {
  const m = document.cookie.match(new RegExp(`(?:^|;\\s*)${COURT_COOKIE}=([^;]+)`));
  return m ? decodeURIComponent(m[1]) : null;
};

export function NavLinks({ replayHref, liveHref, courts, admin }: { replayHref: string; liveHref: string; courts: string[]; admin: boolean }) {
  const path = usePathname();
  const t = useT();
  const nav = useRef<HTMLElement>(null);
  useEffect(() => {
    nav.current?.querySelector('[aria-current="page"]')?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [path]);
  // Replay and Cameras open the court of this page; on a page with none (Control room, Clips, Accounts) the court last
  // opened (the cookie this effect writes: read again at every render, so a tap on Clips and back is remembered), else
  // what the server worked out from the cookie (the list on a first visit)
  const pathCourt = courtFromPath(path);
  const here = pathCourt && courts.includes(pathCourt) ? pathCourt : null;
  useEffect(() => {
    if (here) try { document.cookie = `${COURT_COOKIE}=${here}; path=/; max-age=31536000; SameSite=Lax`; } catch { /* ignore */ }
  }, [here]);
  const remembered = useSyncExternalStore(noSubscribe, readCourtCookie, () => null);
  const court = here ?? (remembered && courts.includes(remembered) ? remembered : null);
  if (court) { replayHref = `/courts/${court}`; liveHref = `/courts/${court}/live`; }
  // more tabs than fit: the last visible one fades out, so a phone's user sees the strip goes on (Cameras and Replay were
  // two swipes away on the Control room with nothing to say so)
  const [more, setMore] = useState(false);
  useEffect(() => {
    const el = nav.current;
    if (!el) return;
    const update = () => setMore(el.scrollLeft + el.clientWidth < el.scrollWidth - 4);
    const watch = new ResizeObserver(update);
    watch.observe(el);
    el.addEventListener("scroll", update, { passive: true });
    return () => {
      watch.disconnect();
      el.removeEventListener("scroll", update);
    };
  }, []);
  const links = [
    { id: "control", href: "/courts", label: t("nav.control"), Icon: LayoutGrid, on: path === "/courts" },
    { id: "courts", href: "/court/#/", label: t("nav.courts"), Icon: CirclePlay, court: true },
    { id: "game", href: "/court/#/live", label: t("nav.game"), Icon: Activity, court: true },
    { id: "cameras", href: liveHref, label: t("nav.cameras"), Icon: Radio, on: /^\/courts\/[^/]+\/live$/.test(path) },
    { id: "replay", href: replayHref, label: t("nav.replay"), Icon: History, on: /^\/courts\/[^/]+$/.test(path) },
    { id: "clips", href: "/clips", label: t("nav.clips"), Icon: Clapperboard, on: path === "/clips" || path.startsWith("/clips/") },
    { id: "games", href: "/court/#/games", label: t("nav.games"), Icon: Trophy, court: true },
    ...(admin ? [{ id: "admin", href: "/court/#/admin", label: t("nav.admin"), Icon: Settings, court: true }] : []),
  ];
  return (
    <nav
      ref={nav}
      className={`flex items-center gap-0.5 min-w-0 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden ${
        more ? "[-webkit-mask-image:linear-gradient(to_right,#000_calc(100%-28px),transparent)] [mask-image:linear-gradient(to_right,#000_calc(100%-28px),transparent)]" : ""
      }`}
    >
      {links.map(({ id, href, label, Icon, on, court }) => {
        // every tab keeps a word (2026-12-20: bare icons left players guessing which one is the game): under 1280 px
        // it sits small under the icon, so the header keeps its height
        const cls = `relative flex shrink-0 flex-col xl:flex-row items-center justify-center gap-0 xl:gap-1.5 min-h-10 min-w-12 px-2 xl:px-3 rounded-2xl xl:rounded-full display leading-none text-[0.9rem] xl:text-[1.25rem] transition-colors ${
          on ? "text-[var(--on-accent)]" : "hover:text-[var(--accent)]"
        }`;
        const inner = (
          <>
            {on && <span className="nav-pill absolute inset-0 rounded-2xl xl:rounded-full" aria-hidden />}
            <Icon className="relative h-4 w-4 shrink-0" aria-hidden strokeWidth={2.4} />
            <span className="relative pt-0.5 whitespace-nowrap">{label}</span>
          </>
        );
        return court ? (
          <a key={id} href={href} aria-label={label} title={label} className={cls}>
            {inner}
          </a>
        ) : (
          <Link key={id} href={href} prefetch={false} aria-current={on ? "page" : undefined} aria-label={label} title={label} className={cls}>
            {inner}
          </Link>
        );
      })}
    </nav>
  );
}

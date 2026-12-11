"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { Activity, CirclePlay, Clapperboard, History, LayoutGrid, Radio, Settings, Trophy } from "lucide-react";

/** Header navigation of the one website (2026-12-09): this VAR part (Control room, Cameras, Replay, Clips) and the
 *  court PC's part under /court (Courts = START / STOP, Game = the live score and calls, Games = the results,
 *  Admin for admins), in the same order and look as the court pages' own bar (padel_analytics
 *  inout/court_web/static/app.js siteMenu). The court part's items are plain links: whole pages, no Next prefetch
 *  (another server behind the same address). Below 1180 px the tabs are icons and only the open one spells its
 *  name; the bar scrolls sideways when it does not fit, the open tab in view. Replay and Cameras go straight to the
 *  court when the club has one, else to the court list.
 *
 *  Since 2026-12-10 (the load-time overhaul) this lives apart from components/motion.tsx and uses no animation
 *  library: the dashboard layout loaded motion (44 KB compressed) on every replay and live open just to slide this
 *  pill. The open tab's lime pill is CSS (`.nav-pill`, globals.css): it pops in where you land instead of sliding
 *  over. No Next prefetch on the tabs either: the 10-16 page prefetches they fired while the replay and live pages
 *  started their players (measured 2026-12-10) competed with the first video; a tap loads the page then, one
 *  round trip later. */
export function NavLinks({ replayHref, liveHref, admin }: { replayHref: string; liveHref: string; admin: boolean }) {
  const path = usePathname();
  const nav = useRef<HTMLElement>(null);
  useEffect(() => {
    nav.current?.querySelector('[aria-current="page"]')?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [path]);
  const links = [
    { href: "/courts", label: "Control room", Icon: LayoutGrid, on: path === "/courts" },
    { href: "/court/#/", label: "Courts", Icon: CirclePlay, court: true },
    { href: "/court/#/live", label: "Game", Icon: Activity, court: true },
    { href: liveHref, label: "Cameras", Icon: Radio, on: /^\/courts\/[^/]+\/live$/.test(path) },
    { href: replayHref, label: "Replay", Icon: History, on: /^\/courts\/[^/]+$/.test(path) },
    { href: "/clips", label: "Clips", Icon: Clapperboard, on: path === "/clips" || path.startsWith("/clips/") },
    { href: "/court/#/games", label: "Games", Icon: Trophy, court: true },
    ...(admin ? [{ href: "/court/#/admin", label: "Admin", Icon: Settings, court: true }] : []),
  ];
  return (
    <nav ref={nav} className="flex items-center gap-0.5 min-w-0 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      {links.map(({ href, label, Icon, on, court }) => {
        const cls = `relative flex shrink-0 items-center gap-1.5 min-h-10 px-2.5 sm:px-3 rounded-full display text-[1.15rem] sm:text-[1.25rem] transition-colors ${
          on ? "text-[var(--on-accent)]" : "hover:text-[var(--accent)]"
        }`;
        const inner = (
          <>
            {on && <span className="nav-pill absolute inset-0 rounded-full" aria-hidden />}
            <Icon className="relative h-4 w-4 shrink-0" aria-hidden strokeWidth={2.4} />
            <span className={`relative pt-0.5 whitespace-nowrap ${on ? "" : "hidden min-[1180px]:inline"}`}>{label}</span>
          </>
        );
        return court ? (
          <a key={label} href={href} aria-label={label} title={label} className={cls}>
            {inner}
          </a>
        ) : (
          <Link key={label} href={href} prefetch={false} aria-current={on ? "page" : undefined} aria-label={label} title={label} className={cls}>
            {inner}
          </Link>
        );
      })}
    </nav>
  );
}

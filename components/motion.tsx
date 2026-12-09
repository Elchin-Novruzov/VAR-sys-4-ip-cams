"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, type PointerEvent, type ReactNode } from "react";
import { motion, useMotionTemplate, useMotionValue, useReducedMotion, useSpring, useTransform } from "motion/react";
import { Activity, CirclePlay, Clapperboard, History, LayoutGrid, Radio, Settings, Trophy } from "lucide-react";
import { Ball } from "./brand";

/** The interactive pieces of the brand pages (motion). Kept out of the
 *  replay console on purpose: nothing here runs while someone is scrubbing. */

/** Header navigation of the one website (2026-12-09): this VAR part (Control room, Cameras, Replay, Clips) and the
 *  court PC's part under /court (Courts = START / STOP, Game = the live score and calls, Games = the results,
 *  Admin for admins), in the same order and look as the court pages' own bar (padel_analytics
 *  inout/court_web/static/app.js siteMenu). The court part's items are plain links: whole pages, no Next prefetch
 *  (another server behind the same address). The lime pill slides to the page you open. Below 1100 px the tabs are
 *  icons and only the open one spells its name; the bar scrolls sideways when it does not fit, the open tab in
 *  view. Replay and Cameras go straight to the court when the club has one, else to the court list. */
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
            {on && (
              <motion.span
                layoutId="nav-active"
                className="absolute inset-0 rounded-full"
                style={{ background: "var(--accent)" }}
                transition={{ type: "spring", stiffness: 520, damping: 40 }}
              />
            )}
            <Icon className="relative h-4 w-4 shrink-0" aria-hidden strokeWidth={2.4} />
            <span className={`relative pt-0.5 whitespace-nowrap ${on ? "" : "hidden min-[1100px]:inline"}`}>{label}</span>
          </>
        );
        return court ? (
          <a key={label} href={href} aria-label={label} title={label} className={cls}>
            {inner}
          </a>
        ) : (
          <Link key={label} href={href} aria-current={on ? "page" : undefined} aria-label={label} title={label} className={cls}>
            {inner}
          </Link>
        );
      })}
    </nav>
  );
}

/** A card that leans toward the mouse, with a lime light following it.
 *  Mouse only: on a touch screen the card stays still. */
export function Tilt({ children, className = "", max = 4 }: { children: ReactNode; className?: string; max?: number }) {
  const reduce = useReducedMotion();
  const rx = useSpring(0, { stiffness: 200, damping: 20 });
  const ry = useSpring(0, { stiffness: 200, damping: 20 });
  const gx = useMotionValue(50);
  const gy = useMotionValue(0);
  const light = useMotionTemplate`radial-gradient(26rem circle at ${gx}% ${gy}%, rgba(206, 255, 101, 0.09), transparent 45%)`;

  const move = (e: PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== "mouse" || reduce) return;
    const r = e.currentTarget.getBoundingClientRect();
    const px = (e.clientX - r.left) / r.width;
    const py = (e.clientY - r.top) / r.height;
    ry.set((px - 0.5) * 2 * max);
    rx.set(-(py - 0.5) * 2 * max);
    gx.set(px * 100);
    gy.set(py * 100);
  };
  const leave = () => {
    rx.set(0);
    ry.set(0);
  };

  return (
    <motion.div
      className={className}
      style={{ rotateX: rx, rotateY: ry, transformPerspective: 1000 }}
      onPointerMove={move}
      onPointerLeave={leave}
    >
      <motion.div aria-hidden className="pointer-events-none absolute inset-0 rounded-[inherit]" style={{ background: light }} />
      {children}
    </motion.div>
  );
}

/** The club's ball, floating; grab it and throw it, it rolls as it goes and
 *  springs back. */
export function DraggableBall({ size = 132 }: { size?: number }) {
  const reduce = useReducedMotion();
  const x = useMotionValue(0);
  const rotate = useTransform(x, [-260, 260], [-220, 220]);
  return (
    <motion.div
      animate={reduce ? undefined : { y: [0, -12, 0] }}
      transition={{ duration: 3.4, repeat: Infinity, ease: "easeInOut" }}
      style={{ width: size, height: size }}
    >
      <motion.div
        drag
        dragSnapToOrigin
        dragElastic={0.55}
        dragTransition={{ bounceStiffness: 260, bounceDamping: 11 }}
        whileHover={{ scale: 1.04 }}
        whileDrag={{ scale: 1.1 }}
        style={{ x, rotate, filter: "drop-shadow(0 18px 30px rgba(243, 234, 93, 0.25))" }}
        className="cursor-grab active:cursor-grabbing touch-none"
        title="Throw the ball"
      >
        <Ball size={size} className="pointer-events-none select-none" />
      </motion.div>
    </motion.div>
  );
}

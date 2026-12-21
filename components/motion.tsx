"use client";

import { type PointerEvent, type ReactNode } from "react";
import { motion, useMotionTemplate, useMotionValue, useReducedMotion, useSpring, useTransform } from "motion/react";
import { Ball } from "./brand";
import { useT } from "@/lib/i18n/client";

/** The interactive pieces of the brand pages (motion): the courts page and the login page import them, nothing
 *  else may. Kept out of the replay console on purpose: nothing here runs while someone is scrubbing. Since
 *  2026-12-10 the header navigation lives in components/nav-links.tsx (CSS only), so the dashboard layout, and with
 *  it every replay and live open, no longer downloads this library (44 KB compressed). */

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
  const t = useT();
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
        title={t("ctl.throw")}
      >
        <Ball size={size} className="pointer-events-none select-none" />
      </motion.div>
    </motion.div>
  );
}

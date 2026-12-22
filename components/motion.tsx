"use client";

import { type ReactNode } from "react";
import { motion, useMotionValue, useTransform } from "motion/react";
import { Ball } from "./brand";
import { useT } from "@/lib/i18n/client";

/** The interactive pieces of the brand pages (motion): the courts page and the login page import them, nothing
 *  else may. Kept out of the replay console on purpose: nothing here runs while someone is scrubbing. Since
 *  2026-12-10 the header navigation lives in components/nav-links.tsx (CSS only), so the dashboard layout, and with
 *  it every replay and live open, no longer downloads this library (44 KB compressed). */

/** A card wrapper. It leaned toward the mouse with a lime light following it until 2026-12-22 (a control room's
 *  cards stay still); `max` is accepted and ignored. */
export function Tilt({ children, className = "" }: { children: ReactNode; className?: string; max?: number }) {
  return <div className={className}>{children}</div>;
}

/** The club's ball; grab it and throw it, it rolls as it goes and springs back. */
export function DraggableBall({ size = 132 }: { size?: number }) {
  const t = useT();
  const x = useMotionValue(0);
  const rotate = useTransform(x, [-260, 260], [-220, 220]);
  return (
    <div style={{ width: size, height: size }}>
      <motion.div
        drag
        dragSnapToOrigin
        dragElastic={0.55}
        dragTransition={{ bounceStiffness: 260, bounceDamping: 11 }}
        whileHover={{ scale: 1.04 }}
        whileDrag={{ scale: 1.1 }}
        style={{ x, rotate }}
        className="cursor-grab active:cursor-grabbing touch-none"
        title={t("ctl.throw")}
      >
        <Ball size={size} className="pointer-events-none select-none" />
      </motion.div>
    </div>
  );
}

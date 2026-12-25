"use client";

import { useT } from "@/lib/i18n/client";
import { Ball } from "./brand";
import { useClubLook } from "./club-look";

/** Waiting for a page: the ball bouncing on its shadow. A client component so that its word ("Loading") comes in
 *  the visitor's language wherever it is shown, also from the server-rendered loading.tsx; `label` overrides it
 *  (the live tiles say "Connecting"). */
export function BallLoader({ label, className = "py-16" }: { label?: string; className?: string }) {
  const t = useT();
  const text = label ?? t("c.loading");
  const plain = useClubLook()?.plainBall;
  return (
    <div className={`grid place-items-center gap-3 fade ${className}`} role="status" aria-label={text}>
      <div className="relative h-16 w-10 grid justify-items-center">
        <div className="bounce-ball self-end mb-1.5">
          <Ball size={30} plain={plain} />
        </div>
        <div className="bounce-shadow absolute bottom-0 h-1.5 w-8 rounded-full bg-black/80" style={{ boxShadow: "0 0 8px rgba(0,0,0,.8)" }} />
      </div>
      <span className="eyebrow">{text}</span>
    </div>
  );
}

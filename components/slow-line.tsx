"use client";

import { Hourglass } from "lucide-react";
import { useT } from "@/lib/i18n/client";

/** The pictures of a visitor outside the club have stood still for about six seconds for want of data
 *  (lib/stand-still.ts): why, and what helps. `onKeep`: one of the two on screen stays; null when there is only one.
 *  It stands at the foot of the pictures (the cameras' names are at the top), or where `className` puts it. */
export function SlowLine({ onKeep, className = "toast glass at-foot" }: { onKeep: (() => void) | null; className?: string }) {
  const t = useT();
  return (
    <div className={`${className} slow-line`} role="status">
      <Hourglass className="icon" aria-hidden />
      <span>
        {t("out.slow")}
        {onKeep && ` ${t("out.half")}`}
      </span>
      {onKeep && (
        <button type="button" className="btn-accent" onClick={onKeep}>
          {t("out.keepOne")}
        </button>
      )}
    </div>
  );
}

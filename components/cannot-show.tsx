"use client";

import { MonitorX } from "lucide-react";
import { useT } from "@/lib/i18n/client";

/** This browser cannot show the cameras' video format (lib/video-format.ts): said once, with what helps. `all`: none of
 *  the pictures on screen can be shown, so it takes their place, on the page's own ground: the names and buttons of
 *  empty tiles are no use behind it. Else it is one line over what does show, and the tiles without a picture say so. */
export function CannotShow({ all }: { all: boolean }) {
  const t = useT();
  return (
    <div
      className={all ? "absolute inset-0 z-[5] grid place-content-center justify-items-center gap-4 p-6 text-center bg-[var(--bg)]" : "toast glass slow-line"}
      role="alert"
    >
      <MonitorX className={all ? "!h-10 !w-10 text-[var(--accent)]" : "icon"} aria-hidden />
      <span className={all ? "max-w-[27rem] text-base sm:text-lg leading-snug font-medium text-balance" : undefined}>{t("lg.cannotShow")}</span>
    </div>
  );
}

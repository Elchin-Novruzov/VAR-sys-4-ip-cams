"use client";

import { usePathname } from "next/navigation";
import type { MouseEvent } from "react";
import { ArrowLeft } from "lucide-react";
import { useT } from "@/lib/i18n/client";

/** "Back" on the pages that had no way back of their own (28 December 2026, the founder: "add go back buttons to every page"): one step back, the same
 *  button at the same place as on the court website (court_web/static/app.js backButton). The first page of a visit leads to the courts. The replay and
 *  the live page have their own, the court's own screen has its bar (components/screen-bar.tsx). */
const PAGES = /^\/(clips(\/[^/]+)?|cameras|accounts|replay)$/;

export function PageBack() {
  const t = useT();
  const path = usePathname();
  if (!PAGES.test(path)) return null;
  const back = (e: MouseEvent) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || window.history.length < 2) return;
    e.preventDefault();
    window.history.back();
  };
  return (
    <a href={path.startsWith("/clips/") ? "/clips" : "/courts"} onClick={back} className="page-back">
      <i aria-hidden><ArrowLeft /></i>
      <span>{t("c.back")}</span>
    </a>
  );
}

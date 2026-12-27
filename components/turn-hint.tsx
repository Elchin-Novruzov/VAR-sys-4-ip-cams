"use client";

import { RotateCw } from "lucide-react";
import { useT } from "@/lib/i18n/client";
import { useMedia } from "./page-hooks";
import "./easy-deck.css";

/** After full screen was asked for on a phone (its promise): the phone is asked to lay the picture on its side, where a phone lets a page do that. */
export function layOnItsSide(full: Promise<void> | void) {
  if (Math.min(window.screen.width, window.screen.height) > 600) return;
  void Promise.resolve(full)
    .then(() => (window.screen.orientation as unknown as { lock?: (to: string) => Promise<void> } | undefined)?.lock?.("landscape"))
    .catch(() => {});
}

/** An upright phone (an iPhone turns only in the hand): the picture is no larger in full screen until it lies. Said for some seconds. */
export function TurnHint() {
  const t = useT();
  const upright = useMedia("(max-width: 639px) and (orientation: portrait)");
  if (!upright) return null;
  return (
    <div className="ez-turn" role="status">
      <RotateCw aria-hidden />
      {t("ez.turn")}
    </div>
  );
}

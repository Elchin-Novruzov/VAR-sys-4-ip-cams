"use client";

import { Check, Wifi } from "lucide-react";
import { useLang, useT } from "@/lib/i18n/client";
import { fmtDay } from "@/lib/i18n/day";
import type { Qr } from "@/lib/qr";
import type { SerializedClip } from "@/lib/types";
import { ClipMissing } from "./clip-missing";

/** What POST /api/clips answers the court's touch screen besides the clip (app/api/clips/route.ts). */
export type ClipShare = { url: string; wifiOnly: boolean; qr: Qr | null };

/** A clip just saved on the court's own touch screen: its share link as a QR code, large, so the players take the clip
 *  with their phones. It stays until "Done" (a stray touch beside it does nothing), or until the screen goes back to
 *  the game by itself; the bar with that button stays in sight above it. */
export function QrSheet({ share, until, clip, onDone }: { share: ClipShare; until: string; clip: SerializedClip; onDone: () => void }) {
  const t = useT();
  const lang = useLang();
  return (
    <div className="qr-over sheet-backdrop">
      <div className="qr-sheet sheet" role="dialog" aria-modal="true" aria-labelledby="qr-title">
        {/* (max-h-full: on a small screen the code gives way to the words, which slid under it) */}
        <div className="qr-code max-h-full">
          {share.qr ? (
            <svg viewBox={`0 0 ${share.qr.size} ${share.qr.size}`} shapeRendering="crispEdges" role="img" aria-label={t("scr.qrAlt")}>
              <path d={share.qr.path} fill="#000" />
            </svg>
          ) : (
            // (an address too long for a code: to be typed)
            <span className="break-all p-4 text-black">{share.url}</span>
          )}
        </div>
        <div className="qr-words">
          <span className="qr-saved">
            <Check aria-hidden strokeWidth={3} />
            {t("rc.saved")}
          </span>
          <ClipMissing clip={clip} brief />
          <h2 id="qr-title" className="display">
            {t("scr.scan")}
          </h2>
          <p>{t("scr.scanText", { date: fmtDay(new Date(until).getTime(), lang) })}</p>
          {share.wifiOnly && (
            <p className="qr-wifi">
              <Wifi aria-hidden />
              {t("clip.wifi")}
            </p>
          )}
          <button type="button" className="btn btn-accent" autoFocus onClick={onDone}>
            {t("scr.done")}
          </button>
        </div>
      </div>
    </div>
  );
}

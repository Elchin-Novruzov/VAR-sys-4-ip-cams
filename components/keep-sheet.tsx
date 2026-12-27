"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import { Check, X } from "lucide-react";
import { useLang, useT } from "@/lib/i18n/client";
import { fmtDay } from "@/lib/i18n/day";
import type { SerializedClip } from "@/lib/types";
import { ClipMissing } from "./clip-missing";
import { ShareVideo } from "./share-video";

/** "Save to my phone", pressed on a phone: the clip is on our server, and this is the way of its video into the phone's own photos and to other
 *  people. (On a court's screen the same key shows a code to scan, components/qr-sheet.tsx.) It stays until it is closed: the video needs its
 *  touches, and somebody who looks up from the phone must find it. */
export function KeepSheet({ clip, camera, onClose }: { clip: SerializedClip; camera: string | undefined; onClose: () => void }) {
  const t = useT();
  const lang = useLang();
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    box.current?.focus({ preventScroll: true });
    return () => {
      if (before?.isConnected) before.focus({ preventScroll: true });
    };
  }, []);
  // the picture one was looking at; the others are on the clip's own page
  const file = clip.cameras.find((c) => c.path === camera) ?? clip.cameras[0];
  const url = `/api/clips/${clip.id}/file?camera=${encodeURIComponent(file.path)}`;
  return (
    <div
      ref={box}
      tabIndex={-1}
      className="keep-sheet sheet"
      role="dialog"
      aria-labelledby="keep-title"
      onKeyDown={(e) => {
        if (e.key === "Escape") onClose();
        e.stopPropagation();
      }}
    >
      <div className="keep-head">
        <Check aria-hidden strokeWidth={3} />
        <h2 id="keep-title" className="display">
          {t("rc.saved")}
        </h2>
        <span>{t("ez.seconds", { n: Math.round(clip.durationSec) })}</span>
        <button type="button" aria-label={t("c.close")} onClick={onClose}>
          <X aria-hidden />
        </button>
      </div>
      <ClipMissing clip={clip} brief />
      <ShareVideo url={url} bytes={file.bytes} main className="keep-acts" />
      <p>
        {t("ez.keptTill", { date: fmtDay(new Date(clip.shareUntil).getTime(), lang) })}{" "}
        <Link href={`/clips/${clip.id}`} prefetch={false}>
          {t("ez.openClip")}
        </Link>
      </p>
    </div>
  );
}

"use client";

import { useRef, useState, useSyncExternalStore } from "react";
import type { SerializedClip } from "@/lib/types";
import { fmtBytes, fmtDateTime, fmtDuration } from "@/lib/time";
import { Check, Download, Link2, Pause, Play, RotateCcw } from "lucide-react";
import { useLang, useT } from "@/lib/i18n/client";
import { translateKnown } from "@/lib/i18n/translate";
import { ZoomPan } from "./zoom-pan";

/** Plays a saved clip, all cameras together, with the same slow-motion and
 *  zoom as the live console. Used by the private clip page and the public
 *  share page; only the file URL base differs. A plain string prop, not a
 *  function: server components cannot pass functions to a client component. */
export function ClipPlayers({
  clip,
  fileBase,
  showShare = false,
}: {
  clip: SerializedClip;
  fileBase: string;
  showShare?: boolean;
}) {
  const t = useT();
  const lang = useLang();
  const units = { kb: t("u.kb"), mb: t("u.mb") };
  const fileUrl = (camera: string) => `${fileBase}?camera=${encodeURIComponent(camera)}`;
  const refs = useRef<Record<string, HTMLVideoElement | null>>({});
  const [rate, setRate] = useState(1);
  const [copied, setCopied] = useState(false);
  // The page origin is browser-only; on the server it renders empty and the
  // client fills it in without a setState-in-effect.
  const origin = useSyncExternalStore(
    () => () => {},
    () => window.location.origin,
    () => "",
  );

  const all = () => Object.values(refs.current).filter((v): v is HTMLVideoElement => !!v);
  const playAll = () => {
    const [m] = all();
    for (const v of all()) {
      if (m) v.currentTime = m.currentTime;
      v.playbackRate = rate;
      void v.play();
    }
  };
  const pauseAll = () => all().forEach((v) => v.pause());
  const restart = () => {
    for (const v of all()) {
      v.pause();
      v.currentTime = 0;
    }
  };
  const changeRate = (r: number) => {
    setRate(r);
    all().forEach((v) => (v.playbackRate = r));
  };

  const until = new Date(clip.shareUntil).getTime();
  // read once, when the page opens: a clock read during render is not allowed, and a link ends on a day, not a second
  const [ended] = useState(() => until <= Date.now());
  const shareUrl = `${origin}/share/${clip.shareToken}`;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      window.prompt(t("clip.copyPrompt"), shareUrl);
    }
  };

  return (
    <div className="p-2 sm:p-4 space-y-3 max-w-7xl mx-auto fade">
      <div className="px-1 space-y-0.5">
        {clip.label.trim().toLowerCase() !== "saved moment" && <div className="eyebrow">{t("clip.default")}</div>}
        <h1 className="display text-3xl sm:text-4xl break-words">{translateKnown(lang, clip.label)}</h1>
        {/* local time differs between the server and the viewer's browser */}
        <p className="text-sm muted" suppressHydrationWarning>
          {fmtDateTime(new Date(clip.start).getTime())} · {fmtDuration(clip.durationSec)} · {clip.courtSlug}
        </p>
      </div>
      <div className="grid gap-2 grid-cols-1 landscape:grid-cols-2">
        {clip.cameras.map((cam) => (
          <div
            key={cam.path}
            className="relative aspect-video rounded-xl overflow-hidden"
            style={{ background: "#000", border: "1px solid var(--line)" }}
          >
            <ZoomPan className="w-full h-full" label={cam.label}>
              <video
                ref={(el) => {
                  refs.current[cam.path] = el;
                }}
                src={fileUrl(cam.path)}
                muted
                playsInline
                preload="auto"
                controls
                className="w-full h-full object-contain"
              />
            </ZoomPan>
            <div className="absolute left-2 top-2 tile-label pointer-events-none">
              {cam.label} · {fmtBytes(cam.bytes, units)}
            </div>
          </div>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <button onClick={restart} className="inline-flex items-center gap-1.5">
          <RotateCcw className="icon" aria-hidden />
          {t("clip.start")}
        </button>
        <button
          onClick={playAll}
          className="font-semibold inline-flex items-center gap-1.5"
          style={{ background: "var(--text)", color: "var(--bg)", borderColor: "transparent" }}
        >
          <Play className="icon" aria-hidden fill="currentColor" />
          {clip.cameras.length === 2 ? t("clip.playBoth") : t("c.play")}
        </button>
        <button onClick={pauseAll} className="inline-flex items-center gap-1.5">
          <Pause className="icon" aria-hidden fill="currentColor" />
          {t("c.pause")}
        </button>
        <div className="flex gap-1">
          {[1, 0.5, 0.25, 0.1].map((s) => (
            <button key={s} onClick={() => changeRate(s)} className="seg text-sm" aria-pressed={rate === s}>
              {s}×
            </button>
          ))}
        </div>
        {showShare && !ended && (
          <button onClick={copy} className="btn-brand ml-auto whitespace-nowrap inline-flex items-center gap-1.5">
            {copied ? <Check className="icon" aria-hidden /> : <Link2 className="icon" aria-hidden />}
            {copied ? t("clip.copied") : t("clip.copy")}
          </button>
        )}
      </div>
      <div className="flex flex-wrap gap-2 text-sm">
        {clip.cameras.map((cam) => (
          <a key={cam.path} href={fileUrl(cam.path)} download className="btn btn-ghost !min-h-9 !px-3 text-sm !font-medium">
            <Download className="icon" aria-hidden />
            {cam.label}
          </a>
        ))}
      </div>
      {showShare && origin && (
        <p className="text-xs break-words muted">
          {ended ? t("clip.ended") : t("clip.anyone", { url: shareUrl, date: fmtDateTime(until).slice(0, 10) })}
        </p>
      )}
    </div>
  );
}

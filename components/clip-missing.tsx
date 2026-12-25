"use client";

import { TriangleAlert } from "lucide-react";
import type { SerializedClip } from "@/lib/types";
import { useT } from "@/lib/i18n/client";
import { useCamName } from "./site-mode";

/** More cameras than this are counted, not named: the line stays short. */
const NAMED = 2;

/** What of the time asked for is not in a saved clip, because it was not recorded (lib/clip-clock.ts): for whoever opens
 *  it, and `brief` for the one who saves it. That is one short sentence: what the clip lacks as a whole, else which
 *  camera lacks something. Nothing for a clip that has (nearly) all of it. */
export function ClipMissing({ clip, brief = false, className = "" }: { clip: SerializedClip; brief?: boolean; className?: string }) {
  const t = useT();
  const camName = useCamName();
  const m = clip.missing;
  if (!m) return null;
  // (rounded as the clip's length beside it; what is said here lacks more than a second, so it never reads "30 of 30")
  const whole = (sec: number) => Math.max(1, Math.round(sec));
  const of = whole(m.of);
  const all = m.moment ? "clip.noMoment" : m.short ? "clip.short" : null;
  const cameras = brief && all ? [] : (m.cameras ?? []);
  const said = [
    ...(all ? [t(all, { n: whole(clip.durationSec), m: of })] : []),
    ...(cameras.length > NAMED
      ? [t("clip.camsShort", { n: cameras.length, m: clip.cameras.length + cameras.filter((c) => !c.sec).length })]
      : cameras.map((c) => {
          const camera = camName(c.label.replace(/^Detector\s*·\s*/, ""));
          return c.sec ? t("clip.camShort", { camera, n: whole(c.sec), m: of }) : t("clip.camNone", { camera });
        })),
  ];
  if (!said.length) return null;
  return (
    <p className={`text-[var(--text)]! ${className}`}>
      {/* in the line of the text, as the picture of the Wi-Fi line on the court's screen (globals.css .qr-wifi) */}
      <TriangleAlert className="mr-[0.45em] inline-block size-[1.2em] align-[-0.22em] text-[var(--warn)]" aria-hidden />
      {said.join(" ")}
    </p>
  );
}

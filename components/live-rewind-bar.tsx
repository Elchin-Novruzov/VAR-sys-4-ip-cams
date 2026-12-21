"use client";

import { useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { useT } from "@/lib/i18n/client";
import { REWIND_RANGE_S, depthAtFraction, fmtDepth, stripFraction } from "./live-rewind";

/** The strip's value is the moment shown, in seconds from LIVE (0): its left end is the oldest one kept. */
const OLDEST = -REWIND_RANGE_S;

/** The live page's strip while its tiles are rewound in place (2026-12-12): where the picture is between the
 *  oldest moment the tiles keep (left end, REWIND_RANGE_S back) and LIVE (right end). The lime stretch is what every
 *  tile on screen holds: a tap there moves them all in place; a tap left of it goes to the replay page. Dragging
 *  shows the moment under the finger and moves the pictures once, on release: six tiles seeking on every move would
 *  each decode from a keyframe every time. Plain on purpose, in the replay bar's look (scrubber.tsx), so it is
 *  easy to restyle. */
export function LiveRewindBar({
  depth,
  held,
  onSeek,
  className,
}: {
  /** How far the pictures are behind LIVE (s). */
  depth: number;
  /** How far back the tiles hold video (s). */
  held: number;
  /** A tap or a release at `depth` s behind LIVE. */
  onSeek: (depth: number) => void;
  className?: string;
}) {
  const t = useT();
  const unit = t("u.s");
  const track = useRef<HTMLDivElement>(null);
  /** The depth under the finger while it is down, else null. */
  const [drag, setDrag] = useState<number | null>(null);
  const box = useRef<DOMRect | null>(null);
  const at = (x: number) => {
    const r = box.current ?? track.current?.getBoundingClientRect();
    if (!r || r.width <= 0) return depth;
    return depthAtFraction((x - r.left) / r.width);
  };
  const pct = (d: number) => `${stripFraction(d) * 100}%`;
  const shown = drag ?? depth;

  const down = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    // the box is read once per drag (as the replay bar does), not on every move
    box.current = track.current?.getBoundingClientRect() ?? null;
    track.current?.setPointerCapture(e.pointerId);
    setDrag(at(e.clientX));
  };
  const move = (e: PointerEvent<HTMLDivElement>) => {
    if (drag !== null) setDrag(at(e.clientX));
  };
  const end = (e: PointerEvent<HTMLDivElement>, commit: boolean) => {
    if (drag === null) return;
    const d = at(e.clientX);
    setDrag(null);
    box.current = null;
    if (commit) onSeek(d);
  };
  const key = (e: KeyboardEvent<HTMLDivElement>) => {
    // a keyboard on the focused strip: a second per press, Home the oldest moment, End LIVE
    const to =
      e.key === "ArrowLeft" ? depth + 1 : e.key === "ArrowRight" ? depth - 1 : e.key === "Home" ? REWIND_RANGE_S : e.key === "End" ? 0 : null;
    if (to === null) return;
    e.preventDefault();
    e.stopPropagation();
    onSeek(Math.min(REWIND_RANGE_S, Math.max(0, to)));
  };

  return (
    <div className={`relative ${className ?? ""}`}>
      {drag !== null && (
        // the moment under the finger, above the strip so the finger does not hide it
        <div
          className="absolute -top-7 z-10 px-2 py-0.5 rounded text-xs font-semibold tabular-nums pointer-events-none whitespace-nowrap"
          style={{
            left: `min(max(${pct(drag)}, 2rem), calc(100% - 2rem))`,
            transform: "translateX(-50%)",
            background: "var(--accent)",
            color: "var(--on-accent)",
          }}
        >
          {drag < 0.5 ? t("c.liveCaps") : fmtDepth(drag, unit)}
        </div>
      )}
      <div
        ref={track}
        role="slider"
        tabIndex={0}
        aria-label={t("lr.position")}
        aria-valuemin={OLDEST}
        aria-valuemax={0}
        aria-valuenow={-Math.round(Math.min(REWIND_RANGE_S, shown) * 10) / 10}
        aria-valuetext={shown < 0.5 ? t("lr.live") : t("lr.behind", { n: Math.round(shown) })}
        className="relative h-11 short:!h-9 rounded-lg overflow-hidden touch-none cursor-pointer select-none"
        style={{ background: "var(--panel-2)", border: "1px solid var(--line)" }}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={(e) => end(e, true)}
        onPointerCancel={(e) => end(e, false)}
        onKeyDown={key}
      >
        {/* what the tiles hold: lime, as downloaded video is on the replay bar */}
        <div
          className="absolute top-0 bottom-0 right-0"
          style={{ left: pct(Math.max(depth, held)), background: "var(--accent)", opacity: 0.35 }}
        />
        <span className="absolute left-2 top-1/2 -translate-y-1/2 text-xs muted tabular-nums pointer-events-none">
          {fmtDepth(REWIND_RANGE_S, unit)}
        </span>
        <span
          className="absolute right-2 top-1/2 -translate-y-1/2 text-xs font-semibold pointer-events-none inline-flex items-center gap-1"
          style={{ color: "var(--text)" }}
        >
          <span className="dot live" aria-hidden />
          {t("c.liveCaps")}
        </span>
        {drag !== null && (
          <div className="absolute top-0 bottom-0 w-px pointer-events-none" style={{ left: pct(drag), background: "var(--text)", opacity: 0.7 }} />
        )}
        {/* the pictures now (a paused rewind falls back as live moves on; clamped at the left end) */}
        <div className="absolute top-0 bottom-0 w-0.5 -ml-px pointer-events-none" style={{ left: pct(depth), background: "var(--accent)" }} />
        <div
          className="absolute top-1/2 w-3.5 h-3.5 -ml-[7px] -mt-[7px] rounded-full pointer-events-none"
          style={{ left: pct(depth), background: "var(--accent)", boxShadow: "0 0 0 2px var(--bg)" }}
        />
      </div>
    </div>
  );
}

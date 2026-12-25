"use client";

import { useEffect, useMemo, useRef, useState, type PointerEvent } from "react";
import { fmtClock } from "@/lib/time";
import { useT } from "@/lib/i18n/client";
import type { Key } from "@/lib/i18n/dictionary";
import { useWhenGone } from "./page-hooks";

type Range = [number, number];
/** A keyframe thumbnail: its URL and the keyframe's moment (wall ms). */
type Thumb = { url: string; wall: number };

/** Zoom levels of the bar. "All" is the whole buffer (four hours: ~40 s per
 *  pixel on a phone); the others follow the playhead so a finger can land on
 *  a single rally (1 m: ~0.16 s per pixel). */
const SPANS: { label: Key; ms: number | null }[] = [
  { label: "sb.all", ms: null },
  { label: "sb.30m", ms: 30 * 60_000 },
  { label: "sb.5m", ms: 5 * 60_000 },
  { label: "sb.1m", ms: 60_000 },
  { label: "sb.30s", ms: 30_000 },
];

function tickStep(span: number): number {
  if (span > 3 * 3600_000) return 30 * 60_000;
  if (span > 90 * 60_000) return 15 * 60_000;
  if (span > 20 * 60_000) return 5 * 60_000;
  if (span > 4 * 60_000) return 60_000;
  if (span > 90_000) return 15_000;
  return 10_000;
}

/** The replay timeline, YouTube style: the whole recording on one bar, drag
 *  to look around (the video follows), release to stay there. Green =
 *  recorded, pale = already downloaded. While a finger drags it (or a mouse
 *  hovers it) the time bubble shows the keyframe of the moment under it, as
 *  YouTube's storyboard does. */
export function Scrubber({
  from,
  to,
  ranges,
  buffered,
  current,
  marks = [],
  events = [],
  activeMark = null,
  window: reviewWindow = null,
  onScrubStart,
  onScrub,
  onCommit,
  thumbAt,
  filmCamera = "",
  filmHold = false,
  onThumbError,
}: {
  from: number;
  to: number;
  ranges: Range[];
  buffered: Range[];
  current: number | null;
  /** Incidents marked in the console (wall ms) and the selected one. */
  marks?: number[];
  /** The court PC's line calls (in / out) and points on the court clock (components/points-strip.tsx). */
  events?: { t: number; kind: "in" | "out" | "point" }[];
  activeMark?: number | null;
  /** The stretch a VAR review is looping or rocking over. */
  window?: Range | null;
  onScrubStart: () => void;
  onScrub: (ms: number) => void;
  onCommit: (ms: number) => void;
  /** The keyframe thumbnail of moment `ms` on the camera the clock follows -- its URL and the keyframe's own moment,
   *  up to a GOP (1-2 s) before `ms` -- or null (none, or not known). */
  filmCamera?: string;
  /** The video is playing (2026-12-21, the owner: the strip must show while it plays too): the window pages along with
   *  the playhead, and the strip on screen stays until the next window's pictures are in, so it does not blink. */
  filmHold?: boolean;
  thumbAt?: (ms: number) => Thumb | null;
  /** A thumbnail from thumbAt failed to load (the console stops asking for a while after a few). */
  onThumbError?: (url: string) => void;
}) {
  const t = useT();
  const track = useRef<HTMLDivElement>(null);
  const [span, setSpan] = useState<number | null>(30_000);
  /** Start of the zoomed view after a drag; playback pages it along in
   *  quarter steps so the playhead never runs off. null: viewFor's own. */
  const [anchor, setAnchor] = useState<number | null>(null);
  // (each with the keyframe thumbnail of its moment, looked up in the pointer handler, not while rendering)
  const [drag, setDrag] = useState<{ ms: number; vFrom: number; vTo: number; thumb: Thumb | null } | null>(null);
  const [hover, setHover] = useState<{ ms: number; thumb: Thumb | null } | null>(null);
  /** The last thumbnail that failed: not shown again (a broken image), the next moment's is. */
  const [badThumb, setBadThumb] = useState<string | null>(null);

  const full = Math.max(1, to - from);
  const s = span !== null && span < full ? span : full;
  const zoomed = s < full;
  const selected = zoomed ? s : null;

  /** The zoomed view stands still and the playhead walks along it, from a sixth of it to two thirds; then it goes on by half
   *  a view (while it stayed around the playhead, it moved with every picture that played, and the strip of keyframes below
   *  never came to load its own). At the live end it goes on in sixths: to be there means to see the newest at its right. */
  const viewFor = (cur: number | null, base: number | null): [number, number] => {
    if (!zoomed) return [from, to];
    const c = cur ?? to;
    const sixth = s / 6;
    let v = base ?? Math.floor(c / (s / 2)) * (s / 2) - sixth;
    if (c < v || c > v + s) {
      const step = s / 4;
      v = v + Math.round((c - s / 2 - v) / step) * step;
    }
    v = Math.max(from, Math.min(v, Math.ceil((to - s) / sixth) * sixth));
    return [v, v + s];
  };
  const [vFrom, vTo] = drag ? [drag.vFrom, drag.vTo] : viewFor(current, anchor);
  // A short strip of keyframes under the bar, paused or playing (it was paused only, to give full-resolution seeks and frame
  // stepping priority; the pictures are small, immutable and fetched at low priority, and a drag still hides the strip).
  // Playing, the window pages along with the playhead: the strip on screen stays until the next one's pictures are in.
  const thumbReader = useRef(thumbAt);
  useEffect(()=>{thumbReader.current=thumbAt;},[thumbAt]);
  const holdRef = useRef(filmHold);
  useEffect(()=>{holdRef.current=filmHold;},[filmHold]);
  const stripKey = filmCamera && !drag && s<=60_000 ? [filmCamera,vFrom,vTo].join("/") : "";
  const [strip,setStrip]=useState<{key:string;urls:string[]}>({key:"",urls:[]});
  useEffect(()=>{
    if(!stripKey || (navigator as Navigator & {connection?:{saveData?:boolean}}).connection?.saveData)return;
    let alive=true;
    let late:ReturnType<typeof setTimeout>|undefined;
    const timer=setTimeout(()=>{
      const n=Math.min(14,Math.max(4,Math.floor((track.current?.clientWidth||400)/90)));
      const urls=Array.from({length:n},(_,i)=>thumbReader.current?.(vFrom+(vTo-vFrom)*(i+.5)/n)?.url||"");
      if(!urls.some(Boolean))return;
      const apply=()=>{if(alive)setStrip({key:stripKey,urls});};
      if(!holdRef.current)return apply();
      // playing: load them first (then the strip swaps in whole), or after 1.5 s with whatever has come
      let left=urls.filter(Boolean).length;
      const one=()=>{if(--left<=0)apply();};
      for(const u of urls){
        if(!u)continue;
        const im=new Image();
        im.fetchPriority="low";
        im.onload=one;im.onerror=one;im.src=u;
      }
      late=setTimeout(apply,1500);
    },holdRef.current?120:380);
    return ()=>{alive=false;clearTimeout(timer);if(late)clearTimeout(late);};
  },[stripKey,vFrom,vTo]);
  const vSpan = Math.max(1, vTo - vFrom);
  const pct = (ms: number) => ((ms - vFrom) / vSpan) * 100;

  /** The bar's box while a finger drags it: read once at the start (the bar does not move under a drag), not on
   *  every pointer move -- each read after a render forced a layout. */
  const dragBox = useRef<DOMRect | null>(null);
  const msAt = (clientX: number, a = vFrom, b = vTo) => {
    const r = dragBox.current ?? track.current!.getBoundingClientRect();
    const f = Math.min(1, Math.max(0, (clientX - r.left) / r.width));
    return Math.min(to, Math.max(from, a + f * (b - a)));
  };

  const down = (e: PointerEvent) => {
    if (e.button !== 0 && e.pointerType === "mouse") return;
    track.current?.setPointerCapture(e.pointerId);
    dragBox.current = track.current?.getBoundingClientRect() ?? null;
    const ms = msAt(e.clientX);
    setDrag({ ms, vFrom, vTo, thumb: thumbAt?.(ms) ?? null });
    onScrubStart();
    onScrub(ms);
  };
  const move = (e: PointerEvent) => {
    if (drag) {
      const ms = msAt(e.clientX, drag.vFrom, drag.vTo);
      setDrag({ ...drag, ms, thumb: thumbAt?.(ms) ?? null });
      onScrub(ms);
    } else if (e.pointerType === "mouse") {
      const ms = msAt(e.clientX);
      setHover({ ms, thumb: thumbAt?.(ms) ?? null });
    }
  };
  const end = (e: PointerEvent) => {
    if (!drag) {
      dragBox.current = null;
      return;
    }
    const ms = msAt(e.clientX, drag.vFrom, drag.vTo);
    dragBox.current = null;
    // keep the view where the finger was, so the bar does not jump under it
    setAnchor(drag.vFrom);
    setDrag(null);
    if (e.pointerType !== "mouse") setHover(null);
    onCommit(ms);
  };

  // (gone under the finger: as if it had let go there)
  useWhenGone(() => {
    if (drag) onCommit(drag.ms);
  });

  const chooseSpan = (ms: number | null) => {
    setSpan(ms);
    setAnchor(null);
  };

  const ticks: number[] = [];
  const step = tickStep(vSpan);
  for (let t = Math.ceil(vFrom / step) * step; t < vTo; t += step) ticks.push(t);
  // the court PC's calls and points on the bar (a game day: hundreds), built again only when they or the view
  // change, not on every move of the playhead
  const eventMarks = useMemo(
    () =>
      events
        .filter((ev) => ev.t >= vFrom && ev.t <= vTo)
        .map((ev, i) => (
          <div key={`e${i}`} className={`bar-event is-${ev.kind}`} style={{ left: `${((ev.t - vFrom) / vSpan) * 100}%` }} />
        )),
    [events, vFrom, vTo, vSpan],
  );

  const shown = drag?.ms ?? hover?.ms ?? null;
  const thumb = (drag ? drag.thumb : hover?.thumb) ?? null;
  const showThumb = thumb !== null && thumb.url !== badThumb;
  // how far (s, tenths) its keyframe is before the moment under the finger, as the tiles' previews say it
  const thumbAhead = thumb !== null && shown !== null ? Math.round(Math.max(0, shown - thumb.wall) / 100) / 10 : 0;
  // the bubble stays on the bar: half its width from either end (wider with a thumbnail, w-40)
  const half = showThumb ? "5rem" : "2.2rem";
  const head = drag?.ms ?? current;
  const clip = (r: Range) => [Math.max(r[0], vFrom), Math.min(r[1], vTo)] as const;
  const bars = (list: Range[], key: string, background: string, opacity: number) =>
    list.map((r, i) => {
      const [a, b] = clip(r);
      if (b <= a) return null;
      return (
        <div
          key={`${key}${i}`}
          className="absolute top-3 bottom-3"
          style={{ left: `${pct(a)}%`, width: `${Math.max(0.3, pct(b) - pct(a))}%`, background, opacity }}
        />
      );
    });

  return (
    <div className="space-y-1 select-none">
      <div className="rd-film-row flex items-center gap-1 text-xs" style={{ color: "var(--muted)" }}>
        {/* on a phone the two window times and the chips do not fit one line (2026-12-22): the chips keep it, the clock in
            the header and the label above the finger still say the time */}
        <span className="tabular-nums max-[440px]:hidden">{fmtClock(vFrom)}</span>
        <div className="flex-1 flex justify-center gap-1 min-w-0">
          {SPANS.filter((z) => z.ms === null || z.ms < full).map((z) => (
            <button
              key={z.label}
              onClick={() => chooseSpan(z.ms)}
              className="seg !min-h-8 short:!min-h-7 !text-xs px-2 !rounded-full whitespace-nowrap"
              aria-pressed={z.ms === selected}
            >
              {t(z.label)}
            </button>
          ))}
        </div>
        <span className="tabular-nums max-[440px]:hidden">{fmtClock(vTo)}</span>
      </div>

      {zoomed && (
        // where the zoomed view sits inside the whole buffer
        <div className="relative h-1.5 rounded-full overflow-hidden" style={{ background: "var(--panel-2)" }}>
          <div
            className="absolute top-0 bottom-0"
            style={{
              left: `${((vFrom - from) / full) * 100}%`,
              width: `${Math.max(1, (vSpan / full) * 100)}%`,
              background: "var(--accent)",
              opacity: 0.7,
            }}
          />
        </div>
      )}

      <div className="relative">
        {shown !== null && (
          // the time under the finger, above the bar so the finger does not hide it, and the keyframe of that
          // moment on the camera the clock follows (a preview: up to a GOP before it, 1-2 s)
          <div
            className="absolute z-10 flex flex-col items-center gap-1 pointer-events-none"
            style={{
              bottom: "calc(100% + 0.5rem)",
              left: `min(max(${pct(shown)}%, ${half}), calc(100% - ${half}))`,
              transform: "translateX(-50%)",
            }}
          >
            {showThumb && (
              // marked like the tiles' previews: the time below is the finger's, the picture is its keyframe up to a
              // GOP earlier, and a referee hunting a bounce must not take one for the other (review 2026-12-12).
              // (Clipped: until the first thumbnail is in, the image has no height and the label stays hidden.)
              <div className="relative overflow-hidden rounded-md">
                {/* eslint-disable-next-line @next/next/no-img-element -- a session-checked thumbnail from our API; one <img> whose src follows the finger keeps the last picture until the next one is in */}
                <img
                  src={thumb.url}
                  alt=""
                  aria-hidden
                  draggable={false}
                  decoding="async"
                  className="block w-40 h-auto rounded-md bg-black"
                  style={{ border: "1px solid var(--accent)" }}
                  onError={() => {
                    setBadThumb(thumb.url);
                    onThumbError?.(thumb.url);
                  }}
                />
                <div className="tile-badge" data-bar-preview aria-hidden>
                  {t("c.preview")}{thumbAhead >= 0.1 ? ` −${thumbAhead.toFixed(1)} ${t("u.s")}` : ""}
                </div>
              </div>
            )}
            <div
              className="px-2 py-0.5 rounded text-xs font-semibold tabular-nums whitespace-nowrap"
              style={{ background: "var(--accent)", color: "var(--on-accent)" }}
            >
              {fmtClock(shown)}
            </div>
          </div>
        )}
        <div
          ref={track}
          role="slider"
          aria-label={t("sb.position")}
          aria-valuemin={from}
          aria-valuemax={to}
          aria-valuenow={head ?? undefined}
          aria-valuetext={head !== null ? fmtClock(head) : undefined}
          className="relative h-11 sm:h-12 short:!h-9 rounded-lg overflow-hidden touch-none cursor-pointer"
          style={{ background: "var(--panel-2)", border: "1px solid var(--line)" }}
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={end}
          onPointerCancel={end}
          onPointerLeave={() => !drag && setHover(null)}
        >
          {stripKey && strip.urls.length>0 && (stripKey===strip.key || filmHold) && <div className="rd-film" aria-hidden>
            {strip.urls.map((url,i)=><div key={i}>
              {/* eslint-disable-next-line @next/next/no-img-element -- authenticated keyframes with immutable URLs */}
              {url && <img key={url} alt="" src={url} decoding="async" fetchPriority="low"
                onError={e=>{e.currentTarget.hidden=true;onThumbError?.(url);}}/>}
            </div>)}
          </div>}
          {/* recorded: the club's green; downloaded: lime over it */}
          {bars(ranges, "r", "#2f7a47", 0.75)}
          {bars(buffered, "b", "var(--accent)", 0.35)}
          {reviewWindow && (() => {
            const [a, b] = clip(reviewWindow);
            return b > a ? (
              <div
                className="absolute top-0 bottom-0 review-window"
                style={{ left: `${pct(a)}%`, width: `${Math.max(0.6, pct(b) - pct(a))}%` }}
              />
            ) : null;
          })()}
          {ticks.map((t) => (
            <div key={t} className="absolute top-0 bottom-0 w-px" style={{ left: `${pct(t)}%`, background: "var(--line)" }} />
          ))}
          {eventMarks}
          {head !== null && head >= vFrom && head <= vTo && (
            // (as wide as the bar and moved whole: the line and its dot are painted once. With `left` the bar was painted again with every
            // step of the playhead, 2026-12-25)
            <div className="rd-head absolute inset-0 pointer-events-none" style={{ transform: `translateX(${pct(head)}%)`, willChange: "transform" }}>
              <div className="absolute top-0 bottom-0 left-0 w-0.5 -ml-px" style={{ background: "var(--accent)" }} />
              <div
                className="absolute top-1/2 left-0 rounded-full"
                style={{ width: "var(--head,14px)", height: "var(--head,14px)", margin: "calc(var(--head,14px) / -2)", background: "var(--accent)", boxShadow: "0 0 0 2px var(--bg), 0 0 12px rgba(206, 255, 101, 0.7)" }}
              />
            </div>
          )}
          {marks
            .filter((m) => m >= vFrom && m <= vTo)
            .map((m) => (
              <div key={m} className={`mark-flag ${m === activeMark ? "is-active" : ""}`} style={{ left: `${pct(m)}%` }} />
            ))}
          {hover !== null && !drag && (
            <div className="absolute top-0 bottom-0 w-px" style={{ left: `${pct(hover.ms)}%`, background: "#fff", opacity: 0.6 }} />
          )}
        </div>
      </div>
    </div>
  );
}

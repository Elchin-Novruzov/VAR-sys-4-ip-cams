"use client";

import { useEffect, useRef, useState, type MouseEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { useT } from "@/lib/i18n/client";

type T = { s: number; x: number; y: number };
const MAX = 10;
const DOUBLE_TAP_MS = 350;
const DOUBLE_TAP_PX = 30;
const AIM_PX = 12;
const AIM_ZOOM = 2.8;

/** Wheel / pinch to zoom, drag to pan, double-tap or double-click to zoom in
 *  and reset. Pure CSS transform on the child, so it works on a `<video>`
 *  without touching the decoder.
 *
 *  Touch behaviour: while unzoomed, a single finger is left to the page (so
 *  a stacked layout on a phone can still scroll) and two fingers pinch; once
 *  zoomed, a single finger pans the picture. */
export function ZoomPan({ children, className = "", skip, detail = false, aim, label }: {
  children: ReactNode; className?: string; skip?: (seconds: number) => void; detail?: boolean;
  /** While it is given, a touch on the picture brings that place into the middle, larger (the replay's "Closer", components/easy-deck.tsx). */
  aim?: () => void;
  /** The picture's name (its camera), so each tile's zoom buttons have their own spoken name (UX C132). */
  label?: string;
}) {
  const tr = useT(); // (`t` below is the zoom transform)
  const named = (words: string) => (label ? `${words}, ${label}` : words);
  const box = useRef<HTMLDivElement>(null);
  const [t, setT] = useState<T>({ s: 1, x: 0, y: 0 });
  // Pointer handlers need the latest transform without re-binding on every
  // render; the ref is synced after commit, which is before any next event.
  const tRef = useRef(t);
  useEffect(() => {
    tRef.current = t;
  }, [t]);

  const pts = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ dist: number; s: number; cx: number; cy: number; x: number; y: number } | null>(null);
  const drag = useRef<{ px: number; py: number; x: number; y: number } | null>(null);
  const lastTap = useRef<{ at: number; x: number; y: number } | null>(null);
  /** Where one finger came down, while it may still be a touch and not a pull. */
  const aimed = useRef<{ x: number; y: number } | null>(null);
  const touchDoubleAt = useRef(0);

  const clamp = (s: number, x: number, y: number): T => {
    const el = box.current;
    s = Math.min(MAX, Math.max(1, s));
    if (!el || s === 1) return { s: 1, x: 0, y: 0 };
    const w = el.clientWidth;
    const h = el.clientHeight;
    // the edges are the picture's, not the place's: over and under a picture in a taller place (or beside it in a wider one) there is nothing to see
    const v = el.querySelector("video");
    const k = v?.videoWidth ? Math.min(w / v.videoWidth, h / v.videoHeight) : 0;
    const within = (at: number, room: number, size: number) => {
      const before = (room - size) / 2;
      return size * s <= room ? (room - room * s) / 2 : Math.min(-before * s, Math.max(room - (before + size) * s, at));
    };
    return { s, x: within(x, w, k ? v!.videoWidth * k : w), y: within(y, h, k ? v!.videoHeight * k : h) };
  };

  const zoomAt = (factor: number, cx: number, cy: number) => {
    const p = tRef.current;
    const s = Math.min(MAX, Math.max(1, p.s * factor));
    const k = s / p.s;
    setT(clamp(s, cx - k * (cx - p.x), cy - k * (cy - p.y)));
  };

  const toggleZoomAt = (x: number, y: number) => {
    if (tRef.current.s > 1) setT({ s: 1, x: 0, y: 0 });
    else zoomAt(2.5, x, y);
  };

  const local = (e: { clientX: number; clientY: number }) => {
    const r = box.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };

  // Wheel: a plain wheel scrolls the page like anywhere else. Zoom needs
  // Ctrl (or Cmd) held, which is also how browsers deliver a trackpad pinch.
  // Native, non-passive listener so preventDefault works when we do zoom.
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      e.preventDefault();
      const { x, y } = local(e);
      zoomAt(Math.exp(-e.deltaY * 0.005), x, y);
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const zoomCenter = (factor: number) => {
    const el = box.current;
    if (!el) return;
    zoomAt(factor, el.clientWidth / 2, el.clientHeight / 2);
  };

  const doubleTap = (x: number, y: number) => {
    const width = box.current?.clientWidth || 1;
    if (skip && (x < width * .35 || x > width * .65)) skip(x < width / 2 ? -3 : 3);
    else toggleZoomAt(x,y);
  };

  const lastDetail = useRef(false);
  useEffect(() => {
    if (detail === lastDetail.current) return;
    lastDetail.current = detail;
    const id = requestAnimationFrame(() => {
      const el = box.current;
      if (el) setT(detail ? { s: 2, x: -el.clientWidth/2, y: -el.clientHeight/2 } : { s: 1, x: 0, y: 0 });
    });
    return () => cancelAnimationFrame(id);
  }, [detail]);

  const onPointerDown = (e: ReactPointerEvent) => {
    const p = local(e);

    aimed.current = aim && pts.current.size === 0 ? p : null;
    // double-tap on touch: browsers do not reliably send dblclick for touches
    if (!aim && e.pointerType === "touch" && pts.current.size === 0) {
      const last = lastTap.current;
      const now = performance.now();
      if (last && now - last.at < DOUBLE_TAP_MS && Math.hypot(p.x - last.x, p.y - last.y) < DOUBLE_TAP_PX) {
        lastTap.current = null;
        touchDoubleAt.current = now;
        doubleTap(p.x, p.y);
        return;
      }
      lastTap.current = { at: now, x: p.x, y: p.y };
    }

    box.current?.setPointerCapture(e.pointerId);
    pts.current.set(e.pointerId, p);
    if (pts.current.size === 1) {
      drag.current = { px: p.x, py: p.y, x: tRef.current.x, y: tRef.current.y };
    } else if (pts.current.size === 2) {
      const [a, b] = [...pts.current.values()];
      pinch.current = {
        dist: Math.hypot(a.x - b.x, a.y - b.y) || 1,
        s: tRef.current.s,
        cx: (a.x + b.x) / 2,
        cy: (a.y + b.y) / 2,
        x: tRef.current.x,
        y: tRef.current.y,
      };
      drag.current = null;
    }
  };

  const onPointerMove = (e: ReactPointerEvent) => {
    if (!pts.current.has(e.pointerId)) return;
    const p = local(e);
    pts.current.set(e.pointerId, p);
    if (aimed.current && Math.hypot(p.x - aimed.current.x, p.y - aimed.current.y) > AIM_PX) aimed.current = null;
    if (pts.current.size === 2 && pinch.current) {
      const [a, b] = [...pts.current.values()];
      const g = pinch.current;
      const s = Math.min(MAX, Math.max(1, (g.s * Math.hypot(a.x - b.x, a.y - b.y)) / g.dist));
      const k = s / g.s;
      setT(clamp(s, g.cx - k * (g.cx - g.x), g.cy - k * (g.cy - g.y)));
    } else if (pts.current.size === 1 && drag.current && tRef.current.s > 1) {
      const d = drag.current;
      setT(clamp(tRef.current.s, d.x + (p.x - d.px), d.y + (p.y - d.py)));
    }
  };

  const onPointerUp = (e: ReactPointerEvent) => {
    const at = aimed.current;
    aimed.current = null;
    if (at && aim && e.type === "pointerup" && pts.current.size === 1 && box.current) {
      const { s: was, x, y } = tRef.current;
      const s = Math.max(was, AIM_ZOOM);
      setT(clamp(s, box.current.clientWidth / 2 - ((at.x - x) / was) * s, box.current.clientHeight / 2 - ((at.y - y) / was) * s));
      aim();
    }
    pts.current.delete(e.pointerId);
    if (pts.current.size < 2) pinch.current = null;
    if (pts.current.size === 0) drag.current = null;
    else if (pts.current.size === 1) {
      const [p] = [...pts.current.values()];
      drag.current = { px: p.x, py: p.y, x: tRef.current.x, y: tRef.current.y };
    }
  };

  const onDoubleClick = (e: MouseEvent) => {
    // a touch double-tap was already handled in onPointerDown
    if (aim || performance.now() - touchDoubleAt.current < 600) return;
    const { x, y } = local(e);
    doubleTap(x, y);
  };

  return (
    <div
      ref={box}
      className={"relative overflow-hidden select-none " + className}
      style={{
        cursor: t.s > 1 ? "grab" : "zoom-in",
        // unzoomed: let the page scroll on a vertical swipe; zoomed: pan
        touchAction: t.s > 1 ? "none" : "pan-y",
      }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onDoubleClick={onDoubleClick}
    >
      {/* (relative: a drawing laid over the picture -- components/overlay-canvas.tsx -- moves with it) */}
      <div
        style={{
          position: "relative",
          transform: `translate(${t.x}px, ${t.y}px) scale(${t.s})`,
          transformOrigin: "0 0",
          width: "100%",
          height: "100%",
        }}
      >
        {children}
      </div>
      {/* visible zoom controls; stop pointer events so a tap here never starts a drag */}
      <div
        className="zoom-ctl absolute top-2 right-2 flex gap-1"
        data-zoomed={t.s > 1 ? "1" : "0"}
        onPointerDown={(e) => e.stopPropagation()}
        onDoubleClick={(e) => e.stopPropagation()}
      >
        <button type="button" onClick={() => zoomCenter(1 / 1.5)} disabled={t.s <= 1} className="zoom-btn zoom-step" aria-label={named(tr("zp.out"))}>
          −
        </button>
        <button
          type="button"
          onClick={() => setT({ s: 1, x: 0, y: 0 })}
          className="zoom-btn zoom-reset tabular-nums"
          style={{ minWidth: "3.25rem" }}
          aria-label={named(tr("zp.reset"))}
          title={tr("zp.reset")}
        >
          {t.s > 1 ? `${t.s.toFixed(1)}×` : "1×"}
        </button>
        <button type="button" onClick={() => zoomCenter(1.5)} disabled={t.s >= MAX} className="zoom-btn zoom-step" aria-label={named(tr("zp.in"))}>
          +
        </button>
      </div>
    </div>
  );
}

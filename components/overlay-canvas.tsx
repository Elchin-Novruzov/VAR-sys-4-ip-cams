"use client";

import { useEffect, useRef } from "react";
import { useLang } from "@/lib/i18n/client";
import type { Lang } from "@/lib/i18n/langs";
import type { CameraPlayer } from "@/lib/replay-player";
import type { OverlayAvailability, OverlayStatic } from "@/lib/types";
import {
  BALL_AHEAD,
  BALL_WITHIN,
  BOX_WITHIN,
  drawHud,
  drawScene,
  EVENTS_MS,
  overlayStore,
  PANEL_WITHIN,
  readColors,
  TRAIL_MS,
  type OverlayView,
} from "@/lib/overlay-draw";

/** Most pixels one canvas may hold (a zoomed picture asks for more; above
 *  this the drawing gets a little soft instead of eating a phone's memory). */
const MAX_PIXELS = 4_000_000;

/** Index of the last entry whose time is <= t, or -1 (lib/overlay-draw.ts draws with the same search). */
function lastAtOrBefore<T>(a: readonly T[], t: number, time: (x: T) => number): number {
  let lo = 0;
  let hi = a.length - 1;
  let k = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (time(a[mid]) <= t) {
      k = mid;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  return k;
}

/** What the Drawings layer shows at camera-clock moment `t`, as a key: the same key = the same pixels, so that
 *  frame is not drawn again. It follows drawScene's own rules (lib/overlay-draw.ts; change both together): the
 *  people's sample nearest the frame within BOX_WITHIN, the ball's sample of the frame (the nearest when at most
 *  BALL_AHEAD after it, else the latest before) shown within BALL_WITHIN; while the ball's trail or an event of
 *  the last EVENTS_MS fades, every moment looks different and `t` itself is the key. */
function sceneKey(view: OverlayView, t: number): string {
  const ev = view.events;
  const e = lastAtOrBefore(ev, t, (x) => x.t);
  if (e >= 0 && t - ev[e].t <= EVENTS_MS) return `t${t}`;
  const ball = view.ball;
  let j = lastAtOrBefore(ball, t, (p) => p[0]);
  if (j + 1 < ball.length && ball[j + 1][0] - t <= BALL_AHEAD && (j < 0 || ball[j + 1][0] - t < t - ball[j][0])) j += 1;
  if (j > 0 && t - ball[j - 1][0] <= TRAIL_MS) return `t${t}`;
  const dot = j >= 0 && t - ball[j][0] <= BALL_WITHIN ? ball[j][0] : "-";
  const bs = view.boxes;
  let i = lastAtOrBefore(bs, t, (s) => s[0]);
  if (i + 1 < bs.length && (i < 0 || bs[i + 1][0] - t < t - bs[i][0])) i += 1;
  const people = i >= 0 && Math.abs(bs[i][0] - t) <= BOX_WITHIN ? bs[i][0] : "-";
  return `p${people}|b${dot}`;
}

/** The same for the Analytics layer (drawHud): a detector camera's last call and how many seconds ago it was, or
 *  the club camera's panel sample within PANEL_WITHIN. */
function hudKey(view: OverlayView, st: OverlayStatic | null, t: number, offsetMs: number): string {
  if (st?.kind === "detector") {
    const ev = view.events;
    let k = lastAtOrBefore(ev, t, (e) => e.t);
    while (k >= 0 && ev[k].type !== "call") k--;
    return k < 0 ? "c-" : `c${ev[k].t}|${Math.max(0, Math.round((t - ev[k].t) / 1000))}|${offsetMs}`;
  }
  const ps = view.panel;
  const i = lastAtOrBefore(ps, t, (p) => p[0]);
  return i >= 0 && t - ps[i][0] <= PANEL_WITHIN ? `p${ps[i][0]}` : "p-";
}

/**
 * The court PC's drawings over one camera's replay picture (lib/overlay.ts,
 * lib/overlay-draw.ts), in step with the frame on screen.
 *
 * Two per tile: `scene` (Drawings: lines, wall, box, people, ball, events)
 * sits INSIDE the element ZoomPan transforms, so pinch zoom and pan move the
 * drawing with the picture; `hud` (Analytics: the court map and the rally
 * card) sits in the tile itself and stays in its corner. Both read the frame
 * on screen from the camera's player (requestVideoFrameCallback's frame, on
 * the court clock), subtract the camera's Align offset (overlay times are on
 * the camera's own recording clock), and redraw with requestAnimationFrame
 * only when what they show changed: the people's or the ball's sample, a
 * fading trail or event, the size, the zoom or the data -- not on every new
 * video frame (up to twelve canvases redrew everything 25-60 times a second
 * on a six-tile grid, readers 2026-12-10). The size and the zoom are read
 * when they change, not every frame. `data-t` always says the moment the
 * canvas shows. Mounted only while its toggle is on; a background tab gets no
 * animation frames.
 */
export function OverlayCanvas({
  camera,
  layer,
  getPlayer,
  avail,
}: {
  camera: string;
  layer: "scene" | "hud";
  getPlayer: () => CameraPlayer | undefined;
  avail: OverlayAvailability | undefined;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const lang = useLang();
  // the latest props for the frame loop (the console re-renders while it plays)
  const live = useRef<{ getPlayer: typeof getPlayer; avail: typeof avail; lang: Lang }>({ getPlayer, avail, lang });
  useEffect(() => {
    live.current = { getPlayer, avail, lang };
  });

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const store = overlayStore(camera);
    const colors = readColors();
    let raf = 0;
    let last = "";
    let shownT: number | null = null;

    // the canvas's size (CSS px) and, for the drawings, the picture's zoom: read when they change
    let cw = canvas.clientWidth;
    let ch = canvas.clientHeight;
    let zoom = 1;
    const readZoom = () => {
      if (layer === "scene" && cw > 0) zoom = canvas.getBoundingClientRect().width / cw || 1;
    };
    readZoom();
    const sized = new ResizeObserver(() => {
      cw = canvas.clientWidth;
      ch = canvas.clientHeight;
      readZoom();
    });
    sized.observe(canvas);
    // ZoomPan zooms by the inline transform of the element the drawings sit in
    const zoomed = layer === "scene" && canvas.parentElement ? new MutationObserver(readZoom) : null;
    if (zoomed && canvas.parentElement) zoomed.observe(canvas.parentElement, { attributes: true, attributeFilter: ["style"] });

    const clear = () => {
      if (last === "") return;
      last = "";
      shownT = null;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      delete canvas.dataset.t;
    };

    const frame = () => {
      raf = requestAnimationFrame(frame);
      const p = live.current.getPlayer();
      if (!p || cw === 0 || ch === 0) return clear();
      const v = p.video;
      // the frame on screen (court clock), then this camera's own clock
      // (the 120 fps view, when it shows over this camera, sets the moment of its own frame)
      const wall = p.hifpsWall ?? (v.readyState >= 2 ? (p.frameTime !== null ? p.wallAt(p.frameTime) : p.wallNow()) : null);
      if (wall === null) return clear();
      const t = Math.round(wall - p.offsetMs);
      store.ensure(t, live.current.avail);
      const view = store.view(t);

      const dpr = window.devicePixelRatio || 1;
      const k = Math.min(dpr * zoom, Math.sqrt(MAX_PIXELS / (cw * ch)));
      const what = layer === "scene" ? sceneKey(view, t) : hudKey(view, store.static, t, p.offsetMs);
      const key = `${what}|${cw}x${ch}|${k.toFixed(3)}|${zoom.toFixed(3)}|${store.version}|${v.videoWidth}x${v.videoHeight}|${live.current.lang}`;
      if (key !== last) {
        last = key;
        const bw = Math.max(1, Math.round(cw * k));
        const bh = Math.max(1, Math.round(ch * k));
        if (canvas.width !== bw || canvas.height !== bh) {
          canvas.width = bw;
          canvas.height = bh;
        }
        ctx.setTransform(bw / cw, 0, 0, bh / ch, 0, 0);
        ctx.clearRect(0, 0, cw, ch);
        if (layer === "scene") {
          // the picture's rectangle inside the element (object-fit: contain)
          const size = store.static?.size ?? view.size;
          const vw = v.videoWidth || size?.[0] || cw;
          const vh = v.videoHeight || size?.[1] || ch;
          const s = Math.min(cw / vw, ch / vh);
          const rect = { x: (cw - vw * s) / 2, y: (ch - vh * s) / 2, w: vw * s, h: vh * s };
          drawScene(ctx, { w: cw, h: ch, u: 1 / zoom, rect, st: store.static, view, t, colors, lang: live.current.lang });
        } else {
          drawHud(ctx, { w: cw, h: ch, st: store.static, view, t, offsetMs: p.offsetMs, colors, lang: live.current.lang });
        }
      }
      // for browser checks: the camera-clock moment this canvas shows (also when it looks as the last one did)
      if (t !== shownT) {
        shownT = t;
        canvas.dataset.t = String(t);
      }
    };

    const start = () => {
      cancelAnimationFrame(raf);
      if (!document.hidden) raf = requestAnimationFrame(frame);
    };
    const onVisibility = () => (document.hidden ? cancelAnimationFrame(raf) : start());
    document.addEventListener("visibilitychange", onVisibility);
    start();
    return () => {
      cancelAnimationFrame(raf);
      sized.disconnect();
      zoomed?.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [camera, layer]);

  return (
    <canvas
      ref={ref}
      aria-hidden
      data-overlay={layer}
      data-camera={camera}
      className="absolute inset-0 w-full h-full pointer-events-none"
    />
  );
}

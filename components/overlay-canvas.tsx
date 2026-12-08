"use client";

import { useEffect, useRef } from "react";
import type { CameraPlayer } from "@/lib/replay-player";
import type { OverlayAvailability } from "@/lib/types";
import { drawHud, drawScene, overlayStore, readColors } from "@/lib/overlay-draw";

/** Most pixels one canvas may hold (a zoomed picture asks for more; above
 *  this the drawing gets a little soft instead of eating a phone's memory). */
const MAX_PIXELS = 4_000_000;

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
 * only when the frame, the size, the zoom or the data changed. Mounted only
 * while its toggle is on; a background tab gets no animation frames.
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
  // the latest props for the frame loop (the console re-renders ten times a second)
  const live = useRef({ getPlayer, avail });
  useEffect(() => {
    live.current = { getPlayer, avail };
  });

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const store = overlayStore(camera);
    const colors = readColors();
    let raf = 0;
    let last = "";

    const clear = () => {
      if (last === "") return;
      last = "";
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      delete canvas.dataset.t;
    };

    const frame = () => {
      raf = requestAnimationFrame(frame);
      const p = live.current.getPlayer();
      const cw = canvas.clientWidth;
      const ch = canvas.clientHeight;
      if (!p || cw === 0 || ch === 0) return clear();
      const v = p.video;
      // the frame on screen (court clock), then this camera's own clock
      // (the 120 fps view, when it shows over this camera, sets the moment of its own frame)
      const wall = p.hifpsWall ?? (v.readyState >= 2 ? (p.frameTime !== null ? p.wallAt(p.frameTime) : p.wallNow()) : null);
      if (wall === null) return clear();
      const t = Math.round(wall - p.offsetMs);
      store.ensure(t, live.current.avail);
      const view = store.view(t);

      const zoom = layer === "scene" ? canvas.getBoundingClientRect().width / cw || 1 : 1;
      const dpr = window.devicePixelRatio || 1;
      const k = Math.min(dpr * zoom, Math.sqrt(MAX_PIXELS / (cw * ch)));
      const key = `${t}|${cw}x${ch}|${k.toFixed(3)}|${zoom.toFixed(3)}|${store.version}|${v.videoWidth}x${v.videoHeight}`;
      if (key === last) return;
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
        drawScene(ctx, { w: cw, h: ch, u: 1 / zoom, rect, st: store.static, view, t, colors });
      } else {
        drawHud(ctx, { w: cw, h: ch, st: store.static, view, t, offsetMs: p.offsetMs, colors });
      }
      // for browser checks: the camera-clock moment this canvas shows
      canvas.dataset.t = String(t);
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

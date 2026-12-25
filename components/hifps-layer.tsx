"use client";

import { useEffect, useRef, useState } from "react";
import type { CameraPlayer } from "@/lib/replay-player";
import { useLang, useT } from "@/lib/i18n/client";
import { translateKnown, whyFailed, type TFn } from "@/lib/i18n/translate";

/**
 * THE 120 FPS VIEW of a maximized detector camera (lib/drawn.ts, kind "plain").
 *
 * The site records the detector cameras as the court PC uplinks them: 25-60 fps
 * and 960 px wide, to spare the club's upload. The court PC keeps every frame
 * (120 a second, 1280x800) in its own recording. When a detector camera is
 * maximized and the replay is paused or slowed down, this asks the court PC for
 * the seconds around the moment on screen (POST /api/hifps; the piece holding
 * the moment comes first, 2 s each), and plays those pieces OVER the camera's
 * picture, on the console's clock: the console keeps every control (play,
 * pause, the slow speeds, frame steps -- 1/120 s while this shows --, the bar),
 * this follows the camera player's moment (`wallNow`, court clock) frame by
 * frame. Outside the seconds it has, the plain picture shows again; slow play
 * reaching the end of them asks for the next seconds ahead of time.
 *
 * Times: the pieces are on the camera's own recording clock (before Align),
 * the court clock = that + the camera's `offsetMs`. A piece's `start` / `end`
 * are its first frame and the end of its last, so a camera recording a little
 * under 120 fps (a Pi camera in dim light) still plays at true speed.
 *
 * Sits inside ZoomPan (pinch zoom works on the sharp picture); sets
 * `player.hifpsWall` (the moment drawn) so the Drawings follow its frames.
 */

type Chunk = { cam: string; start: number; end: number; file: string; url: string };
type Req = {
  id: string;
  from: number;
  to: number;
  state: "waiting" | "drawing" | "done" | "error";
  message: string | null;
  agentOnline: boolean;
  chunks: Chunk[];
};

export type HiFpsStatus =
  | { mode: "idle" }
  | { mode: "waiting"; msg: string }
  | { mode: "showing"; fps: number }
  | { mode: "unavailable"; msg: string };

const MAX_PIECES = 10;
const ASK_EVERY_MS = 1_500;
const OFFLINE_BACKOFF_MS = 15_000;
const PREFETCH_MS = 2_000;
/** A request nobody took this long (an older court PC that does not ask for these): say so, ask again later. */
const UNTAKEN_MS = 20_000;

export function HiFpsLayer({
  court,
  camera,
  getPlayer,
  onStatus,
}: {
  court: string;
  camera: string;
  getPlayer: () => CameraPlayer | undefined;
  onStatus: (s: HiFpsStatus) => void;
}) {
  const tr = useT(); // (the frame loop's `t` below is a moment)
  const lang = useLang();
  const [reqs, setReqs] = useState<Req[]>([]);
  const [active, setActive] = useState<string | null>(null);
  const vids = useRef<Record<string, HTMLVideoElement | null>>({});
  const live = useRef<{
    reqs: Req[];
    onStatus: (s: HiFpsStatus) => void;
    getPlayer: () => CameraPlayer | undefined;
    ask: (at: number, before?: number) => Promise<void>;
    tr: TFn;
  }>({ reqs, onStatus, getPlayer, ask: async () => {}, tr });
  const asking = useRef(false);
  const lastAsk = useRef(0);
  const offlineUntil = useRef(0);
  const failed = useRef<{ from: number; to: number; until: number }[]>([]);
  const lastStatus = useRef("");
  const askedAt = useRef<Record<string, number>>({});

  const status = (s: HiFpsStatus) => {
    const k = JSON.stringify(s);
    if (k === lastStatus.current) return;
    lastStatus.current = k;
    live.current.onStatus(s);
  };

  // follow the unfinished requests (1 s), keep their pieces
  useEffect(() => {
    const open = reqs.filter((r) => r.state === "waiting" || r.state === "drawing");
    if (!open.length) return;
    const id = setInterval(async () => {
      for (const r of open) {
        try {
          const res = await fetch(`/api/drawn/${r.id}`, { cache: "no-store" });
          if (res.status === 404) {
            setReqs((rs) => rs.filter((x) => x.id !== r.id));
            continue;
          }
          const d = (await res.json()) as { request?: Req };
          if (d.request) setReqs((rs) => rs.map((x) => (x.id === r.id ? d.request! : x)));
        } catch {
          // the next try
        }
      }
    }, 1000);
    return () => clearInterval(id);
  }, [reqs]);

  const ask = async (at: number, before?: number) => {
    asking.current = true;
    lastAsk.current = Date.now();
    try {
      const res = await fetch("/api/hifps", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ courtSlug: court, camera, at: Math.round(at), ...(before !== undefined ? { before } : {}) }),
      });
      const d = (await res.json()) as { request?: Req; error?: string };
      if (!res.ok || !d.request) throw new Error(d.error ?? `error ${res.status}`);
      const r = d.request;
      askedAt.current[r.id] = askedAt.current[r.id] ?? Date.now();
      setReqs((rs) => {
        // keep the newest few requests' pieces (a long session must not pile up videos)
        const others = rs.filter((x) => x.id !== r.id && x.state !== "error");
        return [...others.slice(-3), r];
      });
    } catch (e) {
      failed.current.push({ from: at - 2_000, to: at + 2_000, until: Date.now() + 30_000 });
      status({ mode: "unavailable", msg: translateKnown(lang, whyFailed(e)) });
    } finally {
      asking.current = false;
    }
  };

  // the latest props and state for the frame loop (the console re-renders ten times a second)
  useEffect(() => {
    live.current = { reqs, onStatus, getPlayer, ask, tr };
  });

  // the frame loop: which piece holds the moment on screen, keep it on the console's clock, ask for more
  useEffect(() => {
    let raf = 0;
    let shown: string | null = null;
    const frame = () => {
      raf = requestAnimationFrame(frame);
      const p = live.current.getPlayer();
      const wall = p?.wallNow() ?? null;
      if (!p || wall === null) return;
      const t = wall - p.offsetMs; // the camera's own clock
      const rs = live.current.reqs;
      const pieces = rs.flatMap((r) => r.chunks).filter((c) => c.cam === camera);
      const c = pieces.find((x) => x.start <= t && t < x.end);
      const v = c ? vids.current[c.url] : null;
      const ready = !!v && v.readyState >= 1 && Number.isFinite(v.duration) && v.duration > 0;

      if (c && v && ready) {
        const span = (c.end - c.start) / 1000;
        const vt = Math.min(v.duration - 1e-3, Math.max(0, ((t - c.start) / 1000) * (v.duration / span)));
        const hv = p.video;
        if (hv.paused) {
          if (!v.paused) v.pause();
          if (Math.abs(v.currentTime - vt) > 0.5 / 240 && !v.seeking) v.currentTime = vt;
        } else {
          const rate = hv.playbackRate * (v.duration / span);
          if (Math.abs(v.playbackRate - rate) > 1e-3) v.playbackRate = rate;
          if (Math.abs(v.currentTime - vt) > 0.08 && !v.seeking) v.currentTime = vt;
          if (v.paused) void v.play().catch(() => {});
        }
        if (shown !== c.url) {
          shown = c.url;
          setActive(c.url);
        }
        p.hifpsWall = c.start + (v.currentTime / v.duration) * (c.end - c.start) + p.offsetMs;
        // the pieces are encoded at 120 a second: the camera's true rate is that times video length / real span
        const fps = Math.round((120 * v.duration) / span) || 120;
        status({ mode: "showing", fps });
      } else {
        if (shown !== null) {
          shown = null;
          setActive(null);
        }
        p.hifpsWall = null;
        for (const x of Object.values(vids.current)) if (x && !x.paused) x.pause();
      }

      // ask for the seconds around the moment: paused or slowed down (judging), not while it covers it
      const hv = p.video;
      const judging = hv.paused || hv.playbackRate < 1;
      const now = Date.now();
      const holding = rs.find((r) => r.state !== "error" && r.from <= t && t < r.to);
      const failedHere = failed.current.some((f) => f.until > now && f.from <= t && t < f.to);
      failed.current = failed.current.filter((f) => f.until > now);
      const waitingOffline = rs.some((r) => r.state === "waiting" && !r.agentOnline);
      if (waitingOffline) offlineUntil.current = now + OFFLINE_BACKOFF_MS;
      // online but nobody takes it: the court PC's website is older than this view
      const untaken = rs.find((r) => r.state === "waiting" && r.agentOnline && now - (askedAt.current[r.id] ?? now) > UNTAKEN_MS);
      if (untaken && !failed.current.some((f) => f.from === untaken.from && f.to === untaken.to)) {
        failed.current.push({ from: untaken.from, to: untaken.to, until: now + 30_000 });
      }
      if (!c) {
        const err = rs.find((r) => r.state === "error" && r.message !== "superseded" && r.from <= t && t < r.to);
        if (waitingOffline || now < offlineUntil.current) {
          status({ mode: "unavailable", msg: live.current.tr("hf.notConnected") });
        } else if (untaken && untaken.from <= t && t < untaken.to) {
          status({ mode: "unavailable", msg: live.current.tr("hf.noAnswer") });
        } else if (err) {
          status({ mode: "unavailable", msg: err.message ?? live.current.tr("hf.notAvailable") });
        } else if (holding || asking.current) {
          status({ mode: "waiting", msg: live.current.tr("hf.getting") });
        } else if (!judging) {
          status({ mode: "idle" });
        }
      }
      if (asking.current || failedHere || now - lastAsk.current < ASK_EVERY_MS || now < offlineUntil.current) return;
      if (judging && !holding) {
        void live.current.ask(t);
      } else if (!hv.paused && holding && holding.state !== "waiting" && t > holding.to - PREFETCH_MS) {
        // slow play nearing the end of what it has: the next seconds, from where these end
        const next = rs.find((r) => r.state !== "error" && r.from <= holding.to && holding.to + 500 < r.to);
        if (!next) void live.current.ask(holding.to + 500, 500);
      }
    };
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      const p = live.current.getPlayer();
      if (p) p.hifpsWall = null;
    };
  }, [camera]);

  // gone: the console back to the plain picture
  useEffect(() => () => live.current.onStatus({ mode: "idle" }), []);

  const pieces = reqs
    .flatMap((r) => r.chunks)
    .filter((c) => c.cam === camera)
    .slice(-MAX_PIECES);
  return (
    <>
      {pieces.map((c) => (
        <video
          key={c.url}
          ref={(el) => {
            vids.current[c.url] = el;
            if (!el) delete vids.current[c.url];
          }}
          src={c.url}
          muted
          playsInline
          preload="auto"
          disableRemotePlayback
          disablePictureInPicture
          className="absolute inset-0 w-full h-full object-contain pointer-events-none"
          style={{ visibility: active === c.url ? "visible" : "hidden", background: active === c.url ? "#000" : undefined }}
        />
      ))}
    </>
  );
}

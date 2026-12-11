"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Pause, Pencil, Play, RotateCcw, X } from "lucide-react";
import type { CameraConfig } from "@/lib/types";
import { fmtClock } from "@/lib/time";

/**
 * DRAWN REPLAY (lib/drawn.ts): the detector cameras' recent minutes drawn
 * by the detector PC -- the wall, the box, the ball's trail, every IN / OUT
 * with its reason -- as 5-second pieces that arrive one by one. Opening the
 * replay page asks for the last two minutes (nothing is drawn unless someone
 * opens Replay; a drawing asked for in the last 2.5 minutes is reused only
 * while it still reaches within 20 s of the asked end, see lib/drawn.ts
 * createRequest); the pieces play in order as they arrive, the next one as
 * soon as it is there. Not live: the drawing needs the camera's recording.
 * Its progress is followed only while the panel is open.
 */

type Chunk = { cam: string; start: number; end: number; file: string; bytes: number; url: string };
type Req = {
  id: string;
  court: string;
  from: number;
  to: number;
  state: "waiting" | "drawing" | "done" | "error";
  message: string | null;
  agentOnline: boolean;
  chunks: Chunk[];
};

const DEFAULT_SECONDS = 120;
const RATES = [1, 0.5, 0.25];

function mmss(ms: number) {
  const s = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

export function DrawnPanel({
  court,
  cams,
  open,
  getWall,
  getNewest,
  onClose,
}: {
  court: string;
  cams: CameraConfig[];
  open: boolean;
  getWall: () => number | null;
  /** The newest recorded moment (court clock, the server's time): "Last 2 min" ends there. */
  getNewest?: () => number | null;
  onClose: () => void;
}) {
  const [req, setReq] = useState<Req | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [cam, setCam] = useState<string>(cams[0]?.path ?? "");
  const [idx, setIdx] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [waitingNext, setWaitingNext] = useState(false);
  const [rate, setRate] = useState(1);
  const [pos, setPos] = useState(0);
  const video = useRef<HTMLVideoElement | null>(null);
  const asked = useRef(false);

  const ask = useCallback(
    async (seconds: number, to?: number) => {
      setErr(null);
      try {
        const r = await fetch("/api/drawn", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ courtSlug: court, seconds, ...(to ? { to } : {}) }),
        });
        const d = await r.json();
        if (!r.ok) throw new Error(d.error ?? `error ${r.status}`);
        setReq(d.request);
        setIdx(0);
        setPlaying(true);
      } catch (e) {
        setErr((e as Error).message);
      }
    },
    [court],
  );

  // opening Replay asks for the last two minutes, once
  useEffect(() => {
    if (asked.current || cams.length === 0) return;
    asked.current = true;
    const t = setTimeout(() => void ask(DEFAULT_SECONDS), 0);
    return () => clearTimeout(t);
  }, [ask, cams.length]);

  // follow the drawing until it is done, while the panel is open: closed, nobody reads it (it was asked every
  // 1.5 s for the whole drawing on every replay open, readers 2026-12-10); opening it reads it at once
  const reqId = req?.id ?? null;
  const unfinished = !!req && req.state !== "done" && req.state !== "error";
  useEffect(() => {
    if (!open || !reqId || !unfinished) return;
    let last: string | null = null;
    const poll = async () => {
      try {
        const r = await fetch(`/api/drawn/${reqId}`, { cache: "no-store" });
        if (r.status === 404) {
          setReq(null);
          return;
        }
        // the same answer again (the court PC still busy) changes nothing
        const text = await r.text();
        if (text === last) return;
        last = text;
        const d = JSON.parse(text) as { request?: Req };
        if (d.request) setReq(d.request);
      } catch {
        // the next try
      }
    };
    const first = setTimeout(() => void poll(), 0);
    const id = setInterval(() => void poll(), 1500);
    return () => {
      clearTimeout(first);
      clearInterval(id);
    };
  }, [open, reqId, unfinished]);

  const mine = (req?.chunks ?? []).filter((c) => c.cam === cam);
  const camsKey = [...new Set((req?.chunks ?? []).map((c) => c.cam))].join(" ");
  const camsDrawn = useMemo(() => (camsKey ? camsKey.split(" ") : []), [camsKey]);
  const current = mine[idx];
  const camLabel = (p: string) => cams.find((c) => c.path === p)?.label ?? p.replace(/^.*-det-/, "");

  // a camera chosen before any piece of it: the first one that has pieces
  useEffect(() => {
    if (!mine.length && camsDrawn.length && !camsDrawn.includes(cam)) {
      const t = setTimeout(() => setCam(camsDrawn[0]), 0);
      return () => clearTimeout(t);
    }
  }, [mine.length, camsDrawn, cam]);

  // the next piece arrived while we waited for it: go on
  useEffect(() => {
    if (waitingNext && mine.length > idx + 1) {
      const t = setTimeout(() => {
        setWaitingNext(false);
        setIdx((i) => i + 1);
      }, 0);
      return () => clearTimeout(t);
    }
  }, [waitingNext, mine.length, idx]);

  useEffect(() => {
    const v = video.current;
    if (!v || !current || !open) return;
    v.playbackRate = rate;
    if (playing) void v.play().catch(() => {});
    else v.pause();
  }, [current, playing, rate, open]);

  const onEnded = () => {
    if (idx + 1 < mine.length) setIdx(idx + 1);
    else setWaitingNext(true);
  };

  const drawnMs = mine.reduce((s, c) => s + (c.end - c.start), 0);
  const spanMs = req ? req.to - req.from : DEFAULT_SECONDS * 1000;
  const status = err
    ? err
    : !req
      ? "Asking the court computer to draw the last two minutes…"
      : req.state === "error"
        ? req.message ?? "The drawing failed."
        : req.state === "waiting" && !req.agentOnline
          ? "The court computer is not connected: the drawing starts when it is (it must be on, with the Court Control website running)."
          : req.state === "waiting"
            ? "Waiting for the court computer…"
            : req.state === "drawing"
              ? `Drawing… ${mmss(drawnMs)} of ${mmss(spanMs)} ready${req.message ? ` — ${req.message}` : ""}`
              : `Drawn: ${mmss(drawnMs)}${req.message ? ` — ${req.message}` : ""}`;

  if (!open) return null;
  return (
    <div className="flex-1 min-h-0 flex flex-col gap-1 p-1" style={{ minHeight: "var(--tiles-min)" }}>
      <div
        className="shrink-0 flex flex-wrap items-center gap-1.5 px-2 py-1.5 rounded-lg text-sm"
        style={{ background: "var(--panel)", border: "1px solid var(--line)" }}
      >
        <Pencil className="icon" aria-hidden style={{ color: "var(--accent)" }} />
        <span className="display text-lg leading-none pt-0.5">Drawn replay</span>
        <span className="text-xs muted min-w-0 flex-1" role="status">
          {status}
        </span>
        {camsDrawn.length > 1 &&
          camsDrawn.map((p) => (
            <button
              key={p}
              className="seg !text-xs !min-h-8 px-2"
              aria-pressed={p === cam}
              onClick={() => {
                setCam(p);
                setIdx(0);
                setWaitingNext(false);
              }}
            >
              {camLabel(p)}
            </button>
          ))}
        {/* with its end (the newest moment recorded): a drawing of the newest seconds; an earlier drawing is
            reused only when it reaches within 20 s of that end (lib/drawn.ts createRequest) */}
        <button
          className="!text-xs !min-h-8 px-2 inline-flex items-center gap-1"
          onClick={() => void ask(DEFAULT_SECONDS, getNewest?.() ?? undefined)}
        >
          <RotateCcw className="icon" aria-hidden />
          Last 2 min
        </button>
        <button
          className="!text-xs !min-h-8 px-2"
          title="The 60 seconds before the moment the replay shows, and 30 after"
          onClick={() => {
            const w = getWall();
            if (w !== null) void ask(90, w + 30_000);
          }}
        >
          Around the replay&apos;s moment
        </button>
        <button className="!min-h-8 px-2" aria-label="close the drawn replay" onClick={onClose}>
          <X className="icon" aria-hidden />
        </button>
      </div>

      <div className="relative flex-1 min-h-0 rounded-lg overflow-hidden" style={{ background: "#000", border: "1px solid var(--line)" }}>
        {current ? (
          <video
            key={current.url}
            ref={video}
            src={current.url}
            className="absolute inset-0 w-full h-full object-contain"
            playsInline
            muted
            autoPlay={playing}
            onEnded={onEnded}
            onTimeUpdate={(e) => setPos((e.target as HTMLVideoElement).currentTime)}
          />
        ) : (
          <div className="absolute inset-0 grid place-items-center text-sm muted px-4 text-center">
            {req?.state === "error" ? status : "The first 5 seconds appear here as soon as they are drawn."}
          </div>
        )}
        {current && (
          <span className="pill absolute left-2 top-2 tabular-nums">
            {camLabel(cam)} · {fmtClock(current.start + pos * 1000)}
          </span>
        )}
        {waitingNext && (
          <span className="pill pill-live absolute right-2 top-2">Drawing the next 5 seconds…</span>
        )}
      </div>

      <div className="shrink-0 flex flex-wrap items-center gap-1.5 px-1 py-1">
        <button
          className="!min-h-9 px-2"
          aria-label="previous 5 seconds"
          disabled={idx === 0}
          onClick={() => {
            setWaitingNext(false);
            setIdx((i) => Math.max(0, i - 1));
          }}
        >
          <ChevronLeft className="icon" aria-hidden />
        </button>
        <button className="btn-accent !min-h-9 px-3 inline-flex items-center gap-1.5" onClick={() => setPlaying((p) => !p)}>
          {playing ? <Pause className="icon" aria-hidden /> : <Play className="icon" aria-hidden />}
          {playing ? "Pause" : "Play"}
        </button>
        <button
          className="!min-h-9 px-2"
          aria-label="next 5 seconds"
          disabled={idx + 1 >= mine.length}
          onClick={() => {
            setWaitingNext(false);
            setIdx((i) => Math.min(mine.length - 1, i + 1));
          }}
        >
          <ChevronRight className="icon" aria-hidden />
        </button>
        <span className="text-xs muted tabular-nums">
          {mine.length ? `piece ${Math.min(idx + 1, mine.length)} of ${mine.length}` : ""}
        </span>
        <span className="flex-1" />
        {RATES.map((r) => (
          <button key={r} className="seg !text-xs !min-h-8 px-2" aria-pressed={rate === r} onClick={() => setRate(r)}>
            {r}×
          </button>
        ))}
      </div>
    </div>
  );
}

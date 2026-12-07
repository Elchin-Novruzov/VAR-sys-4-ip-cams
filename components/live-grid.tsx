"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, History, Maximize2, Minimize2, RotateCcw } from "lucide-react";
import type Hls from "hls.js";
import type { CameraConfig, CourtConfig } from "@/lib/types";
import { ZoomPan } from "./zoom-pan";
import { BallLoader } from "./brand";

/** What the live grid needs from each tile to keep the cameras in step:
 *  its video, and an estimate of when the frame on screen reached the server. */
export type LiveClock = { video: HTMLVideoElement; frameDate: () => number | null };

/** Live sync: each player starts wherever its first playlist put it, and
 *  stalls push it further back, so the tiles drift apart by up to a few
 *  seconds. MediaMTX cuts every camera's live segments as the frames arrive,
 *  so a player's distance behind its own live edge (hls.js `latency`: edge +
 *  playlist age − position) dates the frame on screen in server-arrival time;
 *  the camera's Align offset is added on top. MediaMTX's playlists carry no
 *  PROGRAM-DATE-TIME (checked 2026-10-28), so this is the clock there is.
 *  Pictures ahead of the slowest one slow down a little until they show the
 *  same moment; one more than 2.5 s ahead jumps back. */
const SYNC_EVERY_MS = 500;
/** Reads as "In sync" up to this spread; the easing starts well below it. */
const SYNC_OK_MS = 120;
const SYNC_EASE_MS = 40;
/** A tile whose camera is not streaming asks again this often. */
const LIVE_RETRY_MS = 5000;
/** How often the page asks which cameras to show: the detector PC's
 *  high-speed cameras join an open page when its run starts, and leave when
 *  it stops. */
const CAMERAS_EVERY_MS = 6000;
const NO_HLS = "This browser cannot play the live stream.";
const SYNC_JUMP_MS = 2500;

/** Live view over the proxied HLS stream: hls.js, or the browser's own HLS
 *  where there is no Media Source (older iPhones). Latency is a few seconds;
 *  the point of the product is replay, and the live tile is there to confirm
 *  the cameras are up. */
export function HlsPlayer({
  src,
  className,
  onClock,
  onLive,
}: {
  src: string;
  className?: string;
  /** Hands the live grid this tile's clock (null when the player goes). */
  onClock?: (clock: LiveClock | null) => void;
  /** Whether the tile shows a moving picture (the page's "Live" reads it). */
  onLive?: (live: boolean) => void;
}) {
  const ref = useRef<HTMLVideoElement>(null);
  const [err, setErr] = useState<string | null>(null);
  const [playing, setPlaying] = useState(false);
  const clockTo = useRef(onClock);
  const liveTo = useRef(onLive);
  useEffect(() => {
    clockTo.current = onClock;
    liveTo.current = onLive;
  });
  useEffect(() => {
    liveTo.current?.(playing && !err);
  }, [playing, err]);
  useEffect(() => () => liveTo.current?.(false), []);

  useEffect(() => {
    const video = ref.current;
    if (!video) return;
    let hls: Hls | undefined;
    let cancelled = false;
    let retry: ReturnType<typeof setTimeout> | undefined;

    const frameDate = (): number | null => {
      let behind: number;
      if (hls) behind = hls.latency;
      else {
        // Safari's own HLS: the distance from the end of the seekable range
        const r = video.seekable;
        if (!r.length) return null;
        behind = r.end(r.length - 1) - video.currentTime;
      }
      return Number.isFinite(behind) && behind > 0 ? Date.now() - behind * 1000 : null;
    };
    clockTo.current?.({ video, frameDate });

    (async () => {
      // hls.js first, as on the replay page: Chrome now answers "maybe" for
      // HLS too, and its own player left the second camera at a black tile
      // with MediaMTX's low-latency playlists (2026-10-28). The browser's
      // own HLS is for the phones without Media Source (older iPhones).
      const { default: HlsCtor } = await import("hls.js");
      if (cancelled) return;
      if (!HlsCtor.isSupported()) {
        if (video.canPlayType("application/vnd.apple.mpegurl")) {
          video.src = src;
          await video.play().catch(() => {});
        } else setErr(NO_HLS);
        return;
      }
      hls = new HlsCtor({ lowLatencyMode: true, liveSyncDurationCount: 3, backBufferLength: 30 });
      // a camera that is not streaming (relay off, detector PC away) or
      // dropped: say so in words and try again every few seconds, so the
      // tile comes back by itself when the camera does
      hls.on(HlsCtor.Events.ERROR, (_e, data) => {
        if (!data.fatal) return;
        const h = hls;
        if (data.type === HlsCtor.ErrorTypes.MEDIA_ERROR) {
          h?.recoverMediaError();
          return;
        }
        setErr(
          data.details.startsWith("manifest")
            ? "This camera is not streaming right now."
            : "The live picture dropped. Reconnecting…",
        );
        if (retry) clearTimeout(retry);
        retry = setTimeout(() => {
          if (!cancelled && h) h.loadSource(src);
        }, LIVE_RETRY_MS);
      });
      hls.on(HlsCtor.Events.MANIFEST_PARSED, () => {
        setErr(null);
        void video.play().catch(() => {});
      });
      hls.loadSource(src);
      hls.attachMedia(video);
    })();

    return () => {
      cancelled = true;
      if (retry) clearTimeout(retry);
      clockTo.current?.(null);
      hls?.destroy();
    };
  }, [src]);

  return (
    <div className="relative w-full h-full">
      <video
        ref={ref}
        muted
        playsInline
        autoPlay
        onPlaying={() => setPlaying(true)}
        className={className ?? "w-full h-full object-contain bg-black"}
      />
      {!playing && !err && (
        <div className="absolute inset-0 grid place-items-center pointer-events-none">
          <BallLoader label="Connecting" className="scale-75" />
        </div>
      )}
      {err && (
        <div className="absolute inset-0 grid place-items-center content-center gap-1 text-sm bg-black/60 p-4 text-center pointer-events-none">
          <span className="muted">{err}</span>
          {err !== NO_HLS && <span className="text-xs muted opacity-70">Trying again every few seconds</span>}
        </div>
      )}
    </div>
  );
}

/** Same tiling as the replay page: two side by side (stacked in portrait),
 *  then 2 x 2, then 3 x 2. */
function liveGridFor(n: number): string {
  if (n <= 1) return "grid-cols-1 grid-rows-1";
  if (n === 2) return "portrait:grid-rows-2 portrait:grid-cols-1 landscape:grid-cols-2 landscape:grid-rows-1";
  if (n <= 4) return "grid-cols-2 grid-rows-2";
  if (n <= 6) return "portrait:grid-cols-2 portrait:grid-rows-3 landscape:grid-cols-3 landscape:grid-rows-2";
  // the club's two and up to seven high-speed cameras of the whole court
  return "portrait:grid-cols-2 landscape:grid-cols-3 auto-rows-fr";
}

/** Focus, as on the replay page: "all", "group:<var|detector>", or one camera's path. */
function liveShown(focus: string, cam: CameraConfig): boolean {
  if (focus === "all" || focus === cam.path) return true;
  return focus.startsWith("group:") && (cam.group ?? "var") === focus.slice(6);
}

type FsDoc = Document & { webkitFullscreenElement?: Element | null; webkitExitFullscreen?: () => Promise<void> | void };
type FsEl = HTMLElement & { webkitRequestFullscreen?: () => Promise<void> | void };

export function LiveGrid({ court }: { court: CourtConfig }) {
  const clocks = useRef<Record<string, LiveClock>>({});
  // which cameras are on screen (hidden ones are not loaded at all), and one of them full screen
  const [focus, setFocus] = useState("all");
  const [fullCam, setFullCam] = useState<string | null>(null);
  const focusBeforeFull = useRef<string | null>(null);
  const pageRef = useRef<HTMLDivElement | null>(null);
  // the tiles showing a moving picture now
  const [liveSet, setLiveSet] = useState<Record<string, boolean>>({});
  /** Spread between the tiles' pictures (ms), null while fewer than two play
   *  or the streams carry no dates. */
  const [spread, setSpread] = useState<number | null>(null);
  const router = useRouter();
  const shown = court.cameras.map((c) => c.path).join(",");
  const highSpeed = court.cameras.filter((c) => c.group === "detector").length;

  useEffect(() => {
    // a high-speed camera started or stopped: the server page gives the new
    // list; the tiles already playing keep playing (same keys)
    const check = async () => {
      if (document.hidden) return;
      try {
        const res = await fetch(`/api/live/cameras?court=${encodeURIComponent(court.slug)}`, { cache: "no-store" });
        if (!res.ok) return;
        const { cameras } = (await res.json()) as { cameras: string[] };
        if (cameras.join(",") !== shown) router.refresh();
      } catch {
        // offline for a moment: ask again next time
      }
    };
    const t = setInterval(() => void check(), CAMERAS_EVERY_MS);
    return () => clearInterval(t);
  }, [court.slug, shown, router]);

  useEffect(() => {
    // browser tests (and ?debug on any build) can read the tiles' clocks
    if (process.env.NODE_ENV !== "production" || new URLSearchParams(window.location.search).has("debug")) {
      (window as unknown as { __live: unknown }).__live = clocks.current;
    }
    let offsets: Record<string, number> = {};
    const loadOffsets = async () => {
      try {
        const res = await fetch(`/api/replay/state?court=${encodeURIComponent(court.slug)}`, { cache: "no-store" });
        if (!res.ok) return;
        const data = (await res.json()) as { cameras: Record<string, { offsetMs?: number }> };
        offsets = Object.fromEntries(Object.entries(data.cameras).map(([k, v]) => [k, v.offsetMs ?? 0]));
      } catch {
        // keep the last known offsets
      }
    };
    void loadOffsets();
    const reload = setInterval(() => void loadOffsets(), 30_000);

    const sync = setInterval(() => {
      if (document.hidden) return;
      const tiles = Object.entries(clocks.current)
        .map(([path, c]) => {
          const d = c.frameDate();
          return { v: c.video, at: d === null ? null : d + (offsets[path] ?? 0) };
        })
        .filter((t): t is { v: HTMLVideoElement; at: number } => t.at !== null && !t.v.paused && t.v.readyState >= 3);
      if (tiles.length < 2) {
        for (const c of Object.values(clocks.current)) if (c.video.playbackRate !== 1) c.video.playbackRate = 1;
        setSpread(null);
        return;
      }
      const slowest = Math.min(...tiles.map((t) => t.at));
      let worst = 0;
      for (const t of tiles) {
        const ahead = t.at - slowest;
        worst = Math.max(worst, ahead);
        if (ahead > SYNC_JUMP_MS) {
          t.v.currentTime = Math.max(0, t.v.currentTime - ahead / 1000);
          t.v.playbackRate = 1;
        } else if (ahead > SYNC_EASE_MS) {
          t.v.playbackRate = Math.max(0.8, 1 - ahead / 2000);
        } else if (t.v.playbackRate !== 1) {
          t.v.playbackRate = 1;
        }
      }
      // round, so the header re-renders only when the reading changes
      const shown = Math.round(worst / 20) * 20;
      setSpread((s) => (s === shown ? s : shown));
    }, SYNC_EVERY_MS);

    return () => {
      clearInterval(reload);
      clearInterval(sync);
    };
  }, [court.slug]);

  const groups = [...new Set(court.cameras.map((c) => c.group ?? "var"))];
  const focusNow = court.cameras.some((c) => liveShown(focus, c)) ? focus : "all";
  const shownCams = court.cameras.filter((c) => liveShown(focusNow, c));
  const fullShown = fullCam !== null && court.cameras.some((c) => c.path === fullCam);
  const tiles = fullShown ? court.cameras.filter((c) => c.path === fullCam) : shownCams;
  // of the cameras on screen (a hidden one is not loaded, so not counted against the page)
  const liveCount = tiles.filter((c) => liveSet[c.path]).length;

  const leaveFull = () => {
    const doc = document as FsDoc;
    if (doc.fullscreenElement ?? doc.webkitFullscreenElement) void (doc.exitFullscreen ?? doc.webkitExitFullscreen)?.call(doc);
    setFullCam(null);
    if (focusBeforeFull.current !== null) setFocus(focusBeforeFull.current);
    focusBeforeFull.current = null;
  };
  const leaveRef = useRef(leaveFull);
  useEffect(() => {
    leaveRef.current = leaveFull;
  });
  const toggleFull = (path: string) => {
    if (fullCam !== null) return leaveFull();
    focusBeforeFull.current = focusNow;
    setFullCam(path);
    const el = pageRef.current as FsEl | null;
    const req = el?.requestFullscreen ?? el?.webkitRequestFullscreen;
    if (el && req) {
      try {
        void Promise.resolve(req.call(el)).catch(() => {});
      } catch {
        // no element full screen (an iPhone): the page covers the screen instead
      }
    }
  };
  const switchFull = (dir: -1 | 1) => {
    const list = court.cameras.map((c) => c.path);
    if (fullCam === null || list.length < 2) return;
    setFullCam(list[(list.indexOf(fullCam) + dir + list.length) % list.length]);
  };
  useEffect(() => {
    const h = () => {
      const doc = document as FsDoc;
      if (!(doc.fullscreenElement ?? doc.webkitFullscreenElement)) leaveRef.current();
    };
    document.addEventListener("fullscreenchange", h);
    document.addEventListener("webkitfullscreenchange", h);
    return () => {
      document.removeEventListener("fullscreenchange", h);
      document.removeEventListener("webkitfullscreenchange", h);
    };
  }, []);
  // keyboard: F full screen (the first camera on screen), , . other cameras, Esc leaves
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || e.ctrlKey || e.metaKey || e.altKey) return;
      const k = e.key.toLowerCase();
      if (k === "f") {
        const target = fullCam ?? shownCams[0]?.path;
        if (target) toggleFull(target);
      } else if (fullCam !== null && (k === "," || k === ".")) switchFull(k === "," ? -1 : 1);
      else if (e.key === "Escape" && fullCam !== null) leaveFull();
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  });

  return (
    <div
      ref={pageRef}
      className={`live-page flex flex-col overflow-y-auto fade ${fullShown ? "fixed inset-0 z-[60]" : ""}`}
      style={{
        height: fullShown ? "100dvh" : "calc(100dvh - var(--chrome-top))",
        background: fullShown ? "var(--bg)" : undefined,
        paddingTop: fullShown ? "env(safe-area-inset-top)" : undefined,
      }}
    >
      <div
        className={`shrink-0 flex flex-wrap items-center gap-x-2 gap-y-1 px-2 sm:px-3 py-1.5 ${fullShown ? "short:!hidden" : ""}`}
        style={{ borderBottom: "1px solid var(--line)" }}
      >
        <Link href="/courts" className="grid place-items-center h-9 w-9 rounded-full muted hover:!text-[var(--accent)]" aria-label="back to courts">
          <ChevronLeft className="icon" aria-hidden />
        </Link>
        <h1 className="display text-2xl sm:text-[1.7rem] pt-0.5 truncate min-w-0">{court.name}</h1>
        {/* what is really coming in: "Live" with a moving picture, else said plainly */}
        <span
          className={`pill tabular-nums ${liveCount > 0 ? "pill-live" : "pill-bad"}`}
          title={`${liveCount} of the ${tiles.length} cameras on screen streaming`}
        >
          {liveCount > 0 && <span className="dot live" />}
          {liveCount > 0 ? (liveCount < tiles.length ? `Live · ${liveCount}/${tiles.length}` : "Live") : "No signal"}
        </span>
        {highSpeed > 0 && (
          <span className="pill pill-quiet hidden sm:inline-flex" title="The in/out system's high-speed cameras, sent by the detector PC while it runs">
            +{highSpeed} high-speed
          </span>
        )}
        {spread !== null && (
          <span
            className={`pill tabular-nums ${spread <= SYNC_OK_MS ? "pill-ok" : "pill-quiet"}`}
            title="The cameras are held on the same moment (the time each frame reached the server, with the Align offsets)"
          >
            {spread <= SYNC_OK_MS ? "In sync" : `Syncing ${(spread / 1000).toFixed(1)} s`}
          </span>
        )}
        <Link href={`/courts/${court.slug}`} className="btn btn-accent ml-auto !min-h-10 text-sm sm:order-last">
          <History className="icon" aria-hidden />
          <span className="hidden sm:inline">Replay</span>
        </Link>
        {court.cameras.length > 1 && !fullShown && (
          // which cameras: as on the replay page; a row of its own on a phone
          <div className="flex gap-1 basis-full sm:basis-auto sm:ml-auto items-center" role="group" aria-label="cameras shown">
            <button
              className="seg !text-xs !min-h-8 px-2 flex-1 sm:flex-none whitespace-nowrap"
              aria-pressed={focusNow === "all"}
              onClick={() => setFocus("all")}
            >
              {court.cameras.length === 2 ? "Both" : "All"}
            </button>
            {groups.length > 1 &&
              groups.map((g) => (
                <button
                  key={g}
                  className="seg !text-xs !min-h-8 px-2 flex-1 sm:flex-none whitespace-nowrap"
                  aria-pressed={focusNow === `group:${g}`}
                  onClick={() => setFocus(`group:${g}`)}
                >
                  {g === "var" ? "VAR" : "High-speed"}
                </button>
              ))}
            <select
              aria-label="show one camera"
              className="!text-xs !min-h-8 px-1 flex-1 sm:flex-none min-w-0 rounded-lg"
              style={
                court.cameras.some((c) => c.path === focusNow)
                  ? { background: "var(--accent)", color: "var(--on-accent)", borderColor: "transparent" }
                  : { background: "transparent" }
              }
              value={court.cameras.some((c) => c.path === focusNow) ? focusNow : ""}
              onChange={(e) => e.target.value && setFocus(e.target.value)}
            >
              <option value="">One camera…</option>
              {court.cameras.map((cam) => (
                <option key={cam.path} value={cam.path}>
                  {cam.label}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>
      <div className={`tiles flex-1 grid gap-1 p-1 ${liveGridFor(tiles.length)}`} style={{ minHeight: "clamp(200px, 45dvh, 520px)" }}>
        {tiles.map((cam) => (
          <div
            key={cam.path}
            className="tile relative min-h-0 rounded-lg overflow-hidden"
            style={{ background: "#000", border: fullShown ? "none" : "1px solid var(--line)" }}
          >
            <ZoomPan className="w-full h-full">
              <HlsPlayer
                src={`/api/video/hls/${encodeURIComponent(cam.path)}/index.m3u8`}
                onClock={(c) => {
                  if (c) clocks.current[cam.path] = c;
                  else delete clocks.current[cam.path];
                }}
                onLive={(on) => setLiveSet((m) => (!!m[cam.path] === on ? m : { ...m, [cam.path]: on }))}
              />
            </ZoomPan>
            {fullShown && court.cameras.length > 1 ? (
              <div className="absolute left-2 top-2 z-10 flex items-center gap-1">
                <button className="zoom-btn !px-2" onClick={() => switchFull(-1)} aria-label="previous camera" title="Previous camera (,)">
                  <ChevronLeft className="icon" aria-hidden />
                </button>
                <div className="tile-label pointer-events-none">{cam.label}</div>
                <button className="zoom-btn !px-2" onClick={() => switchFull(1)} aria-label="next camera" title="Next camera (.)">
                  <ChevronRight className="icon" aria-hidden />
                </button>
              </div>
            ) : (
              <div className="absolute left-2 top-2 tile-label pointer-events-none">{cam.label}</div>
            )}
            <button
              className="tile-full !min-h-9 !min-w-9 !px-2 absolute right-2 bottom-2 z-10 rounded-full glass inline-flex items-center justify-center"
              aria-label={fullShown ? "leave full screen" : `${cam.label} full screen`}
              title={fullShown ? "Leave full screen (Esc or F)" : "Full screen (F)"}
              onClick={() => toggleFull(cam.path)}
            >
              {fullShown ? <Minimize2 className="icon" aria-hidden /> : <Maximize2 className="icon" aria-hidden />}
            </button>
          </div>
        ))}
      </div>
      {/* instant replay: open the replay that far back, already playing */}
      <div
        className="shrink-0 px-2 sm:px-3 pt-2 space-y-1.5"
        style={{
          borderTop: "1px solid var(--line)",
          background: "var(--panel)",
          paddingBottom: "max(0.5rem, env(safe-area-inset-bottom))",
        }}
      >
        <div className="instant-row flex items-center gap-1.5">
          <span className="eyebrow hidden sm:inline pr-1">Instant replay</span>
          {[10, 30, 60].map((s) => (
            <Link key={s} href={`/courts/${court.slug}?back=${s}`} className="btn btn-accent flex-1 sm:flex-none !min-h-11">
              <RotateCcw className="icon" aria-hidden />
              {s} s
            </Link>
          ))}
        </div>
        <p className="text-xs muted">Live runs a few seconds behind the court. For anything disputed, use replay.</p>
      </div>
    </div>
  );
}

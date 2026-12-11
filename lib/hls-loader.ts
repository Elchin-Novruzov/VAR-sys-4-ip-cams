/**
 * hls.js for the replay and live players (2026-12-10, the load-time overhaul): the LIGHT build, downloaded once
 * per page and as early as possible, and its transmuxer worker.
 *
 * Usage (lib/replay-player.ts, components/live-grid.tsx):
 *
 *   import { hlsWorkerConfig, loadHls } from "@/lib/hls-loader";
 *   // at the top of the module: the download starts beside the page's own scripts, not after hydration
 *   // (the first playlist went out 0.3-0.45 s later on a cold open, measured 2026-12-10)
 *   if (typeof window !== "undefined") void loadHls();
 *   ...
 *   const Hls = await loadHls();
 *   const hls = new Hls({ ...hlsWorkerConfig(), ...the player's own settings });
 *
 * Import hls.js's types only (`import type ... from "hls.js"`): a value imported from "hls.js" puts the full build
 * back in the page next to this one.
 *
 * The light build (`hls.js/light` = dist/hls.light.mjs): 371 KB minified instead of 592 KB, about 60 KB less
 * compressed on every cold open. It has everything these players use -- low-latency HLS (_HLS_msn, _HLS_skip,
 * CAN-SKIP-UNTIL), delta playlists, PROGRAM-DATE-TIME, Managed Media Source -- and leaves out subtitles, alternate
 * audio, DRM, CMCD, interstitials, I-frame trick play, Media Capabilities and HEVC / AC-3 inside MPEG-TS (our
 * streams are fMP4). Typed as the full build: the same class, and hls.js ships no types for the light entry.
 *
 * The worker: hls.js's ESM builds do not bundle their transmuxer worker (its README: "The ESM builds do not bundle
 * the transmuxer Web Worker"), so `enableWorker: true` alone did nothing and all six players demuxed every segment
 * on the main thread, the one the console, the scrubber and the drawings run on (10-20 ms bursts after a jump).
 * scripts/copy-hls-worker.mjs copies the installed hls.js's dist/hls.worker.js to public/hls.worker.js at every
 * build and dev start (git-ignored). That file is the one worker hls.js publishes for its ESM builds: built from
 * the same source as the light build's side of the conversation (src/demux/transmuxer-worker.ts and
 * transmuxer-interface.ts, checked in 1.7.1), with every demuxer of the full build (a superset), and each player
 * sends it its own config, so it works as the light build's own would.
 * The page fetches it at low priority beside hls.js and keeps it as a blob: URL:
 * - hls.js starts its worker when the first segment arrives: a file on the network would cost a round trip then
 *   (a revalidation, public files are served max-age=0) on a line full of video, right when the picture is due;
 * - a page keeps the worker of ITS hls.js for its whole life: after a deploy, a courtside page open for hours
 *   never pairs its old hls.js with a new worker (their messages are no stable interface);
 * - the copy in the browser's cache is taken as it is, old or not (`cache: "force-cache"`): a reopened page has
 *   its worker at once, before hls.js itself, instead of one revalidation round trip later, when the players have
 *   started without it. Safe because the version is checked: a cached worker of another hls.js (the site updated
 *   since) is never used, the current file is fetched once and serves the players created after it;
 * - the file is checked: a 200, JavaScript (not the login page of an expired session), and the same hls.js
 *   version as the page (the worker's own log line says it, "... in hls.js version 1.7.1"). Otherwise there is
 *   no worker and hls.js transmuxes on the main thread as before (a worker that fails to start makes hls.js drop
 *   and download the segment again: never hand it a doubtful one).
 * A player created before the worker is here simply runs without one; nothing ever waits for the worker.
 */
import type Hls from "hls.js";

const WORKER_FILE = "/hls.worker.js";

let hlsModule: Promise<typeof Hls> | null = null;
/** The loaded hls.js's version, set before any caller gets the class: hlsWorkerConfig() compares with it. */
let hlsVersion: string | null = null;
/** The worker's code as a blob: URL and the hls.js version it says it is; null until it is here. */
let worker: { url: string; version: string } | null = null;
let workerAsked = false;
let workerRefetched = false;

/** The hls.js light build, downloaded once per page. A failed download (a network blip) is not kept: the next call
 *  tries again. */
export function loadHls(): Promise<typeof Hls> {
  if (!hlsModule) {
    // @ts-expect-error -- hls.js ships no type declarations for its light entry; it is the full build's class
    const loading: Promise<typeof Hls> = import("hls.js/light").then((m: { default: typeof Hls }) => {
      // here, not in a later step: the callers' own `await loadHls()` runs right after this
      hlsVersion = m.default.version;
      recheckWorker();
      return m.default;
    });
    hlsModule = loading;
    loading.catch(() => {
      if (hlsModule === loading) hlsModule = null;
    });
    if (typeof window !== "undefined" && !workerAsked) {
      workerAsked = true;
      void fetchWorker("force-cache");
    }
  }
  return hlsModule;
}

/** A worker of another hls.js than the page's (an old copy from the browser's cache): fetch the current one, once. */
function recheckWorker() {
  if (worker && hlsVersion && worker.version !== hlsVersion && !workerRefetched) {
    workerRefetched = true;
    void fetchWorker("no-cache");
  }
}

async function fetchWorker(cache: RequestCache): Promise<void> {
  if (typeof Worker === "undefined") return;
  try {
    // low priority: on a cold open the page's own scripts and hls.js come first
    const res = await fetch(WORKER_FILE, { cache, priority: "low" });
    if (!res.ok || res.redirected || !(res.headers.get("content-type") ?? "").includes("javascript")) return;
    const code = await res.text();
    const version = /in hls\.js version ([\w.+-]+)/.exec(code)?.[1];
    if (!version) return;
    // a replaced worker was never handed out: hlsWorkerConfig() gives only one of the page's own version
    if (worker) URL.revokeObjectURL(worker.url);
    worker = { url: URL.createObjectURL(new Blob([code], { type: "text/javascript" })), version };
    recheckWorker();
  } catch {
    // no worker: hls.js transmuxes on the main thread
  }
}

/** The worker settings for `new Hls({...})`: the checked worker once it is here, else none (the main thread).
 *  Call it after `await loadHls()`. */
export function hlsWorkerConfig(): { enableWorker: boolean; workerPath?: string } {
  return worker && worker.version === hlsVersion ? { enableWorker: true, workerPath: worker.url } : { enableWorker: false };
}

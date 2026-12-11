// MediaMTX HTTP endpoints, as reached from the Next.js server. Never exposed
// to the browser: every request goes through a route handler that first
// checks the session and that the camera path is one of a court's
// (lib/courts.ts getCamera).
const PLAYBACK_URL = (process.env.MEDIAMTX_PLAYBACK_URL ?? "http://127.0.0.1:9996").replace(/\/$/, "");
const HLS_URL = (process.env.MEDIAMTX_HLS_URL ?? "http://127.0.0.1:8888").replace(/\/$/, "");
const API_URL = (process.env.MEDIAMTX_API_URL ?? "http://127.0.0.1:9997").replace(/\/$/, "");

/** Basic auth for MediaMTX's HTTP listeners, only if the config gives the
 *  site a named user. By default the site is allowed by source IP instead
 *  (see authInternalUsers in infra/mediamtx.yml). */
function authHeaders(): Record<string, string> {
  const user = process.env.MEDIAMTX_READ_USER;
  const pass = process.env.MEDIAMTX_READ_PASS;
  if (!user || !pass) return {};
  return { Authorization: "Basic " + Buffer.from(`${user}:${pass}`).toString("base64") };
}

export type RecordingFormat = "fmp4" | "mp4";

/** MediaMTX: GET /get?path=&start=RFC3339&duration=seconds&format=fmp4|mp4 */
export function recordingUrl(
  cameraPath: string,
  start: Date,
  durationSec: number,
  format: RecordingFormat = "fmp4",
): URL {
  const u = new URL(`${PLAYBACK_URL}/get`);
  u.searchParams.set("path", cameraPath);
  u.searchParams.set("start", start.toISOString());
  u.searchParams.set("duration", durationSec.toFixed(3));
  u.searchParams.set("format", format);
  return u;
}

/** Streams a time range of one camera's recording. The caller owns the body. */
export async function fetchRecording(
  cameraPath: string,
  start: Date,
  durationSec: number,
  format: RecordingFormat = "fmp4",
): Promise<Response> {
  return fetch(recordingUrl(cameraPath, start, durationSec, format), {
    headers: authHeaders(),
    cache: "no-store",
  });
}

/** One file of the live HLS stream (index.m3u8, stream.m3u8, init.mp4, parts). */
export async function fetchHls(cameraPath: string, file: string, search: string): Promise<Response> {
  const u = new URL(`${HLS_URL}/${encodeURIComponent(cameraPath)}/${file}`);
  u.search = search;
  return fetch(u, { headers: authHeaders(), cache: "no-store" });
}

/** When a path's current publisher became ready (ms), from the control API;
 *  null when nobody publishes it (or the media server is unreachable). The
 *  court PC compares it with the moment it started its stream to estimate
 *  its stream delay (overlay times are on the recording clock). */
export async function pathReadyTime(cameraPath: string): Promise<number | null> {
  try {
    const res = await fetch(`${API_URL}/v3/paths/get/${encodeURIComponent(cameraPath)}`, {
      headers: authHeaders(),
      cache: "no-store",
      signal: AbortSignal.timeout(2000),
    });
    if (!res.ok) return null;
    // (v1.20 also names them available / availableTime; later versions may keep only those)
    const data = (await res.json()) as { ready?: boolean; readyTime?: string | null; available?: boolean; availableTime?: string | null };
    const on = data.ready ?? data.available;
    const at = data.readyTime ?? data.availableTime;
    const ms = on && at ? Date.parse(at) : NaN;
    return Number.isFinite(ms) ? ms : null;
  } catch {
    return null;
  }
}

export type MediamtxStatus = { ok: boolean; publishing: string[] };

async function askStatus(): Promise<MediamtxStatus> {
  try {
    // a hung media server must not hang anything for long
    const res = await fetch(`${API_URL}/v3/paths/list`, {
      headers: authHeaders(),
      cache: "no-store",
      signal: AbortSignal.timeout(2000),
    });
    if (!res.ok) return { ok: false, publishing: [] };
    const data = (await res.json()) as { items?: { name: string; ready: boolean }[] };
    return { ok: true, publishing: (data.items ?? []).filter((p) => p.ready).map((p) => p.name) };
  } catch {
    return { ok: false, publishing: [] };
  }
}

/** An answer younger than this is used as it is. */
const STATUS_FRESH_MS = 1500;
/** An older one is still answered at once while one shared request gets a
 *  new one, up to this age (past it, after a quiet spell, callers wait for
 *  the new answer, at most the request's 2 s timeout). */
const STATUS_STALE_MS = 30_000;
/** A failed answer keeps the last good one this long: one slow answer from a
 *  media server busy recording six streams does not drop the detector
 *  cameras' tiles and replay for a moment. */
const STATUS_HOLD_MS = 10_000;

type StatusState = { value: MediamtxStatus | null; at: number; goodAt: number; loading: Promise<MediamtxStatus> | null };
// On globalThis: the dev server gives each route its own copy of this module; one request in flight for all.
const G = globalThis as unknown as { __padelMediamtxStatusV1?: StatusState };

/** Which paths currently have a publisher, from the control API. Every page
 *  and video request asks this through the camera list (lib/courts.ts), the
 *  live page every few seconds through liveCameras: it is answered from the
 *  last answer and refreshed behind it, so neither waits for MediaMTX (each
 *  request that found the answer expired used to call the API itself and
 *  wait for it: up to 2 s when MediaMTX was slow). A camera that starts or
 *  stops publishing still shows within a few seconds. */
export async function mediamtxStatus(): Promise<MediamtxStatus> {
  const s = (G.__padelMediamtxStatusV1 ??= { value: null, at: 0, goodAt: 0, loading: null });
  const age = Date.now() - s.at;
  if (s.value && age < STATUS_FRESH_MS) return s.value;
  const loading = (s.loading ??= askStatus()
    .then((v) => {
      const now = Date.now();
      if (v.ok) s.goodAt = now;
      if (v.ok || !s.value?.ok || now - s.goodAt > STATUS_HOLD_MS) s.value = v;
      s.at = now;
      return s.value ?? v;
    })
    .finally(() => {
      s.loading = null;
    }));
  if (s.value && age < STATUS_STALE_MS) return s.value;
  return loading;
}

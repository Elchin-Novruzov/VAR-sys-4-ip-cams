// MediaMTX HTTP endpoints, as reached from the Next.js server. Never exposed
// to the browser: every request goes through a route handler that first
// checks the session and that the camera path is one from config/courts.json.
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

/** Which paths currently have a publisher, from the control API. */
export async function mediamtxStatus(): Promise<{ ok: boolean; publishing: string[] }> {
  try {
    // the camera list asks this every few seconds (lib/courts.ts): a hung
    // media server must not hang the pages and media requests behind it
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

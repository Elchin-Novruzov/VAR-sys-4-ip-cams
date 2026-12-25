import { NextResponse } from "next/server";
import { getCamera } from "@/lib/courts";
import { textResponse } from "@/lib/http";
import { mediaRefused } from "@/lib/media-auth";
import { fetchHls } from "@/lib/mediamtx";

export const dynamic = "force-dynamic";

/** GET /api/video/hls/<camera>/<file>
 *  Proxies the live HLS playlist and its parts. MediaMTX writes relative
 *  URLs inside the playlists, and this route keeps the same shape, so they
 *  resolve back through the proxy unchanged.
 *
 *  Outside the Auth.js middleware (proxy.ts): the session check is the first
 *  thing here (lib/media-auth.ts). */
export async function GET(req: Request, ctx: { params: Promise<{ camera: string; file: string[] }> }) {
  const { camera, file } = await ctx.params;
  const refused = await mediaRefused(req, camera);
  if (refused) return refused;
  const name = file.join("/");
  if (!/^[A-Za-z0-9_.\-/]+$/.test(name) || name.includes("..")) {
    return NextResponse.json({ error: "bad file" }, { status: 400 });
  }
  const search = new URL(req.url).search;

  // The camera check and MediaMTX at the same time: the check is usually a stat of courts.json, but every 5 s it
  // also asks MediaMTX's API for the detector cameras (lib/courts.ts, up to 2 s when MediaMTX is busy), and in
  // series that landed on whichever part request came next. Nothing reaches the browser before the camera passed.
  // (MediaMTX only has the camera paths of infra/mediamtx.yml, so a refused name costs it nothing.)
  const upstreamP = fetchHls(camera, name, search).catch(() => null);
  // fetchHls takes no abort signal: a refused request lets MediaMTX's answer go, unread
  const drop = () => void upstreamP.then((r) => r?.body?.cancel().catch(() => {}));
  const known = await getCamera(camera).catch((e: unknown) => {
    drop();
    throw e;
  });
  if (!known) {
    drop();
    return NextResponse.json({ error: "unknown camera" }, { status: 404 });
  }
  const upstream = await upstreamP;
  if (!upstream) return new Response(null, { status: 502, headers: { "Cache-Control": "no-store" } });
  if (!upstream.ok || !upstream.body) {
    void upstream.body?.cancel().catch(() => {});
    // 404: the camera does not stream, or its parts rolled out of the window. A 401 on a URL that carries
    // MediaMTX's `session=` means that session is gone (it timed out -- an iPad that slept -- or MediaMTX
    // restarted): also 404, so the page starts the player again at once. As 502, hls.js retried the dead
    // session twice (1 s, 2 s) and the page then waited a flat 5 s: ~9-11 s of "Reconnecting".
    const gone = upstream.status === 404 || (upstream.status === 401 && /[?&]session=/.test(search));
    return new Response(null, { status: gone ? 404 : 502, headers: { "Cache-Control": "no-store" } });
  }

  if (name.endsWith(".m3u8")) {
    // Playlists gzipped (when the browser accepts it): low-latency HLS reloads each camera's playlist ~5 times a
    // second, 2.5-4.3 KB of text that the host Caddy does not compress (not a text/* type), 37 % of it session
    // ids; gzipped ~0.4-0.5 KB. Read whole first: a held (blocking) reload arrives in one piece when MediaMTX
    // answers, so this delays nothing.
    let body: string;
    try {
      body = await upstream.text();
    } catch {
      return new Response(null, { status: 502, headers: { "Cache-Control": "no-store" } });
    }
    return textResponse(req, body, upstream.headers.get("content-type") ?? "application/vnd.apple.mpegurl");
  }

  return new Response(upstream.body, {
    status: 200,
    headers: {
      "Content-Type": upstream.headers.get("content-type") ?? "video/mp4",
      // The init section's name carries the MediaMTX muxer's own prefix (`<prefix>_video1_init.mp4`), new when
      // the muxer restarts, and the URL its session: the same URL is always the same bytes, so the browser may
      // keep it. Parts and segments are asked for once each: no-store as before.
      "Cache-Control": /_init\.mp4$/.test(name) ? "private, max-age=3600" : "no-store",
    },
  });
}

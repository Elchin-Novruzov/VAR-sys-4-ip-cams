import { NextResponse } from "next/server";
import { getCamera } from "@/lib/courts";
import { textResponse } from "@/lib/http";
import { mediaRefused } from "@/lib/media-auth";
import { replayIndex } from "@/lib/recordings";

export const dynamic = "force-dynamic";

/** GET /api/replay/<camera>/index.m3u8?e=<epoch>[&_HLS_skip=YES]
 *  The whole replay buffer of one camera as a live HLS playlist (see
 *  lib/recordings.ts). `e` is the index epoch the player started with: when
 *  the server restarted its sequence numbers no longer match, and 410 tells
 *  the page to start the player again.
 *
 *  Outside the Auth.js middleware (proxy.ts): the session check is the first
 *  thing here (lib/media-auth.ts). */
export async function GET(req: Request, ctx: { params: Promise<{ camera: string }> }) {
  const { camera } = await ctx.params;
  const refused = await mediaRefused(req, camera);
  if (refused) return refused;
  if (!(await getCamera(camera))) {
    return NextResponse.json({ error: "unknown camera" }, { status: 404 });
  }
  const sp = new URL(req.url).searchParams;
  const idx = await replayIndex(camera);
  const e = sp.get("e");
  if (e && e !== idx.epoch) {
    return NextResponse.json(
      { error: "the replay index restarted", epoch: idx.epoch },
      { status: 410, headers: { "Cache-Control": "no-store" } },
    );
  }
  const skip = sp.get("_HLS_skip") === "YES" || sp.get("_HLS_skip") === "v2";
  // a full playlist's text and gzip are made once per change and shared by every player that starts meanwhile
  // (lib/recordings.ts playlistBody); a delta is a few lines, built per request
  return textResponse(req, idx.playlistBody(skip), "application/vnd.apple.mpegurl");
}

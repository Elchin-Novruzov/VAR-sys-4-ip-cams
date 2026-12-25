import { NextResponse } from "next/server";
import { getCamera } from "@/lib/courts";
import { immutableBytes } from "@/lib/http";
import { mediaRefused } from "@/lib/media-auth";
import { replayIndex } from "@/lib/recordings";

export const dynamic = "force-dynamic";

/** GET /api/replay/<camera>/init/<key>.mp4 -- the init section (ftyp + moov,
 *  video track only) of one recording session; `key` is its content hash.
 *  Outside the Auth.js middleware (proxy.ts): the session check is the first
 *  thing here (lib/media-auth.ts). */
export async function GET(req: Request, ctx: { params: Promise<{ camera: string; key: string }> }) {
  const { camera, key } = await ctx.params;
  const refused = await mediaRefused(req, camera);
  if (refused) return refused;
  const m = /^([0-9a-f]{16})\.mp4$/.exec(key);
  if (!m || !(await getCamera(camera))) {
    return NextResponse.json({ error: "not found" }, { status: 404 });
  }
  // the playlist that named this init came from this same index: served as it
  // is, never waiting for a refresh in flight (lib/recordings.ts keeps it up
  // to date in the background)
  const idx = await replayIndex(camera, Infinity);
  const init = idx.init(m[1]);
  if (!init) return NextResponse.json({ error: "not found" }, { status: 404 });
  return immutableBytes(init, "video/mp4");
}

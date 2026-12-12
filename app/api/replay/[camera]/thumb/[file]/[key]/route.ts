import { NextResponse } from "next/server";
import { getCamera } from "@/lib/courts";
import { immutableBytes } from "@/lib/http";
import { mediaAuthorized, unauthorized } from "@/lib/media-auth";
import { RECORDING_NAME_RE } from "@/lib/recordings";
import { thumbnail } from "@/lib/thumbs";

export const dynamic = "force-dynamic";

/** GET /api/replay/<camera>/thumb/<recording file>/<from>.jpg
 *  The keyframe of the segment seg/<file>/<from>-<to>.m4s as a small JPEG (~400 px wide, lib/thumbs.ts): the
 *  replay's preview while the bar is dragged or a jump downloads. Never the frame a call is judged on: it is the
 *  GOP's first frame, up to 1 s (detector camera) or 2 s (club camera) before the moment.
 *  Made in the background as the GOPs are recorded, else now (a request waits at most a few seconds). The same
 *  URL always gives the same picture, so the browser may keep it. 404 when there is none (thumbnails off, no such
 *  segment, not made in time), never kept, so a later ask can find it.
 *  Outside the Auth.js middleware (proxy.ts): the session check is the first thing here (lib/media-auth.ts). */
export async function GET(req: Request, ctx: { params: Promise<{ camera: string; file: string; key: string }> }) {
  if (!(await mediaAuthorized(req))) return unauthorized();
  const { camera, file, key } = await ctx.params;
  // the frame number as the playlist writes it (no leading zeros), the file as MediaMTX names it, a court's camera
  const m = /^(0|[1-9]\d{0,5})\.jpg$/.exec(key);
  if (!m || !RECORDING_NAME_RE.test(file) || !(await getCamera(camera))) return none();
  const jpg = await thumbnail(camera, file, Number(m[1]), req.signal);
  return jpg ? immutableBytes(jpg, "image/jpeg") : none();
}

function none(): Response {
  return NextResponse.json({ error: "not found" }, { status: 404, headers: { "Cache-Control": "no-store" } });
}
